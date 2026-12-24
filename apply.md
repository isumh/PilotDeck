# EastYunDesk Transformation — Apply Report

## Branch
- Working branch: `feature/requirement-4-20261224-1503` (based on `release/eastyun-desk-20261224` = `06c96b5`)

## §0 — zh-CN i18n brand text
- Replaced `EastYunDesk` → `东云智台` in all 8 zh-CN locale files (`ui/src/i18n/locales/zh-CN/*.json`).
- `ui/src/i18n/locales/zh-CN/settings.json` has 27 occurrences of `东云智台`, matching the reference.
- English locale files retain `EastYunDesk`.

## §1 — Engineering rename (`pilotdeck` → `eastyundesk`, `pilot` → `eastyun`)
- **Pass 1 (`pilotdeck` → `eastyundesk`)**: 5 perl passes across 2555+ files. 28 files renamed via `git mv` (e.g. `src/cli/pilotdeck.ts` → `src/cli/eastyundesk.ts`, `docs/pilotdeck-onboarding-api.openapi.yaml` → `docs/eastyundesk-onboarding-api.openapi.yaml`, `skills/pilotdeck-skills-migration/` → `skills/eastyundesk-skills-migration/`).
- **Pass 2 (`pilot` → `eastyun`)**: `src/pilot/` → `src/eastyun/` (329 files processed). All identifiers renamed (`PilotConfigStore` → `EastYunConfigStore`, `loadPilotConfig` → `loadEastYunConfig`, `parsePilotConfig` → `parseGatewayConfig`, etc.).
- **Rust remote-worker rename**: `pilotdeck-worker` → `eastyundesk-worker` in `packages/remote-worker/Cargo.toml` and related files.
- **Package names**: Root package `eastyun-desk`, UI package `eastyun-desk-ui`, desktop package `eastyundesk-desktop`, scoped config package `@eastyundesk/config`.
- **Typo fixes**: `eastyunDeckConfig` → `eastyunDeskConfig` (45+ source files), `eastyunDeck` → `eastyunDesk` (16+ files for variable name variants).
- **`.gitattributes`/`.gitignore`/`.dockerignore`**: Updated all `pilotdeck` references to `eastyundesk`.
- **Preserved upstream identity strings**: `OpenBMB/PilotDeck`, `pilotdeck.openbmb.cn`, `raw.githubusercontent.com/OpenBMB/PilotDeck`, `github.com/OpenBMB/PilotDeck`.

## §2 — Settings sidebar disabled items
- `ui/src/components/settings/view/SettingsSidebar.tsx`: Added `disabled: true` to `agentSearch` and `computerUse` menu items, with a JSDoc comment on the `disabled` field.

## §3 — Hide built-in skills
- **New file**: `src/extension/skills/hiddenBuiltinSkills.ts` — exports `HIDDEN_BUILTIN_SKILLS` set (12 skills: `1password`, `apple-notes`, `apple-reminders`, `bear-notes`, `blogwatcher`, `github`, `gog`, `himalaya`, `notion`, `obsidian`, `tmux`, `trello`) and `isHiddenBuiltinSkill()` predicate.
- `src/extension/skills/SkillManager.ts`: Imported `isHiddenBuiltinSkill`, added `.filter()` in `list()` method, added `not_found` check in `read()` method for hidden builtin skills.

## §4 — About page text
- `ui/src/components/settings/view/about/index.tsx`: Default version `"1.0"`, release link `https://www.ceairyn.com`.
- `apps/desktop/src/desktopAbout.ts`: Unchanged (matches reference; `projectWebsite` = `https://github.com/OpenBMB/PilotDeck`).

## §5 — Onboarding wizard GitHub removal
- `ui/src/components/onboarding/view/hooks/useOnboardingWorkspace.ts`: Removed GitHub clone functionality.
- `ui/src/components/onboarding/view/subcomponents/WorkspaceStep.tsx`: Removed GitHub URL fields.
- i18n: Removed `githubLabel`/`githubPlaceholder`/`githubHint` keys, updated `newHint` text in en/zh-CN onboarding.json.
- Test files: `useOnboardingWorkspace.test.tsx`, `WorkspaceStep.test.tsx` updated.

