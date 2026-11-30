# EastyunDesk 分支模型

本仓库是 [OpenBMB/PilotDeck](https://github.com/OpenBMB/PilotDeck) 的二次开发 fork。
上游身份标识（仓库 slug、更新源地址、遥测地址、测试夹具）保持上游原值，产品品牌统一为 EastYunDesk。

## 分支

| 分支 | 作用 | 谁推进 |
|---|---|---|
| `main` | 上游镜像线，只跟随 `OpenBMB/PilotDeck`，**不承载任何定制改造** | 由维护者在 GitHub 界面点 "Sync fork"，LOOP 不推 main |
| `release/eastyun-desk` | 定制主线，承载 §1–§9 全部 EastyunDesk 改造，长期存在 | LOOP 的 sync/apply/review/deliver 节点 |
| `feature/*`、`ci/*` | 一次性工作分支，从定制主线拉出，合回定制主线后即可删除 | 各次改造 |

## 提交流程

1. 上游更新后，先在 GitHub 界面把上游同步进 `main`（merge，不 rebase）。
2. 派发 LOOP `eastyun-desk-resync`：同步 → 改造 → 独立评审 → 人工验收 → 交付。
3. 交付节点把工作分支推到 `release/eastyun-desk` 并开 PR，PR 的 base **固定是 `release/eastyun-desk`**，不是 `main`。
4. 不要向上游 `OpenBMB/PilotDeck` 提 PR。

## 安装包

`.github/workflows/build-installer.yml` 在 `push` 到 `main` / `release/**`，或手动 `workflow_dispatch` 时触发，
matrix 覆盖 Windows / macOS / Linux（Node 22 + pnpm 10）。产物在对应 Actions run 的 **Artifacts**：

| Artifact | 内容 |
|---|---|
| `eastyundesk-installer-windows-x64` | `*.exe` 安装包 + `.blockmap` + `latest.yml` |
| `eastyundesk-installer-macos-arm64` | `*.dmg` / `*.zip` + `latest-mac.yml` |
| `eastyundesk-installer-linux-x64` | `*.deb` + `latest-linux.yml` |

Artifacts 默认保留 90 天，过期后重新触发（`workflow_dispatch` 也可）即可再出。

## PR 与快进的特例

`gh pr create --base release/eastyun-desk` 之后，如果随后又把 `release/eastyun-desk`
快进到与 `feature/*` 相同的提交，GitHub 会判定「base 已包含 head 的全部提交」，
**自动把该 PR 关掉并标记 merged**，不会留下待合并的 PR。因此：

- 需要保留一个待审 PR 时，**不要**把 release 分支快进到 head；等 PR 走 merge 提交。
- 只想让分支内容对齐时，直接 `PATCH /git/refs/heads/release/eastyun-desk` 快进即可，
  不必开 PR。

## Windows 打包的解包工具

Windows runner 的 PATH 上 Git-Bash 的 GNU tar 优先，它既读不了 zip
（`tar: This does not look like a tar archive`），又把 `-xf D:\a\...` 当 rsh 的
`host:path`（`tar: Cannot connect to D: resolve failed`）。因此解包统一走
`apps/desktop/scripts/archive-paths.mjs`：Windows 用 `%SystemRoot%\System32\tar.exe`
（bsdtar），其余平台用 `tar`。新增下载/解包脚本时不要直接 `spawnSync("tar", ...)`。

## 验证基线

判定口径只有一条：**不新增失败**。

- 根 `pnpm test`：fail 0
- ui 全量：3286 pass / 3 skip
- ui typecheck：11 条既有错误（TS2786 lucide-react × React 19、TS2339、TS2550 target ES2020）
- `apps/desktop/scripts/computer-use.test.mjs`：3 条既有失败（4 pass / 3 fail），已在未改动的基线 `a68323c2` 复现，
  根因是执行机内核禁用 `fchown`，与本次改造无关。

## 两个已知的外部依赖

1. 推送 `.github/workflows/**` 需要具备 **Workflows 读写**权限的 fine-grained PAT；
   平台注入的 OAuth token 只有 repo scope，会报 `refusing to allow an OAuth App to create or update workflow`。
2. 工作区检出目录的 `origin` 必须是官方地址 `https://github.com/isumh/PilotDeck.git`；
   指向镜像会让下游节点启动即失败：`检出目录 "PilotDeck" 已有其他来源的仓库`。
