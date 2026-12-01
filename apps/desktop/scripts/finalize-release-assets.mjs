#!/usr/bin/env node
// Assemble and validate the complete release payload without publishing it.
//
// The `publish` job of `.github/workflows/build-installer.yml` runs on pull
// requests too, where no release may be created, yet the expensive part of the
// pipeline must still be proven end to end. This script is that proof:
//
//   1. normalize the Linux DEB name (`linux-amd64` -> `linux-x64`),
//   2. require all three platform installers plus their builder feeds,
//   3. drop those feeds and rebuild the canonical `latest*.yml` feeds from the
//      manifest (this is what a wrong version scheme breaks: a prerelease
//      component makes electron-builder rename the feeds),
//   4. verify every checksum, feed and filename against the manifest.
//
// It deliberately does not reuse `verify-release-assets.mjs`: that verifier
// guards the *full* ten-installer matrix published by `release.yml`, while this
// workflow builds one architecture per platform.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { requireInstallerAssets } from "./require-installer-assets.mjs";
import { normalizeLinuxX64Artifact } from "./normalize-linux-x64-artifact.mjs";
import { validateReleaseIdentity } from "./validate-release-identity.mjs";

// Parse feeds with electron-updater itself: a feed it cannot read is a feed the
// desktop updater cannot install from. (Resolved through CJS: the package does
// not publish ESM exports.)
const { parseUpdateInfo } = createRequire(import.meta.url)("electron-updater/out/providers/Provider");

/** Environment `create-release-manifest.mjs` needs, one key per contract. */
export const REQUIRED_MANIFEST_ENV = [
  "EASTYUNDESK_RELEASE_VERSION",
  "EASTYUNDESK_RELEASE_TAG",
  "EASTYUNDESK_RELEASE_DATE",
  "EASTYUNDESK_RELEASE_BUILD_TIME",
  "EASTYUNDESK_COMMIT_SHA",
  "EASTYUNDESK_UPDATE_REPOSITORY",
];

/**
 * Payload each platform must contribute, and the architecture-specific feed name
 * the desktop updater reads (`apps/desktop/src/updates.ts` selectUpdateAssets).
 */
export const FEED_PAYLOADS = {
  windows: { feed: "latest-x64.yml", suffix: "-win-x64-setup.exe" },
  macos: { feed: "latest-arm64-mac.yml", suffix: "-mac-arm64.zip" },
  linux: { feed: "latest-linux.yml", suffix: "-linux-x64.deb" },
};

/**
 * @param {string} directory merged `download-artifact` output
 * @param {NodeJS.ProcessEnv} env release identity (`EASTYUNDESK_RELEASE_*`)
 * @returns {{ version: string, tag: string, installers: string[], feeds: string[] }}
 */
export function finalizeReleaseAssets(directory, env = process.env) {
  const missing = REQUIRED_MANIFEST_ENV.filter((name) => !env[name]?.trim());
  if (missing.length) {
    // The publish job exported these as RELEASE_* once, which the manifest
    // script does not read: it failed with "Missing required release
    // environment variable" only after the whole matrix had built.
    throw new Error(`Missing required release environment variable: ${missing.join(", ")}`);
  }
  // Re-check the identity here as well: this job can run without the metadata
  // job's outputs (re-run of a single job), and a tag that is not the inverse
  // of the version would strand differential updates.
  validateReleaseIdentity(env.EASTYUNDESK_RELEASE_VERSION.trim(), env.EASTYUNDESK_RELEASE_TAG.trim());
  // Gate on the builder's own feeds first: they are the evidence that
  // electron-builder actually ran for every platform. A version scheme that
  // makes electron-builder derive an update channel renames these files, so a
  // missing feed is reported before anything is normalized or rebuilt.
  requireBuilderFeeds(directory);
  if (readdirSync(directory).some((name) => name.endsWith("-linux-amd64.deb"))) {
    normalizeLinuxX64Artifact(directory);
  }
  const required = requireInstallerAssets(directory);
  for (const name of readdirSync(directory)) {
    if (/^latest.*\.yml$/u.test(name) || /^(?:release\.json|SHA256SUMS\.txt)$/u.test(name)) {
      rmSync(join(directory, name));
    }
  }
  runScript("create-release-manifest.mjs", directory, env);
  return verifyPayload(directory, env);
}