## §6 — Default LLM provider (`yna-llm`) + three-step onboarding wizard
- **`ui/src/components/onboarding/view/constants.ts`**: Added `BUILTIN_PROVIDER`, `BUILTIN_PROVIDER_ID='yna-llm'`, `BUILTIN_PROVIDER_URL='http://ai-gw.ceairyn.com/v1'`, `BUILTIN_MODEL_ID='qwen3.8-27b'`, `BUILTIN_AGENT_MODEL`, `CONFIGURED_ONBOARDING_STEP_IDS`. Changed `ONBOARDING_STEP_IDS` to `['language', 'connection', 'workspace']`.
- **`ui/src/components/onboarding/view/Onboarding.tsx`**: Uses `BUILTIN_PROVIDER` as `initialProvider`, `CONFIGURED_ONBOARDING_STEP_IDS` when API key stored, `requirePassedTest` on ConnectionStep.
- **Deleted**: `ui/src/components/onboarding/view/subcomponents/ProviderStep.tsx`.
- **`ui/src/components/onboarding/view/hooks/useLlmSetup.ts`**: Copied from reference.
- **`ui/src/components/onboarding/view/subcomponents/ConnectionStep.tsx`**: Copied from reference.
- **`ui/src/components/onboarding/view/subcomponents/SetupSidebar.tsx`**: Copied from reference.
- **`ui/src/components/onboarding/view/llmSetupUtils.ts`**: Copied from reference.
- **`ui/src/components/onboarding/view/types.ts`**: Copied from reference.
- **`ui/src/components/settings/view/modelPool/utils/catalogProviders.ts`**: Added `BUILTIN_PROVIDER_ID`, `BUILTIN_PROVIDER_URL`, `BUILTIN_MODEL_ID` exports.
- **`ui/server/services/eastyundeskConfig.js`**: `buildBuiltinProvider()`, `buildFirstRunEastYunDeskConfig()`, `ensureDefaultEastYunDeskConfigFile()` (returns `{created: boolean}`), `isLocalProvider()` includes `BUILTIN_PROVIDER_ID`.
- **`ui/server/index.js`**: `ensureDefaultEastYunDeskConfigFile()` import, `backfillOnboardingCompletion()` function, `configExistedBefore` in startup.
- **`ui/src/components/settings/view/modelPool/components/ProviderCard.tsx`**: `BUILTIN_PROVIDER_ID` locked provider UI (delete disabled for builtin).
- **`ui/src/components/settings/view/modelPool/components/ModelsSection.tsx`**: `canAddProvider` prop (default `false`, locks provider creation).
- **`ui/src/components/settings/view/modelPool/components/ModelsSection.test.tsx`**: Locked provider test.
- **`ui/src/components/onboarding/view/hooks/useOnboardingWorkspace.ts`** + test files: Updated.
- **`ui/src/components/onboarding/view/subcomponents/LlmSetup.integration.test.tsx`**: Inline `ProviderPicker`.
- i18n: Removed `provider` step from en/zh-CN onboarding.json, added `testRequired` connection message. Added `addProviderLocked` and `builtinProviderLocked` keys in en/zh-CN settings.json.
- **`apps/desktop/src/main.ts`**: Simplified `pick-folder` IPC handler (removed `createWorkspaceFolderPicker`).

## §7 — Disable auto-update
- `apps/desktop/src/main.ts`: Added `UPDATES_ENABLED = false` flag and `disabledUpdates` no-op object. `getUpdateController()` returns `disabledUpdates` when flag is false. All update IPC handlers remain intact.

## §8 — Known failure baseline
- CI workflows (`desktop-smoke.yml`, `web-regression.yml`) exclude auto-update test suites: `desktopUpdateNetwork.test.ts`, `desktopUpdateAvailability.test.ts`, `desktopUpdates.spec.ts`, `desktopAutoUpdate.test.ts`, `jsonReleaseProvider.test.ts`.
- These exclusions match the reference exactly.

