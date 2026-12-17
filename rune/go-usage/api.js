// OpenCode Go console API: device-flow token, automatic refresh and usage snapshot.
// Same endpoints and behaviour as the old server-side part; HTTP goes through the plugin Http service.

const util = require("./util");

const BASE = "https://opencode.ai/console";
const UA = "opencode-go-usage/0.2";
const CLIENT_ID = "opencode-widget";
const CACHE_MS = 5000;
const DAY_MS = 86400000;

function isToken(value) {
    return typeof value === "object" && value !== null && typeof value.access_token === "string";
}

function errorMessage(cause) {
    return cause && cause.message ? cause.message : String(cause);
}

function createApi(deps) {
    const http = deps.http;
    const system = deps.system;
    const tokenStore = deps.tokenStore;
    const wait = deps.wait;
    const isAlive = deps.isAlive;

    let cache = null; // { at, data }
    let refreshing = null;

    function clearCache() {
        cache = null;
    }

    async function request(method, path, options) {
        const opts = options || {};
        const headers = {};
        const srcHeaders = opts.headers || {};
        const headerKeys = Object.keys(srcHeaders);
        for (let i = 0; i < headerKeys.length; i++) headers[headerKeys[i]] = srcHeaders[headerKeys[i]];
        if (!headers["User-Agent"]) headers["User-Agent"] = UA;
        const req = {
            url: BASE + path,
            method: method,
            headers: headers,
            timeout: opts.timeout || 20,
        };
        if (opts.body !== undefined) req.body = opts.body;
        const res = await http.FetchAsync(req);
        let json;
        if (res.json !== undefined && res.json !== null) json = res.json;
        else if (typeof res.text === "string" && res.text.length > 0) {
            try {
                json = JSON.parse(res.text);
            } catch (cause) {
                json = undefined;
            }
        }
        return {
            ok: res.ok === true,
            status: Number(res.status) || 0,
            text: typeof res.text === "string" ? res.text : "",
            json: json,
            error: res.error,
        };
    }

    async function requestJson(method, path, options) {
        const res = await request(method, path, options);
        if (!res.ok) {
            const body = (res.text || "").slice(0, 300);
            const detail = res.error ? " " + res.error : "";
            throw new Error("HTTP " + res.status + detail + ": " + body);
        }
        if (res.json === undefined || res.json === null) throw new Error("接口返回了无法解析的内容");
        return res.json;
    }

    async function getToken() {
        const token = tokenStore.Get();
        if (!isToken(token)) {
            const err = new Error("未登录：点底部横条的「登录」，或在命令面板运行「Go 用量：登录」");
            err.noToken = true;
            throw err;
        }
        const now = system.Now();
        const expiresAt = (Number(token.created_at) || 0) + (Number(token.expires_in) || 0) * 1000;
        if (!expiresAt || expiresAt - now > DAY_MS) return token;
        if (refreshing) return refreshing;

        refreshing = (async () => {
            try {
                if (!token.refresh_token) throw new Error("没有 refresh_token");
                const next = await requestJson("POST", "/auth/device/token", {
                    headers: { "Content-Type": "application/x-www-form-urlencoded" },
                    body: util.formBody([
                        ["grant_type", "refresh_token"],
                        ["refresh_token", token.refresh_token],
                        ["client_id", CLIENT_ID],
                    ]),
                });
                if (!next.refresh_token) next.refresh_token = token.refresh_token;
                if (!next.org_id) next.org_id = token.org_id;
                next.created_at = system.Now();
                tokenStore.Set(next);
                return next;
            } catch (cause) {
                if (expiresAt > system.Now()) return token;
                throw new Error("token 已过期，自动刷新失败：" + errorMessage(cause) + "。请在命令面板运行「Go 用量：登录」");
            } finally {
                refreshing = null;
            }
        })();
        return refreshing;
    }

    async function startDeviceFlow() {
        return requestJson("POST", "/auth/device/code", {
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: util.formBody([
                ["client_id", CLIENT_ID],
                ["supports_org_scope", "true"],
            ]),
        });
    }

    function verificationUrl(code) {
        const raw = String(code.verification_uri_complete || code.verification_uri || "");
        if (raw.indexOf("http://") === 0 || raw.indexOf("https://") === 0) return raw;
        return "https://opencode.ai" + (raw.charAt(0) === "/" ? "" : "/") + raw;
    }

    async function pollDeviceFlow(code, onToken) {
        let interval = Math.max(5, Number(code.interval) || 5);
        const deadline = system.Now() + (Number(code.expires_in) || 600) * 1000;
        while (isAlive() && system.Now() < deadline) {
            await wait(interval);
            if (!isAlive()) return;
            const res = await request("POST", "/auth/device/token", {
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: util.formBody([
                    ["grant_type", "urn:ietf:params:oauth:grant-type:device_code"],
                    ["device_code", code.device_code],
                    ["client_id", CLIENT_ID],
                ]),
            });
            if (res.ok && res.json) {
                const token = res.json;
                token.created_at = system.Now();
                tokenStore.Set(token);
                cache = null;
                if (isAlive() && onToken) {
                    try {
                        await onToken();
                    } catch (cause) {
                        // The caller's refresh reports its own failure.
                    }
                }
                return;
            }
            const err = res.json && res.json.error ? res.json.error : "";
            if (err === "authorization_pending") continue;
            if (err === "slow_down") {
                interval += 5;
                continue;
            }
            return;
        }
    }

    function emptySnapshot(error, loginRequired) {
        return {
            meters: [],
            todayCost: 0,
            todayTokens: 0,
            todayRequests: 0,
            monthCost: 0,
            monthTokens: -1,
            models: [],
            fetchedAt: util.isoFromMs(system.Now()),
            error: error,
            loginRequired: loginRequired === true,
        };
    }

    async function getJson(path, accessToken) {
        const res = await request("GET", path, {
            headers: { Authorization: "Bearer " + accessToken },
        });
        if (res.status === 401) {
            throw new Error("token 已失效，请在命令面板运行「Go 用量：登录」重新授权");
        }
        if (!res.ok) {
            const body = (res.text || "").slice(0, 300);
            throw new Error(String(res.status) + ": " + body);
        }
        if (res.json === undefined || res.json === null) throw new Error("接口返回了无法解析的内容");
        return res.json;
    }

    async function fetchSnapshot() {
        const now = system.Now();
        if (cache && now - cache.at < CACHE_MS) return cache.data;

        try {
            const token = await getToken();
            const offset = system.UtcOffset(now);
            const since = util.enc(util.localDayStartIso(now, offset));
            const summaryPath = "/api/usage/summary?range=24h&since=" + since + "&includeLegacyKeys=true";
            const modelsPath =
                "/api/usage/models?range=24h&since=" +
                since +
                "&pageSize=10&costOrder=desc&includeLegacyKeys=true";

            const status = await getJson("/api/go/status", token.access_token);
            const summary = await getJson(summaryPath, token.access_token);
            const models = await getJson(modelsPath, token.access_token);

            const meters = [];
            const defs = [
                ["fiveHour", "Rolling"],
                ["week", "Weekly"],
                ["month", "Monthly"],
            ];
            const allMeters = status && status.access && status.access.meters ? status.access.meters : {};
            for (let i = 0; i < defs.length; i++) {
                const key = defs[i][0];
                const label = defs[i][1];
                const m = allMeters[key];
                if (!m) continue;
                const used = Number(m.usedMicroCents) || 0;
                const limit = Number(m.limitMicroCents) || 0;
                meters.push({
                    key: key,
                    label: label,
                    pct: limit > 0 ? Math.floor((used / limit) * 100) : 0,
                    resetAt: m.resetsAt !== undefined ? m.resetsAt : null,
                    usedUsd: used / 1e8,
                });
            }

            let monthMeter = null;
            for (let i = 0; i < meters.length; i++) {
                if (meters[i].key === "month") {
                    monthMeter = meters[i];
                    break;
                }
            }
            const tokenKeys = [
                "totalInputTokens",
                "totalOutputTokens",
                "totalCacheReadTokens",
                "totalCacheWrite5mTokens",
                "totalCacheWrite1hTokens",
            ];
            let todayTokens = 0;
            for (let i = 0; i < tokenKeys.length; i++) todayTokens += Number(summary && summary[tokenKeys[i]]) || 0;

            let monthTokens = -1;
            let monthCost = monthMeter ? monthMeter.usedUsd : 0;
            try {
                const userId = status ? status.subscriberUserId : null;
                const access = status ? status.access : null;
                if (userId && access && access.startsAt) {
                    const startMs = util.parseIso(access.startsAt);
                    let periodStart;
                    if (util.isFiniteNum(startMs)) {
                        const off = system.UtcOffset(startMs);
                        const localStart = startMs + off * 1000;
                        const startDay = Math.floor(localStart / 86400000) * 86400000 - off * 1000;
                        periodStart = startDay;
                    }
                    if (util.isFiniteNum(periodStart)) {
                        const days = await getJson(
                            "/api/usage/cost-by-day?range=30d&bucket=day&userId=" +
                                util.enc(userId) +
                                "&includeLegacyKeys=true",
                            token.access_token
                        );
                        const list = Array.isArray(days) ? days : days && Array.isArray(days.items) ? days.items : [];
                        monthTokens = 0;
                        let periodCostMicroCents = 0;
                        for (let i = 0; i < list.length; i++) {
                            const day = list[i];
                            const dayMs = util.parseIso(String(day.date || "") + "T00:00:00Z");
                            if (util.isFiniteNum(dayMs) && dayMs >= periodStart) {
                                monthTokens += Number(day.totalTokens) || 0;
                                periodCostMicroCents += Number(day.totalCostMicroCents) || 0;
                            }
                        }
                        monthCost = periodCostMicroCents / 1e8;
                    }
                }
            } catch (cause) {
                monthTokens = -1;
            }

            const modelItems = models && Array.isArray(models.items) ? models.items : [];
            const topModels = [];
            for (let i = 0; i < modelItems.length && i < 5; i++) {
                const item = modelItems[i];
                topModels.push({
                    model: String(item.model || ""),
                    costUsd: (Number(item.totalCostMicroCents) || 0) / 1e8,
                });
            }

            const data = {
                meters: meters,
                todayCost: (Number(summary && summary.totalCostMicroCents) || 0) / 1e8,
                todayTokens: todayTokens,
                todayRequests: Number(summary && summary.totalRequests) || 0,
                monthCost: monthCost,
                monthTokens: monthTokens,
                models: topModels,
                fetchedAt: util.isoFromMs(system.Now()),
            };
            cache = { at: system.Now(), data: data };
            return data;
        } catch (error) {
            const loginRequired = error && error.noToken === true;
            return emptySnapshot(errorMessage(error), loginRequired);
        }
    }

    function clearToken() {
        tokenStore.Set(null);
        cache = null;
    }

    return {
        fetchSnapshot: fetchSnapshot,
        startDeviceFlow: startDeviceFlow,
        pollDeviceFlow: pollDeviceFlow,
        verificationUrl: verificationUrl,
        clearToken: clearToken,
    };
}

module.exports = {
    createApi: createApi,
    errorMessage: errorMessage,
};
