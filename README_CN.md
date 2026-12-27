<div align="center">

<img src="docs/images/logo.png" width="72" height="72" alt="x-health-kit 图标" />

# x-health-kit

零密码、纯本地运行的 X（Twitter）账号限流检测与发推前预检工具。

[English](README.md) | 简体中文

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/协议-PolyForm_Noncommercial_1.0.0-111318)](LICENSE)
[![Python 3.9+ 标准库](https://img.shields.io/badge/Skill-Python_3.9%2B_零依赖-24292F)](skills/x-health-kit/SKILL.md)
[![离线 CSP 零外传](https://img.shields.io/badge/网页安全-connect--src_'none'-067647)](web/public/_headers)
[![双端对拍测试](https://img.shields.io/badge/测试-10_Python_%2B_6_TS_对拍通过-1E4E8C)](.github/workflows/ci.yml)

</div>

<p align="center">
  <img src="docs/images/hero-banner-zh.png" alt="x-health-kit 项目概览封面" width="100%" />
</p>

`x-health-kit` 帮你直接在本地排查 X 账号限流和掉量原因，并在发推前检查草稿风险。同一仓库包含静态网页版 `web/` 和纯 Python 标准库 Agent Skill `skills/x-health-kit/`，两者共用 `rules/` 下的公开规则，覆盖 40 项 X 官方规范标签（12 项账号级、23 项单帖级、5 项地区/版权屏蔽，另含 1 项旧别名）。

全程不要账号密码、Cookie 或 API Key。导入 X 官方导出的月报、数据分析或 `tweets.js` 存档，或者按指引跑防登录墙误报的外部自查，页面会直接输出「现在健不健康、具体问题在哪、接下来怎么改」三段直白结论。

---

## 真实界面预览

<p align="center">
  <img src="media-assets/01-web-light-empty-home.png" alt="账号体检首屏" width="49%" />
  <img src="media-assets/04-web-light-demo-report-top.png" alt="三段式人话体检报告" width="49%" />
</p>
<p align="center">
  <img src="media-assets/06-web-dark-demo-report-top.png" alt="暗色模式体检报告" width="49%" />
  <img src="media-assets/10-web-light-demo-preflight.png" alt="发推前防限流预检" width="49%" />
</p>

*以上均为本地打包后的实拍截图，页面右上角支持一键切换中文与英文。桌面端与手机端浅/暗色完整高清素材存放在 [`media-assets/`](media-assets/) 目录。*

---

## 快速上手

### 方式一：运行本地网页版（或 1 分钟部署到 Cloudflare Pages）

运行完整 Vitest 测试需要 **Node.js 22.12+**（仅执行 Vite 构建在 Node.js 20.19+ 也可运行）：

```bash
cd web
npm ci
npm run dev
```

打包成纯静态文件：

```bash
cd web
npm run build
```

挂到 Cloudflare Pages 免费托管时，按下面配置部署（离线安全头自动读取生效）：

| Cloudflare Pages 配置项 | 填写内容 |
| :--- | :--- |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| 离线安全头 | 自动读取 [`web/public/_headers`](web/public/_headers)（强制 `connect-src 'none'`） |

### 方式二：安装为 Agent Skill（支持 Antigravity、Claude Code、Cursor、Codex CLI、Gemini CLI）

使用 `skills` CLI 一键安装：

```bash
npx skills add zhaomason1991/x-health-kit
```

不想装额外 CLI 工具，也可以克隆仓库后手动复制目录：

```bash
git clone https://github.com/zhaomason1991/x-health-kit.git
# 将 skills/x-health-kit 复制到所用 Agent 的 skills 目录（例如 ~/.agents/skills/x-health-kit）
```

安装后可直接发给 AI 的示例话术：

- “用 x-health-kit 读取我本地的 Under the Hood JSON 和 Analytics CSV，告诉我账号是不是真被限流了，给一份 7 天恢复计划”
- “用 x-health-kit 分析我的 tweets.js 存档，排查是不是因为外链、短时间连发或内容重复拉低了互动”
- “用 x-health-kit 的发推前预检扫一下这条草稿有没有限流触发词或 AI 模板腔，帮我改出两版自然一点的文案”

也可以直接在命令行调用内置脚本（仅用 Python 3.9+ 标准库，不需要 `pip install`）：

```bash
# 账号体检（没有的文件对应参数省略即可；另支持 --tweets-js、--posts-file、--incognito-json、--redact-mode summary）
python -B skills/x-health-kit/scripts/analyze_account_health.py \
  --handle "你的用户名" \
  --uth-json "./under_the_hood.json" \
  --csv "./account_analytics_content.csv" \
  --lang zh \
  --json

# 发推前草稿预检
python -B skills/x-health-kit/scripts/check_post_risk.py \
  --text "准备发布的推文草稿内容" \
  --prev-text "可选：上一条刚发过的推文，用来检查重复度" \
  --lang zh \
  --json
```

---

## 工作原理与支持的数据

<p align="center">
  <img src="docs/images/workflow-strip-zh.png" alt="x-health-kit 三层本地排查流程" width="100%" />
</p>

手头有任何一项数据就能开始查，不必全部凑齐：

| 数据来源 | 账号门槛 | 能查出什么 |
| :--- | :--- | :--- |
| **4 项外部视角自查** | 免费，无需文件 | 生成可复制链接，排查主页、搜名字、搜「最新」帖和评论折叠；把无痕窗口弹出的登录框单独区分，避免误报成限流。 |
| **官方限流月报（`.json`）** | 免费，需满 1 年且上月发满 10 帖 | 1:1 对齐 `xai-org/x-algorithm` 中的 40 项规范标签（另含 1 项别名），自动匹配原帖 ID 与欧盟/英国/日本/澳洲/巴西/版权官方申诉直链。 |
| **X 数据分析（`.csv`）** | 蓝 V 会员电脑网页导出 | 兼容单帖明细表与每日总览表。用 R-7 中位数、双尾 Mann-Whitney U 检验和 Cliff's Delta 区分真掉量与爆款自然回落，拆出每千次浏览互动与个人外链损耗。 |
| **免费存档（`tweets.js`）** | 免费，申请打包约等 24 小时 | 手动解压官方压缩包后导入 `data/tweets.js`。把未满 48 小时的新帖、评论与纯转推从原创趋势统计里隔离开，同时对非转推内容跑 n-gram（英文 2-gram / 中文 3-gram）重复度与外链识别。 |
| **直接粘贴近期推文** | 免费，即开即用 | 粘贴最近 5–20 条推文，快速扫出重复模板、诱导评论话术和标签堆叠。 |

---

## 离线实测输出与双端结构

<p align="center">
  <img src="docs/images/real-output-zh.png" alt="CLI 真实输出节选与单仓双端目录结构" width="100%" />
</p>

网页端与 Python Skill 均通过 `scripts/sync_rules.py` 从 `rules/*.json` 同步规则；CI 每次提交都会核验双端字节一致，并跑完 `tests/` 下的 10 项 Python 测试与 `web/src/engine/parity.test.ts` 中的 6 项 TypeScript 数值对拍测试。

<details>
<summary>在本地跑完整套校验与对拍测试</summary>

```bash
# 1. 核验规则双端同步与敏感信息防泄露
python -B scripts/verify_sync.py

# 2. 运行 Python 引擎、解析器与本地安全测试（10 项）
python -B tests/test_engine_and_safety.py

# 3. 运行 TypeScript 引擎与双端数值对拍测试（6 项）
npm test --prefix web

# 4. 验证网页端静态打包
npm run build --prefix web
```

</details>

---

## 安全设计与它不做什么

部署到 Cloudflare Pages 等支持 `_headers` 的静态托管平台时，[`web/public/_headers`](web/public/_headers) 会下发 `Content-Security-Policy: connect-src 'none'`，在浏览器层面强制断网；本地网页解析与 Python 脚本本身也均不发起任何网络请求。

外部视角核验只生成可复制直达链接，由你换非关注小号或请朋友手动打开确认，绝不拿登录态去自动抓 `x.com` 搜索页或回复页，以免把正常账号抓进风控。

本地运行 Python 脚本时，解析器会主动拦截 UNC 网络路径、Windows 保留设备名（`CON`、`NUL` 等）、符号链接、敏感系统目录和超大文件（两端解析器统一限 JSON/CSV 10 MB、`tweets.js` 35 MB；CLI 纯文本另限 2 MB，网页端上传入口先做 35 MB 预检）。网页端复制给外部 AI 的提示词会自动打码邮箱、手机号与密钥形态，也支持切到「只发统计结论，不带帖子原文」。

需要提前说清边界：没有任何第三方工具能替你手工删掉 X 后台标签，也没法保证改完立刻出爆款。带外链的帖子常夹杂推广题材差异，报告里的历史对比结论应配合 7 天新发法实测来确认因果。

---

## 协议与参与贡献

本项目采用 **[PolyForm Noncommercial 1.0.0](LICENSE)** 协议公开源码。个人非商用体检、本地部署、学习与审查代码完全免费；未经作者书面许可，禁止商业机构使用、套壳做成收费网站/商业 SaaS 或打包售卖检测报告。

如果 X 后续更新了 `underTheHoodLabels.strato` 标签或 CSV 表头格式，欢迎直接提 Issue 或 Pull Request。提交至本仓库的贡献默认按仓库现行协议纳入项目。