## §9 — build-installer.yml + workflow simplification + CI/packaging/release chain repair
### Workflows
- **New**: `.github/workflows/build-installer.yml` — installer build pipeline.
- **Deleted** (9): `desktop-assets.yml`, `desktop-package-linux.yml`, `desktop-package-macos.yml`, `desktop-package-windows.yml`, `obs-delete-check.yml`, `obs-release-retention.yml`, `obs-sync-debug.yml`, `release-to-obs.yml`, `remote-worker.yml`.
- **Restored/verified** (4): `release.yml`, `release-retry.yml`, `windows-release-signature-audit.yml`, `windows-signing-check.yml` (match reference).
- **Updated** (6): `desktop-build.yml`, `desktop-linux.yml`, `desktop-macos.yml`, `desktop-smoke.yml`, `desktop-windows.yml`, `web-regression.yml` (all match reference).
- **Deleted** `.github/scripts/` (11 files): All OBS-related scripts (`OBS-DEBUG.md`, `OBS-RELEASE.md`, `OBS-RETENTION.md`, `obs_release_retention.py`, `obs_retention_delete_check.py`, `obs_sync_debug.py`, `release_to_obs.py`, `test_obs_release_retention.py`, `test_obs_retention_delete_check.py`, `test_obs_sync_debug.py`, `test_release_to_obs.py`).

### Release scripts
- **New** (4): `apps/desktop/scripts/archive-paths.mjs`, `finalize-release-assets.mjs`, `resolve-release-identity.mjs`, `validate-release-identity.mjs`.
- **Updated** (8): `build-runtime.mjs`, `download-node.mjs`, `download-playwright-browsers.mjs`, `verify-release-assets.mjs`, `create-release-notes.mjs`, `create-release-manifest.mjs`, `set-ci-version.mjs`, `normalize-linux-x64-artifact.mjs`.
- **Updated test/script files**: `detect-release.mjs`, `detect-release.test.mjs`, `classify-ci-changes.mjs`, `classify-ci-changes.test.mjs`, `desktop-smoke-workflow.test.mjs`, `workflow-boundaries.test.mjs`, `retry-release-build.test.mjs`, `verify-update-download.cjs`, `windows-signing.test.mjs`.

### Package config
- `package.json`: Root name `eastyun-desk`, `bin` entry `eastyundesk` → `./dist/src/cli/eastyundesk.js`.
- `ui/package.json`: Name `eastyun-desk-ui`.
- `apps/desktop/package.json`: Name `eastyundesk-desktop` (matches reference).
- `apps/desktop/electron-builder.config.cjs`: Matches reference.

### Other file fixes
- `ui/server/utils/eastyunPaths.test.js`: `eastyundesk-ui` → `eastyun-desk-ui` in temp directory names.
- `ui/server/services/webUpdateService.js`: `eastyundesk-ui` → `eastyun-desk-ui` in pnpm filter.
- `ui/server/services/mcpConfig.test.js`: `eastyundesk-ui` → `eastyun-desk-ui` in temp directory names.
- `src/adapters/channel/tui/app/EastYunDeskLogo.tsx`: `Pilot` → `EastYun` in logo text.
- `ui/src/components/code-editor/utils/pdfSearch.spec.ts`: `Pilot` → `EastYun` in test data.
- `docs/remote-workspaces.md`: Updated to match reference (trimmed content).
- `apps/desktop/scripts/retry-release-build.test.mjs`: `EastYunDesk` → `PilotDeck` (preserving upstream identity in test fixtures).

## Verification
- All reference files match their workspace counterparts (verified via `diff`).
- No remaining `eastyunDeck` typo (grep returns zero).
- No remaining `pilot`/`Pilot` references in source code (except upstream identity strings and the `Pilot` in `EastYunDeskLogo.tsx` comment which matches reference).
- No remaining `eastyundesk-ui` that should be `eastyun-desk-ui`.
- All 11 workflows in `.github/workflows/` match the reference.
- `ProviderStep.tsx` deleted; no imports remain.
- `hiddenBuiltinSkills.ts` has correct `"himalaya"` (not `"himalia"`).
