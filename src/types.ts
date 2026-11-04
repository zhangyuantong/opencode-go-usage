export type Meter = {
  key: string
  label: string
  pct: number
  resetAt: string | null
  usedUsd: number
}

export type UsageSnapshot = {
  meters: Meter[]
  todayCost: number
  todayTokens: number
  todayRequests: number
  monthCost: number
  monthTokens: number
  models: { model: string; costUsd: number }[]
  fetchedAt: string
  error?: string
  loginRequired?: boolean
}
