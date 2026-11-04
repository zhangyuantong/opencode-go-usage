import { Command, Plugin, Slot } from "@opencode/plugin/gui"
import { For, Show, createSignal } from "solid-js"
import { GoUsage } from "./rpc"
import type { UsageSnapshot } from "./types"

const REFRESH_MS = 60_000

function fmtUsd(value: number): string {
  return `$${(Number.isFinite(value) ? value : 0).toFixed(2)}`
}

function fmtTokens(value: number): string {
  if (value < 0) return "--"
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`
  return `${(value / 1e6).toFixed(1)}M`
}

function fmtReset(iso: string | null): string {
  if (!iso) return ""
  const target = Date.parse(iso)
  if (Number.isNaN(target)) return ""
  const left = target - Date.now()
  if (left <= 0) return "可重置"
  const minutes = Math.floor(left / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days >= 1) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours >= 1) return `${hours}h ${minutes % 60}m`
  return `${minutes}m`
}

function UsageBar(props: {
  snapshot: () => UsageSnapshot | null
  error: () => string | null
  loading: () => boolean
  onLogin: () => void
  onRefresh: () => void
}) {
  const snap = () => props.snapshot()
  const hasMeters = () => (snap()?.meters?.length ?? 0) > 0
  const muted = { opacity: 0.5 }
  const num = { "font-variant-numeric": "tabular-nums" }
  const divider = {
    width: "1px",
    height: "14px",
    background: "rgba(127,127,127,.28)",
    "flex-shrink": 0,
  }
  const track = {
    display: "inline-block",
    width: "48px",
    height: "4px",
    "border-radius": "999px",
    background: "rgba(127,127,127,.2)",
    overflow: "hidden",
    "flex-shrink": 0,
  }
  const button = {
    border: "none",
    background: "transparent",
    color: "inherit",
    padding: "0 4px",
    "font-size": "11px",
    cursor: "pointer",
    opacity: 0.65,
  }

  return (
    <div
      style={{
        display: "flex",
        "align-items": "center",
        gap: "10px",
        padding: "4px 14px",
        "min-height": "30px",
        "font-size": "11px",
        "line-height": "1.25",
        color: "inherit",
        "border-top": "1px solid rgba(127,127,127,.18)",
        background: "rgba(127,127,127,.05)",
        "box-sizing": "border-box",
      }}
    >
      <span style={{ ...muted, "white-space": "nowrap" }}>Go 用量</span>
      <span style={divider} />

      <div style={{ display: "flex", flex: 1, "justify-content": "center", "min-width": 0 }}>
        <div
          style={{
            display: "flex",
            "flex-wrap": "wrap",
            "align-items": "center",
            "justify-content": "center",
            gap: "6px 16px",
            "min-width": 0,
          }}
        >
        <Show
          when={hasMeters()}
          fallback={
            <span style={{ ...muted, overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" }}>
              {snap()?.loginRequired ? "未登录" : props.error() ?? (props.loading() ? "加载中…" : "暂无数据")}
            </span>
          }
        >
          <For each={snap()!.meters}>
            {(meter, index) => (
              <>
                <Show when={index() > 0}>
                  <span style={divider} />
                </Show>
                <span style={{ display: "inline-flex", "align-items": "center", gap: "6px", "white-space": "nowrap" }}>
                  <span style={muted}>{meter.label}</span>
                  <span style={track}>
                    <span
                      style={{
                        display: "block",
                        width: `${Math.min(100, Math.max(0, meter.pct))}%`,
                        height: "100%",
                        background: "currentColor",
                        opacity: 0.6,
                      }}
                    />
                  </span>
                  <span style={num}>{meter.pct}%</span>
                  <span style={{ opacity: 0.45 }}>{fmtUsd(meter.usedUsd)}</span>
                  <span style={{ opacity: 0.45 }}>{fmtReset(meter.resetAt)}</span>
                </span>
              </>
            )}
          </For>
        </Show>

        <Show when={snap()}>
          <span style={divider} />
          <span style={{ "white-space": "nowrap" }}>
            <span style={muted}>今日</span> <span style={num}>{fmtUsd(snap()!.todayCost)}</span> ·{" "}
            {fmtTokens(snap()!.todayTokens)} · {snap()!.todayRequests} 次
          </span>
          <span style={divider} />
          <span style={{ "white-space": "nowrap" }}>
            <span style={muted}>本月</span> <span style={num}>{fmtUsd(snap()!.monthCost)}</span> ·{" "}
            {fmtTokens(snap()!.monthTokens)}
          </span>
          <Show when={snap()!.models.length > 0}>
            <span style={divider} />
            <span style={{ display: "inline-flex", "align-items": "center", gap: "5px", "min-width": 0 }}>
              <span style={muted}>模型</span>
              <For each={snap()!.models}>
                {(model, index) => (
                  <span style={{ display: "inline-flex", "align-items": "center", gap: "4px", "min-width": 0 }}>
                    <Show when={index() > 0}>
                      <span style={muted}>·</span>
                    </Show>
                    <span
                      style={{
                        display: "inline-block",
                        "max-width": "180px",
                        overflow: "hidden",
                        "text-overflow": "ellipsis",
                        "white-space": "nowrap",
                        "vertical-align": "bottom",
                      }}
                    >
                      {model.model}
                    </span>
                    <span style={{ opacity: 0.55, "white-space": "nowrap" }}>{fmtUsd(model.costUsd)}</span>
                  </span>
                )}
              </For>
            </span>
          </Show>
        </Show>
        </div>
      </div>

      <div style={{ display: "flex", "align-items": "center", gap: "6px", "flex-shrink": 0 }}>
        <Show when={props.error() && hasMeters()}>
          <span
            style={{
              color: "#ef4444",
              "max-width": "260px",
              overflow: "hidden",
              "text-overflow": "ellipsis",
              "white-space": "nowrap",
            }}
          >
            {props.error()}
          </span>
        </Show>
        <span style={{ ...muted, "white-space": "nowrap" }}>
          {snap() ? new Date(snap()!.fetchedAt).toLocaleTimeString() : ""}
        </span>
        <Show when={snap()?.loginRequired}>
          <button onClick={props.onLogin} style={button}>
            登录
          </button>
        </Show>
        <button
          onClick={props.onRefresh}
          disabled={props.loading()}
          style={{ ...button, opacity: props.loading() ? 0.35 : 0.65 }}
        >
          {props.loading() ? "刷新中…" : "刷新"}
        </button>
      </div>
    </div>
  )
}

export default Plugin.define({
  setup(ctx) {
    const [snapshot, setSnapshot] = createSignal<UsageSnapshot | null>(null)
    const [error, setError] = createSignal<string | null>(null)
    const [loading, setLoading] = createSignal(false)

    let loginPoll: ReturnType<typeof setInterval> | undefined

    const refresh = async () => {
      if (loading()) return
      setLoading(true)
      try {
        const data = (await ctx.client.rpc(GoUsage).snapshot({})) as UsageSnapshot
        if (data.error) {
          setError(data.error)
          if (data.loginRequired || !snapshot()) setSnapshot(data)
        } else {
          setSnapshot(data)
          setError(null)
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause))
      } finally {
        setLoading(false)
      }
    }

    const login = async () => {
      try {
        const result = (await ctx.client.rpc(GoUsage).login({})) as {
          userCode: string
          url: string
          expiresIn: number
        }
        ctx.system.openExternal(result.url)
        ctx.toast.show({
          title: `验证码：${result.userCode}`,
          description: "浏览器已打开，请在 Console 授权；授权后底部横条会自动刷新",
          duration: 12000,
        })
        if (loginPoll) clearInterval(loginPoll)
        const started = Date.now()
        loginPoll = setInterval(() => {
          if (Date.now() - started > 180_000) {
            if (loginPoll) clearInterval(loginPoll)
            loginPoll = undefined
            return
          }
          void refresh()
        }, 5000)
      } catch (cause) {
        ctx.toast.show({
          variant: "error",
          title: "登录启动失败",
          description: cause instanceof Error ? cause.message : String(cause),
        })
      }
    }

    const logout = async () => {
      try {
        await ctx.client.rpc(GoUsage).logout({})
        setSnapshot(null)
        setError(null)
        await refresh()
        ctx.toast.show({ title: "已退出 Go 用量登录" })
      } catch (cause) {
        ctx.toast.show({
          variant: "error",
          title: "退出登录失败",
          description: cause instanceof Error ? cause.message : String(cause),
        })
      }
    }

    void refresh()
    const timer = setInterval(() => void refresh(), REFRESH_MS)

    ctx.add(Command, () => ({
      id: "login",
      title: "Go 用量：登录 / 重新授权",
      keywords: "go usage login 登录 授权 token",
      run: () => void login(),
    }))

    ctx.add(Command, () => ({
      id: "logout",
      title: "Go 用量：退出登录",
      keywords: "go usage logout 退出 登录",
      run: () => void logout(),
    }))

    ctx.add(Slot, {
      at: "window.bottom",
      render: () => (
        <UsageBar
          snapshot={snapshot}
          error={error}
          loading={loading}
          onLogin={() => void login()}
          onRefresh={() => void refresh()}
        />
      ),
    })

    return () => {
      clearInterval(timer)
      if (loginPoll) clearInterval(loginPoll)
    }
  },
})
