// Bottom-bar UI for OpenCode Go usage, drawn with the Psychoscript declarative ui.* nodes.

const ui = require("@opencode/ui");
const util = require("./util");

const LABEL = Object.freeze({ size: 11, lineHeight: 14, color: "text-weak", noWrap: true });
const VALUE = Object.freeze({ size: 11, lineHeight: 14, color: "text-base", tabular: true, noWrap: true });
const FAINT = Object.freeze({ size: 11, lineHeight: 14, color: "text-weaker", noWrap: true });

function label(text) {
    return ui.text(text, LABEL);
}

function value(text) {
    return ui.text(text, VALUE);
}

function faint(text) {
    return ui.text(text, FAINT);
}

function divider() {
    return ui.box({ w: 1, h: 14, fill: "border-weak", shrink: false });
}

function meterItem(meter, nowMs) {
    const pct = Math.min(100, Math.max(0, Number(meter.pct) || 0));
    const reset = util.fmtReset(meter.resetAt, nowMs);
    const children = [
        label(meter.label),
        ui.box({ w: 48, h: 4, radius: 2, fill: "surface-3", clip: true, shrink: false }, [
            ui.box({ w: pct + "%", h: "full", fill: "text-base", opacity: 0.55 }),
        ]),
        value(pct + "%"),
    ];
    if (reset) children.push(ui.text(reset, { size: 11, lineHeight: 14, color: "text-weaker", opacity: 0.65, noWrap: true }));
    return ui.row({ align: "center", gap: 6, shrink: false }, children);
}

function renderBar(state, actions) {
    const snap = state.snapshot;
    const error = state.error;
    const loading = state.loading === true;
    const nowMs = state.nowMs;
    const offsetSeconds = state.offsetSeconds;
    const meters = snap && Array.isArray(snap.meters) ? snap.meters : [];
    const hasMeters = meters.length > 0;
    const models = snap && Array.isArray(snap.models) ? snap.models : [];

    const center = [];
    if (hasMeters) {
        for (let i = 0; i < meters.length; i++) {
            if (i > 0) center.push(divider());
            center.push(meterItem(meters[i], nowMs));
        }
    } else {
        const text = snap && snap.loginRequired ? "未登录" : error || (loading ? "加载中…" : "暂无数据");
        center.push(ui.text(text, { size: 11, lineHeight: 14, color: "text-weak", noWrap: true, truncate: true }));
    }

    if (snap) {
        center.push(divider());
        center.push(
            ui.row({ align: "center", gap: 4, shrink: false }, [
                label("今日"),
                value(util.fmtUsd(snap.todayCost)),
                faint("·"),
                value(util.fmtTokens(snap.todayTokens)),
                faint("·"),
                value(String(Number(snap.todayRequests) || 0) + " 次"),
            ])
        );
        center.push(divider());
        center.push(
            ui.row({ align: "center", gap: 4, shrink: false }, [
                label("本月"),
                value(util.fmtUsd(snap.monthCost)),
                faint("·"),
                value(util.fmtTokens(snap.monthTokens)),
            ])
        );
        if (models.length > 0) {
            center.push(divider());
            const modelChildren = [label("模型")];
            for (let i = 0; i < models.length; i++) {
                if (i > 0) modelChildren.push(faint("·"));
                modelChildren.push(
                    ui.text(models[i].model, {
                        size: 11,
                        lineHeight: 14,
                        color: "text-base",
                        noWrap: true,
                        truncate: true,
                        maxW: 180,
                    })
                );
                modelChildren.push(
                    ui.text(util.fmtUsd(models[i].costUsd), {
                        size: 11,
                        lineHeight: 14,
                        color: "text-weak",
                        tabular: true,
                        noWrap: true,
                        opacity: 0.65,
                    })
                );
            }
            center.push(ui.row({ align: "center", gap: 4, minW: 0 }, modelChildren));
        }
    }

    const right = [];
    if (error && hasMeters) {
        right.push(
            ui.text(error, {
                size: 11,
                lineHeight: 14,
                color: "status-danger",
                noWrap: true,
                truncate: true,
                maxW: 260,
                help: error,
            })
        );
    }
    if (snap) {
        const at = util.parseIso(snap.fetchedAt);
        if (util.isFiniteNum(at)) {
            right.push(ui.text(util.localClock(at, offsetSeconds), { size: 11, lineHeight: 14, color: "text-weaker", noWrap: true }));
        }
    }
    if (snap && snap.loginRequired) {
        right.push(
            ui.button({
                text: "登录",
                variant: "ghost",
                size: "small",
                onPress: () => actions.onLogin(),
            })
        );
    }
    right.push(
        ui.button({
            text: loading ? "刷新中…" : "刷新",
            variant: "ghost",
            size: "small",
            disabled: loading,
            onPress: () => actions.onRefresh(),
        })
    );

    return ui.col({ w: "full", fill: "bg-weak" }, [
        ui.divider(),
        ui.row({ w: "full", minH: 30, px: 14, py: 4, gap: 10, align: "center" }, [
            label("Go 用量"),
            divider(),
            ui.row({ grow: 1, minW: 0, wrap: true, align: "center", justify: "center", gap: 12 }, center),
            ui.row({ align: "center", gap: 6, shrink: false }, right),
        ]),
    ]);
}

module.exports = {
    renderBar: renderBar,
};
