import { Plugin } from "@opencode/plugin"
import { readFile, unlink } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { GoUsage } from "./rpc"
import type { Meter, UsageSnapshot } from "./types"

const BASE = "https://opencode.ai/console"
const HOME_DIR = join(homedir(), ".config", "opencode", "go-usage")
const LEGACY_TOKEN_FILE = join(HOME_DIR, "token.json")
const UA = "opencode-go-usage/0.1"
const CLIENT_ID = "opencode-widget"
const CACHE_MS = 5000
const DAY_MS = 86400000

type Token = {
  access_token: string
  refresh_token?: string
  expires_in?: number
  created_at?: number
  org_id?: string
}

type Storage = {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  remove(key: string): Promise<void>
}

type TokenStore = {
  get(): Promise<Token | undefined>
  set(token: Token): Promise<void>
  clear(): Promise<void>
}

type DeviceCode = {
  device_code: string
  user_code: string
  verification_uri?: string
  verification_uri_complete?: string
  expires_in?: number
  interval?: number
}

class NoTokenError extends Error {}

let cache: { at: number; data: UsageSnapshot } | undefined
let refreshing: Promise<Token> | undefined
let loginStartedAt = 0

function isToken(value: unknown): value is Token {
  return typeof value === "object" && value !== null && typeof (value as Token).access_token === "string"
}

