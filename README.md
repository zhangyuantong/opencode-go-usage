# OpenCode Go Usage

**A local-only bottom bar for OpenCode Desktop that shows your OpenCode Go quota.**

![preview](https://raw.githubusercontent.com/zhangyuantong/opencode-go-usage/main/assets/preview.svg)

[![OpenCode 2.2+](https://img.shields.io/badge/OpenCode-2.2%2B-111827?style=flat-square)](https://opencode.ai)
[![npm](https://img.shields.io/npm/v/opencode-go-quota-bar?style=flat-square)](https://www.npmjs.com/package/opencode-go-quota-bar)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)
[![GitHub release](https://img.shields.io/github/v/release/zhangyuantong/opencode-go-usage?style=flat-square)](https://github.com/zhangyuantong/opencode-go-usage/releases)

> 非官方个人插件。只支持 **OpenCode Go 套餐**；普通 API key 用户不适用。  
> 只在本机运行：token 存在 OpenCode 插件存储里，不经过任何第三方服务器。

## 功能

- **底部横条**：常驻 OpenCode Desktop 窗口底部，横向显示 Rolling / Weekly / Monthly 额度
- **完整信息**：百分比、进度条、已用金额、重置倒计时
- **今日 / 本月**：花费、token、请求数
- **模型拆分**：今日 top 模型及各自花费
- **自动刷新**：每分钟一次；token 到期前自动续
- **纯本地**：登录用 device flow，token 由 OpenCode 插件存储管理；没有云端中转、没有项目文件

## 版本适配

- **OpenCode Desktop 2.6+（Rune / Psychoscript）**：使用 `rune/go-usage/` 插件目录
- **OpenCode Desktop 2.2–2.5（Electron）**：仍使用包根部的 `src/` + `dist/gui-experimental.cjs`，保持兼容

## 安装（OpenCode Desktop 2.6+）

2.6 起桌面端换成 Rune 内核，只加载 Psychoscript 插件目录（`plugin.toml` + `init.js`），旧的 Electron `.cjs` GUI 包不再生效。

1. 取得 `rune/go-usage/` 整个目录（里面直接是 `plugin.toml`、`init.js`、`api.js`、`view.js`、`util.js`）：
   - 从 npm 包取：`npm pack opencode-go-quota-bar@latest`，解压后取 `package/rune/go-usage/`
   - 或从 GitHub 仓库取 `rune/go-usage/`
2. 复制到 Rune 的插件目录（2.6.0 实测数据目录是 `rune-opencode.stable`）：

   ```text
   %APPDATA%\rune-opencode.stable\plugins\go-usage\
   ```

   macOS / Linux 对应 Rune 数据目录下的 `plugins/go-usage/`。
3. 重启 OpenCode Desktop（或在 **Settings → Extensions → Plugins** 里点 Reload）；首次运行会弹出信任确认，允许插件运行（它需要网络能力访问 OpenCode Console）。
4. 在命令面板运行 **“Go 用量：登录 / 重新授权”**，按提示在浏览器完成授权（2.6+ 首次需要重新登录一次）。

## 安装（OpenCode Desktop 2.2–2.5 / 旧版 Electron）

```bash
opencode plugin add opencode-go-quota-bar
```

或在 `~/.config/opencode/opencode.jsonc` 里加：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "opencode-go-quota-bar"
  ]
}
```

## 首次登录

1. 打开命令面板，搜 **“Go 用量：登录 / 重新授权”**；
2. 浏览器会打开 Console 授权页，界面会提示 6 位验证码；
3. 在 Console 点 **Authorize**；
4. 底部横条会在几秒内自动刷新出数据。

退出登录：命令面板搜 **“Go 用量：退出登录”**。  
换账号、token 失效、刷新失败，也重新跑一次登录命令即可。

## 隐私

- 不经过任何第三方服务器；只请求 OpenCode Console 官方接口。
- token 存在 OpenCode 插件存储里，不写入项目目录，也不会被提交到 git。
- 插件不记录你的会话内容；只读额度、花费、token 数、模型名。
- 依赖 OpenCode Console 的网页内部接口；接口字段变化时需要更新插件。

## 常见问题

**底部横条没出现（2.6+）？**  
确认 `%APPDATA%\rune-opencode.stable\plugins\go-usage\plugin.toml` 存在，**Settings → Extensions → Plugins** 里 `go-usage` 是启用状态，并且首次弹窗已点允许。

**显示“未登录”？**  
命令面板运行 **“Go 用量：登录 / 重新授权”**。

**数字不动 / 获取失败？**  
先点横条右侧的「刷新」；还不行就重新登录。Console 接口偶发 500 时会保留上次数字并显示错误。

## 开发

Rune / Psychoscript 部分是纯 CommonJS JS，无需构建，改完保存后会热重载（或在 Plugins 页点 Reload）：

```text
rune/go-usage/
  plugin.toml
  init.js   # setup、命令、定时刷新、底部横条 slot
  api.js    # Console API、device flow、token 存储
  view.js   # 声明式 ui.* 底部横条
  util.js   # 时间 / 编码 / 格式化工具
```

旧版 Electron 部分开发方式不变：

```bash
git clone https://github.com/zhangyuantong/opencode-go-usage.git
cd opencode-go-usage
npm install --no-save @opencode/plugin@2.2.5 vite@^7 vite-plugin-solid@^2.11 solid-js@^1.9 @types/node@^22
npm run build
```

## License

MIT
