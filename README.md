# AI Quota Panel

在 VS Code / Trae CN 的**活动栏侧边栏**里集中查看各家 AI 编程套餐的额度与账户余额，不用再逐个打开各家控制台或插件。

## 支持的平台

**套餐额度**（展示 5 小时 / 每周 / 每月 等用量窗口与重置时间）

| 平台 | 数据来源 |
| --- | --- |
| 火山引擎 | 方舟 `GetAFPUsage` / `GetCodingPlanUsage` |
| MiniMax CN | Coding Plan `remains` 接口 |
| MiniMax Global | Coding Plan `remains` 接口 |
| Kimi CN | 本机 Kimi Code 登录态 |

**账户余额**（折叠时直接在标题栏显示余额数值）

| 平台 | 数据来源 |
| --- | --- |
| DeepSeek | `GET /user/balance` |
| 硅基流动 | `GET /v1/user/info` |
| OpenRouter | `GET /api/v1/key` |
| Kimi Global | `GET /v1/users/me/balance` |
| Xiaomi MIMO | `GET /v1/platform/balance`、`GET /v1/platform/token_plan` |
| 模力方舟 | `GET /v1/tokens/packages/balance` |
| PPIO | `GET /openapi/v1/billing/balance/detail` |

其余平台（Bigmodel、阿里云、腾讯云、Z.ai、BytePlus、AWS、小马算力）目前官方未开放额度查询接口，在平台选择面板中标注为「暂不支持」。

## 功能

- **平台自选**：左上角「☰ 平台」按钮打开分组勾选面板，可按需显示平台，选择结果持久化保存。
- **纵向排列**：所有平台纵向排列，每个平台可独立折叠/展开，折叠时标题栏仍显示最高用量或余额。
- **统一刷新**：顶部「全部刷新」刷新所有已显示的平台；每个平台也可单独刷新。
- **自动刷新**：默认每 5 分钟刷新一次，可在设置中调整或关闭。
- **套餐类型切换**：火山引擎支持在 Agent Plan 与 Coding Plan 之间切换，或自动识别。

## 凭证安全

- 所有 API Key 通过各平台卡片上的**「API 设置」**表单填写。
- 凭证保存在 VS Code **SecretStorage**（系统密钥链）中，**不会**写入 `settings.json`，**不会**打印到日志，**不会**打包进 VSIX。
- 界面不回显明文；已保存的字段显示为「已保存，留空保持不变」。
- Kimi Code 额度直接读取本机 `~/.kimi-code` 的 OAuth 登录态，无需 API Key。

## 设置项

| 配置项 | 说明 |
| --- | --- |
| `aiQuota.planType` | 火山引擎套餐类型：`auto` / `agent` / `coding` |
| `aiQuota.visibleProviders` | 侧边栏显示的平台列表 |
| `aiQuota.kimiHome` | Kimi Code 配置目录，留空时自动探测 |
| `aiQuota.refreshIntervalMinutes` | 自动刷新间隔（分钟），`0` 表示关闭 |

## 隐私

本扩展只在你主动点击刷新或开启自动刷新时，向各平台官方接口发起查询请求。扩展不收集、不上报任何遥测数据，也不会将你的 Key 发送到除对应平台官方域名以外的任何地址。

## License

MIT
