# opencode-go-usage

OpenCode Desktop 的 OpenCode Go 用量底部横条（实验性桌面插件）。

- 横向显示 Rolling / Weekly / Monthly 额度、已用金额、重置倒计时
- 今日 / 本月花费、token、请求数
- 今日模型拆分
- 每分钟自动刷新；token 到期前自动续
- 首次使用在命令面板运行 **「Go 用量：登录 / 重新授权」**，浏览器授权即可；token 存在 OpenCode 插件存储里，不写明文文件

## 要求

- OpenCode Desktop **2.2.0+**（当前验证 2.2.5）
- 一个 OpenCode Go 套餐账号

## 安装

```bash
opencode plugin add github:zhangyuantong/opencode-go-usage
```

或者在 `~/.config/opencode/opencode.jsonc` 里加：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "github:zhangyuantong/opencode-go-usage"
  ]
}
```

保存后 OpenCode 会自动重载。

### GitHub 直连不通时

如果公司网络访问不了 `github.com:443`，`opencode plugin add github:...` 会失败。可以直接在 GitHub 页面点 **Code → Download ZIP**，解压到：

```
~/.config/opencode/plugins/opencode-go-usage
```

OpenCode 会自动发现并加载，不需要改 `opencode.jsonc`。

## 首次登录

1. 打开命令面板，搜 **“Go 用量：登录 / 重新授权”**；
2. 浏览器会打开 Console 授权页，命令面板下方/右上角会弹出 6 位验证码；
3. 在 Console 点 Authorize；
4. 底部横条会在几秒内自动刷新出数据。

登录后 token 存在 OpenCode 的插件存储里；退出登录用命令面板 **“Go 用量：退出登录”**。

## 开发

```powershell
git clone https://github.com/zhangyuantong/opencode-go-usage.git
cd opencode-go-usage
npm install --no-save @opencode/plugin@2.2.5 vite@^7 vite-plugin-solid@^2.11 solid-js@^1.9 @types/node@^22
npm run build
```

运行时不需要 `node_modules`：OpenCode 自己提供 `@opencode/plugin`，`dist/gui-experimental.cjs` 是预构建的。仓库里不提交依赖，避免 Git 安装时跑一遍依赖安装。

本地加载：

```jsonc
"plugins": [
  "C:/path/to/opencode-go-usage"
]
```

`dist/gui-experimental.cjs` 是预构建的桌面 UI bundle，仓库里会提交；从 Git 安装时不需要再 build。

## 结构

```
src/
  index.ts   服务端：登录、token 刷新、调 Console 接口、注册 RPC
  rpc.ts     RPC 契约（GUI 和 server 共用）
  gui.tsx    桌面端 UI：底部横条
  types.ts   共用类型
dist/
  gui-experimental.cjs   构建产物（OpenCode Desktop 加载）
```

## 已知限制

- 桌面插件 API 仍是 experimental，OpenCode 升级可能改接口。
- 依赖 OpenCode Console 的网页内部接口，接口字段变了需要改 `src/index.ts`。
- 只在 OpenCode Desktop 运行时显示。
- token 刷新使用一次性 refresh token；刷新失败时重新运行登录命令即可。