function requireBuilderFeeds(directory) {
  const feeds = readdirSync(directory).filter((name) => /^latest.*\.yml$/u.test(name));
  for (const [label, pattern] of [["Windows", /^latest(?:-(?:x64|arm64))?\.yml$/u], ["macOS", /^latest-[\w.-]*mac\.yml$/u],
    ["Linux", /^latest-[\w.-]*linux\.yml$/u]]) {
    if (!feeds.some((name) => pattern.test(name))) {
      throw new Error(`Missing ${label} update feed (latest*.yml) in ${directory}; `
        + `electron-builder renames the feed when the version carries a prerelease channel`);
    }
  }
}

function runScript(name, directory, env) {
  const script = fileURLToPath(new URL(`./${name}`, import.meta.url));
  const result = spawnSync(process.execPath, [script, directory], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(`${name} failed: ${(result.stderr || result.stdout || "").trim()}`);
  }
}

/** Verify checksums, filenames and the updater feeds against the manifest. */
export function verifyPayload(directory, env = process.env) {
  const digest = (file, algorithm, encoding) => createHash(algorithm).update(readFileSync(file)).digest(encoding);
  const manifest = JSON.parse(readFileSync(join(directory, "release.json"), "utf8"));
  const version = env.EASTYUNDESK_RELEASE_VERSION.trim();
  const tag = env.EASTYUNDESK_RELEASE_TAG.trim();

  if (manifest.version !== version) throw new Error(`Manifest version ${manifest.version} != ${version}`);
  if (manifest.tag !== tag) throw new Error(`Manifest tag ${manifest.tag} != ${tag}`);
  const installers = [];
  for (const asset of manifest.assets) {
    const file = join(directory, basename(asset.name));
    const size = statSync(file).size;
    if (size !== asset.size) throw new Error(`Incorrect size: ${asset.name}`);
    if (digest(file, "sha256", "hex") !== asset.sha256) throw new Error(`Incorrect SHA256: ${asset.name}`);
    if (digest(file, "sha512", "base64") !== asset.sha512) throw new Error(`Incorrect SHA512: ${asset.name}`);
    if (asset.name.startsWith("EastYunDesk-") && !asset.name.includes(`EastYunDesk-${version}-`)) {
      throw new Error(`Installer name does not carry the release version: ${asset.name}`);
    }
    if (!/\.yml$/u.test(asset.name)) installers.push(asset.name);
  }
  const checksums = readFileSync(join(directory, "SHA256SUMS.txt"), "utf8");
  for (const asset of manifest.assets) {
    if (!checksums.includes(`${asset.sha256}  ${asset.name}`)) throw new Error(`Missing checksum: ${asset.name}`);
  }

  const feeds = [];
  for (const [platform, { feed, suffix }] of Object.entries(FEED_PAYLOADS)) {
    const payload = manifest.assets.find((asset) => asset.name.endsWith(suffix));
    if (!payload) throw new Error(`Missing ${platform} payload (${suffix}) in the release payload`);
    const text = readFileSync(join(directory, feed), "utf8");
    // Parse with electron-updater itself: a feed it cannot read is a feed the
    // desktop updater cannot install from.
    const info = parseUpdateInfo(text, feed, new URL(`https://github.com/${manifest.repository}/releases/download/${tag}/`));
    if (info.version !== version) throw new Error(`${feed} version is ${info.version}, expected ${version}`);
    const entry = info.files.find((file) => file.url === payload.name);
    if (!entry) throw new Error(`${feed} does not reference ${payload.name}`);
    if (entry.sha512 !== payload.sha512 || entry.size !== payload.size) {
      throw new Error(`${feed} metadata disagrees with ${payload.name}`);
    }
    feeds.push(feed);
  }
  // Anything else that looks like an installer means a stale or foreign payload.
  const stray = readdirSync(directory).filter((name) => /\.(deb|dmg|zip|exe)$/u.test(name)
    && !manifest.assets.some((asset) => asset.name === name));
  if (stray.length) throw new Error(`Unexpected installers in the payload: ${stray.join(", ")}`);
  return { version, tag, installers, feeds };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = resolve(process.argv[2] || "release-assets");
  const result = finalizeReleaseAssets(directory);
  console.log(`Release payload usable: ${result.version} (${result.tag})`);
  console.log(`Installers: ${result.installers.join(", ")}`);
  console.log(`Feeds: ${result.feeds.join(", ")}`);
}
