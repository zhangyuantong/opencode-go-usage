// OpenCode Go usage bar for OpenCode Desktop 2.6+ (Rune / Psychoscript).
// Self-contained: token, console API calls and the bottom bar all live in this plugin half.

const plugin = require("@opencode/plugin");
const apiModule = require("./api");
const viewModule = require("./view");

const REFRESH_SECONDS = 60;

module.exports = plugin.defineWindow((ctx) => {
    const Http = ctx.GetService("Http");
    const Store = ctx.GetService("Store");
    const System = ctx.GetService("System");
    const Toast = ctx.GetService("Toast");
    const Theme = ctx.GetService("Theme");

    const tokenStore = Store.Value("token", null);
    const changed = ctx.CreateSignal();

    let alive = true;
    let snapshot = null;
    let error = null;
    let loading = false;
    let refreshQueued = false;
    let loginStartedAt = 0;
    let loginPolling = false;

    function redraw() {
        if (alive) changed.Fire();
    }

    const api = apiModule.createApi({
        http: Http,
        system: {
            Now: () => System.Now(),
            UtcOffset: (ms) => System.UtcOffset(ms),
        },
        tokenStore: tokenStore,
        wait: task.wait,
        isAlive: () => alive,
    });

    async function refresh() {
        if (loading) {
            refreshQueued = true;
            return;
        }
        loading = true;
        redraw();
        try {
            const data = await api.fetchSnapshot();
            if (!alive) return;
            if (data.error) {
                error = data.error;
                if (data.loginRequired || !snapshot) snapshot = data;
            } else {
                snapshot = data;
                error = null;
            }
        } catch (cause) {
            if (alive) error = apiModule.errorMessage(cause);
        } finally {
            loading = false;
            if (alive && refreshQueued) {
                refreshQueued = false;
                task.spawn(async () => {
                    await refresh();
                });
            } else {
                redraw();
            }
        }
    }

    async function login() {
        try {
            const now = System.Now();
            if (loginPolling || now - loginStartedAt < 5000) {
                throw new Error("登录流程已启动，请稍候再试");
            }
            loginStartedAt = now;
            loginPolling = true;
            const code = await api.startDeviceFlow();
            System.OpenExternal(api.verificationUrl(code));
            Toast.Show({
                title: "验证码：" + String(code.user_code || ""),
                description: "浏览器已打开，请在 Console 授权；授权后底部横条会自动刷新",
                duration: 12,
            });
            task.spawn(async () => {
                try {
                    await api.pollDeviceFlow(code, async () => {
                        await refresh();
                    });
                } catch (cause) {
                    if (alive) {
                        Toast.Show({
                            variant: "error",
                            title: "登录轮询失败",
                            description: apiModule.errorMessage(cause),
                        });
                    }
                } finally {
                    loginPolling = false;
                }
            });
        } catch (cause) {
            loginPolling = false;
            Toast.Show({
                variant: "error",
                title: "登录启动失败",
                description: apiModule.errorMessage(cause),
            });
        }
    }

    async function logout() {
        try {
            api.clearToken();
            snapshot = null;
            error = null;
            redraw();
            await refresh();
            if (alive) Toast.Show({ title: "已退出 Go 用量登录" });
        } catch (cause) {
            if (alive) {
                Toast.Show({
                    variant: "error",
                    title: "退出登录失败",
                    description: apiModule.errorMessage(cause),
                });
            }
        }
    }

    task.spawn(async () => {
        await refresh();
    });
    task.spawn(async () => {
        while (alive) {
            await task.wait(REFRESH_SECONDS);
            if (!alive) break;
            await refresh();
        }
    });

    ctx.Disposing.Connect(() => {
        alive = false;
    });

    ctx.AddCommand({
        id: "login",
        title: "Go 用量：登录 / 重新授权",
        keywords: "go usage login 登录 授权 token",
        run: () => login(),
    });

    ctx.AddCommand({
        id: "logout",
        title: "Go 用量：退出登录",
        keywords: "go usage logout 退出 登录",
        run: () => logout(),
    });

    ctx.AddSlot({
        id: "bar",
        at: "window.bottom",
        render: (view, props) => {
            const themeKey = Theme.Current().id + ":" + (Theme.IsDark() ? "dark" : "light");
            const minute = Math.floor(System.Now() / 60000);
            const snapKey = snapshot ? snapshot.fetchedAt : "";
            const version = [snapKey, error || "", loading ? "1" : "0", themeKey, String(minute)].join("|");
            return view.Memo("go-usage-bar", version, () =>
                viewModule.renderBar(
                    {
                        snapshot: snapshot,
                        error: error,
                        loading: loading,
                        nowMs: System.Now(),
                        offsetSeconds: System.UtcOffset(System.Now()),
                    },
                    {
                        onLogin: () => {
                            login();
                        },
                        onRefresh: () => {
                            refresh();
                        },
                    }
                )
            );
        },
    });
});
