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

`.github/workflows/build-installer.yml` 在 `push` 到 `main` / `release/**`、相关路径的 `pull_request`
（只校验产物、不发 Release），或手动 `workflow_dispatch` 时触发，
matrix 覆盖 Windows / macOS / Linux（Node 22 + pnpm 10）。产物在对应 Actions run 的 **Artifacts**：

| Artifact | 内容 |
|---|---|
| `eastyundesk-installer-windows-x64` | `*.exe` 安装包 + `.blockmap` + `latest.yml` |
| `eastyundesk-installer-macos` | `*-mac-arm64.dmg` / `*-mac-x64.dmg`、对应 `*.zip` + `*.zip.blockmap` + `latest-mac.yml` |
| `eastyundesk-installer-linux-x64` | `*-linux-amd64.deb`（组装阶段改名为 `-linux-x64.deb`）+ `latest-linux.yml` |

Artifacts 默认保留 14 天，过期后重新触发（`workflow_dispatch` 也可）即可再出。

### 版本号与 Release 资产

每次打包由 `apps/desktop/scripts/resolve-release-identity.mjs` 生成一次时间戳版本，三平台共用：

```
version = 2026.1201.1722        # YYYY.MMDD.HHmm，Asia/Shanghai，HHmm 是构建时刻
release tag = v2026.12.01-r1723 # 由 version 反推，满足 releaseService.RELEASE_TAG
```

**不要**把时间戳放进 semver 预发布段（如 `2026.1201.0-20261201-1722`）。electron-builder 的
`AppInfo.channel` 会把预发布段的第一段当作更新通道，于是 `latest*.yml` 被改名成
`20261201-1722-linux.yml`：Linux 打包在归一化 DEB 时因为找不到 `latest-linux.yml` 直接失败，
Windows 产物也静默丢掉 `latest.yml`；同时 semver 里预发布永远小于正式版，同族更新永远检测不到。
`apps/desktop/scripts/validate-release-identity.mjs` 在 `metadata` 作业里提前拦截这类版本。

`publish` 作业先用 `finalize-release-assets.mjs` 把 DEB 改名、丢掉 builder 生成的 feed、
按 manifest 重建 `latest*.yml` 并解析校验，然后才 `gh release create`。
缺任一平台产物时该步直接失败，不会发出残缺 Release；`pull_request` 触发时只做校验、不发布。

macOS 产物架构跟 runner 走：`prepare-python.mjs` 拒绝给异架构打 Python 运行时，不能交叉编译，
所以 feed 也随之变化（`latest-arm64-mac.yml` / `latest-x64-mac.yml`，客户端按自身架构选取）。
GitHub 的 `macos-latest`（arm64）目前拿不到机器，默认改用 `macos-15-intel` + `x64`；
arm64 池恢复后传 `macos_runner=macos-latest` + `macos_arch=arm64` 即可切回。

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

## 从 GitHub 下载二进制时走镜像

构建过程需要从 `github.com` 下载若干预编译产物（computer-use 驱动、
Git for Windows、部分 playwright 浏览器包等）。本机到 `github.com` 的
release 下载经常直接超时（实测 60 秒零字节），改走 GitHub 缓存镜像
**`https://xget.isumh.site`** 可以稳定拉到。

路径就是官方地址加上 `xget.isumh.site` 前缀、把 `github.com` 换成 `/gh`：

```
https://github.com/<owner>/<repo>/releases/download/<tag>/<file>
  ↓
https://xget.isumh.site/gh/<owner>/<repo>/releases/download/<tag>/<file>

https://github.com/<owner>/<repo>/archive/refs/heads/<branch>.tar.gz
  ↓
https://xget.isumh.site/gh/<owner>/<repo>/archive/refs/heads/<branch>.tar.gz

https://github.com/<owner>/<repo>/raw/refs/heads/<branch>/<path>
  ↓
https://xget.isumh.site/gh/<owner>/<repo>/raw/refs/heads/<branch>/<path>
```

实测（2026-12-01）：

| 地址 | 结果 |
|---|---|
| `xget.isumh.site` 下载 cua-driver 38 MB | 42 秒，sha256 与 `cua-driver.json` 完全一致 |
| `github.com` 下载同一个文件 | 60 秒超时，0 字节 |
| 镜像返回不存在的 tag | 404 + 明确的 JSON 错误，1 秒返回 |

注意域名是 **`xget.isumh.site`**（`isumh` 带 `h`）；`xget.isum.site` 解析失败。
Git 的 fetch/push 仍走官方地址，镜像只用于文件下载——不要把 `origin` 改成镜像。

下载脚本已经预留了覆盖用的环境变量，优先用它们而不是改代码：

| 变量 | 作用 |
|---|---|
| `EASTYUNDESK_CUA_BASE_URL` | computer-use 驱动下载前缀 |
| `EASTYUNDESK_DESKTOP_GIT_BASE_URL` | Git for Windows 下载前缀 |
| `EASTYUNDESK_DESKTOP_NODE_BASE_URL` | Node 二进制下载前缀（默认已用 aliyun） |
| `EASTYUNDESK_DESKTOP_PLAYWRIGHT_CHROME_BASE_URL` / `..._FFMPEG_BASE_URL` | playwright 浏览器包（默认已用 npmmirror） |

现有脚本已内置国内公共镜像并会自动回退，只有 `cua-driver` 这类
**只有 GitHub Release 单一来源**的产物需要手动指到 `xget.isumh.site`：

```bash
export EASTYUNDESK_CUA_BASE_URL=https://xget.isumh.site/gh/trycua/cua/releases/download/cua-driver-rs-v0.44.0
pnpm --filter eastyundesk-desktop run download-cua-driver
```

下载完务必核对 `scripts/computer-use/cua-driver.json` 里的 sha256——镜像回源失败时
可能返回错误页或旧版本，校验不过就当失败处理，不要跳过。