async function readLegacyToken(): Promise<Token | undefined> {
  try {
    const raw = await readFile(LEGACY_TOKEN_FILE, "utf8")
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, "")) as unknown
    return isToken(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function createStore(storage: Storage): TokenStore {
  return {
    async get() {
      const stored = await storage.get("token")
      if (isToken(stored)) return stored
      const legacy = await readLegacyToken()
      if (legacy) {
        await storage.set("token", legacy)
        return legacy
      }
      return undefined
    },
    async set(token) {
      await storage.set("token", token)
    },
    async clear() {
      await storage.remove("token")
      cache = undefined
      try {
        await unlink(LEGACY_TOKEN_FILE)
      } catch {
        // The legacy file is optional; a missing file means there is nothing to clean up.
      }
    },
  }
}

async function refreshToken(token: Token): Promise<Token> {
  if (!token.refresh_token) throw new Error("没有 refresh_token")
  const res = await fetch(`${BASE}/auth/device/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token.refresh_token,
      client_id: CLIENT_ID,
    }),
  })
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300)
    throw new Error(`刷新接口返回 ${res.status}: ${body}`)
  }
  const next = (await res.json()) as Token
  if (!next.refresh_token) next.refresh_token = token.refresh_token
  if (!next.org_id) next.org_id = token.org_id
  next.created_at = Date.now()
  return next
}

async function getToken(store: TokenStore): Promise<Token> {
  const token = await store.get()
  if (!token) {
    throw new NoTokenError("未登录：点底部横条的「登录」，或在命令面板运行「Go 用量：登录」")
  }

  const expiresAt = (Number(token.created_at) || 0) + (Number(token.expires_in) || 0) * 1000
  if (!expiresAt || expiresAt - Date.now() > DAY_MS) return token
  if (refreshing) return refreshing

  refreshing = (async () => {
    try {
      const next = await refreshToken(token)
      await store.set(next)
      return next
    } catch (error) {
      if (expiresAt > Date.now()) return token
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`token 已过期，自动刷新失败：${detail}。请在命令面板运行「Go 用量：登录」`)
    }
  })().finally(() => {
    refreshing = undefined
  })

  return refreshing
}

async function startDeviceFlow(): Promise<DeviceCode> {
  const res = await fetch(`${BASE}/auth/device/code`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA,
    },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      supports_org_scope: "true",
    }),
  })
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300)
    throw new Error(`登录接口返回 ${res.status}: ${body}`)
  }
  return (await res.json()) as DeviceCode
}

function verificationUrl(code: DeviceCode): string {
  const raw = String(code.verification_uri_complete ?? code.verification_uri ?? "")
  if (/^https?:\/\//.test(raw)) return raw
  return `https://opencode.ai${raw.startsWith("/") ? "" : "/"}${raw}`
}

async function pollDeviceFlow(code: DeviceCode, store: TokenStore): Promise<void> {
  let interval = Math.max(5, Number(code.interval) || 5)
  const deadline = Date.now() + (Number(code.expires_in) || 600) * 1000

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, interval * 1000))
    const res = await fetch(`${BASE}/auth/device/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": UA,
      },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: code.device_code,
        client_id: CLIENT_ID,
      }),
    })

    if (res.ok) {
      const token = (await res.json()) as Token
      token.created_at = Date.now()
      await store.set(token)
      cache = undefined
      return
    }

    const body = (await res.json().catch(() => ({}))) as { error?: string }
    if (body.error === "authorization_pending") continue
    if (body.error === "slow_down") {
      interval += 5
      continue
    }
    return
  }
}

function emptySnapshot(error: string, loginRequired = false): UsageSnapshot {
  return {
    meters: [],
    todayCost: 0,
    todayTokens: 0,
    todayRequests: 0,
    monthCost: 0,
    monthTokens: -1,
    models: [],
    fetchedAt: new Date().toISOString(),
    error,
    loginRequired,
  }
}

async function getJson(path: string, token: string): Promise<any> {
  const res = await fetch(BASE + path, {
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": UA,
    },
  })
  if (res.status === 401) {
    throw new Error("token 已失效，请在命令面板运行「Go 用量：登录」重新授权")
  }
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300)
    throw new Error(`${res.status} ${res.statusText}: ${body}`)
  }
  return res.json()
}

async function fetchSnapshot(store: TokenStore): Promise<UsageSnapshot> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data

  try {
    const token = await getToken(store)
    const now = new Date()
    const since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
    const q = encodeURIComponent(since)

    const [status, summary, models] = await Promise.all([
      getJson("/api/go/status", token.access_token),
      getJson(`/api/usage/summary?range=24h&since=${q}&includeLegacyKeys=true`, token.access_token),
      getJson(
        `/api/usage/models?range=24h&since=${q}&pageSize=10&costOrder=desc&includeLegacyKeys=true`,
        token.access_token,
      ),
    ])

    const meters: Meter[] = []
    const meterDefs: [string, string][] = [
      ["fiveHour", "Rolling"],
      ["week", "Weekly"],
      ["month", "Monthly"],
    ]
    for (const [key, label] of meterDefs) {
      const m = status?.access?.meters?.[key]
      if (!m) continue
      const used = Number(m.usedMicroCents) || 0
      const limit = Number(m.limitMicroCents) || 0
      meters.push({
        key,
        label,
        pct: limit > 0 ? Math.floor((used / limit) * 100) : 0,
        resetAt: m.resetsAt ?? null,
        usedUsd: used / 1e8,
      })
    }

    const month = meters.find((m) => m.key === "month")
    const todayTokens = [
      "totalInputTokens",
      "totalOutputTokens",
      "totalCacheReadTokens",
      "totalCacheWrite5mTokens",
      "totalCacheWrite1hTokens",
    ].reduce((sum, key) => sum + (Number(summary?.[key]) || 0), 0)

    let monthTokens = -1
    let monthCost = month?.usedUsd ?? 0
    try {
      const userId = status?.subscriberUserId
      if (userId && status?.access?.startsAt) {
        const start = new Date(status.access.startsAt)
        const periodStart = new Date(start.getFullYear(), start.getMonth(), start.getDate())
        const days = await getJson(
          `/api/usage/cost-by-day?range=30d&bucket=day&userId=${encodeURIComponent(userId)}&includeLegacyKeys=true`,
          token.access_token,
        )
        const list = Array.isArray(days) ? days : days?.items ?? []
        monthTokens = 0
        let periodCostMicroCents = 0
        for (const day of list) {
          const date = new Date(`${day.date}T00:00:00`)
          if (!Number.isNaN(date.getTime()) && date >= periodStart) {
            monthTokens += Number(day.totalTokens) || 0
            periodCostMicroCents += Number(day.totalCostMicroCents) || 0
          }
        }
        monthCost = periodCostMicroCents / 1e8
      }
    } catch {
      monthTokens = -1
    }

    const data: UsageSnapshot = {
      meters,
      todayCost: (Number(summary?.totalCostMicroCents) || 0) / 1e8,
      todayTokens,
      todayRequests: Number(summary?.totalRequests) || 0,
      monthCost,
      monthTokens,
      models: (models?.items ?? []).slice(0, 5).map((item: any) => ({
        model: String(item.model ?? ""),
        costUsd: (Number(item.totalCostMicroCents) || 0) / 1e8,
      })),
      fetchedAt: new Date().toISOString(),
    }
    cache = { at: Date.now(), data }
    return data
  } catch (error) {
    const loginRequired = error instanceof NoTokenError
    return emptySnapshot(error instanceof Error ? error.message : String(error), loginRequired)
  }
}

export default Plugin.define({
  id: "go-usage",
  async setup(ctx) {
    const store = createStore(ctx.storage)

    await ctx.rpc.register(GoUsage, {
      snapshot: async () => fetchSnapshot(store),
      login: async () => {
        if (Date.now() - loginStartedAt < 5000) {
          throw new Error("登录流程已启动，请稍候再试")
        }
        loginStartedAt = Date.now()
        const code = await startDeviceFlow()
        void pollDeviceFlow(code, store).catch(() => {
          // A failed poll leaves the bar in the logged-out state; the user can start again.
        })
        return {
          userCode: code.user_code,
          url: verificationUrl(code),
          expiresIn: Number(code.expires_in) || 600,
        }
      },
      logout: async () => {
        await store.clear()
        return {}
      },
    })
  },
})
