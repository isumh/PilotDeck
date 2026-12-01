#!/usr/bin/env node
// Refuse to package a release identity that breaks any published contract.
// Runs in the `metadata` job, before three runners spend an hour building
// installers, so a bad version scheme fails in seconds instead of producing a
// half-published release (this is exactly what happened with the prerelease
// version `2026.1201.0-20261201-1722`: Linux packaging died on the missing
// `latest-linux.yml` and the Windows artifact silently lost its `latest.yml`).
//
// Contracts checked here, all of them live code in this repository:
//   1. `ui/server/services/releaseService.js` — RELEASE_TAG, releaseVersion(),
//      compareVersions() (plain `\d+\.\d+\.\d+`).
//   2. `apps/desktop/src/JsonReleaseProvider.ts` — `releaseTagForVersion()` must
//      invert the version back to the same tag, otherwise differential updates
//      and the blockmap route break.
//   3. electron-builder `AppInfo.channel` — a semver prerelease component would
//      be used as the feed channel, renaming `latest*.yml`. The version must
//      have no prerelease part.
//   4. `apps/desktop/scripts/verify-release-assets.mjs` — version is plain
//      numeric semver.
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { compareVersions, releaseVersion, RELEASE_TAG } from "../../../ui/server/services/releaseService.js";

/** `AppInfo.channel`: electron-builder uses the first prerelease identifier. */
export function updateChannelFor(version) {
  const match = /^\d+\.\d+\.\d+(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u.exec(String(version ?? ""));
  if (!match) return null;
  const prerelease = match[1];
  if (!prerelease) return null;
  return prerelease.split(".")[0] || null;
}

/** Feed naming electron-builder would emit when a channel is derived. */
export function feedsForChannel(channel) {
  const prefix = channel ? `${channel}-` : "latest";
  return {
    windows: `${prefix}.yml`,
    macos: `${prefix}-mac.yml`,
    linux: `${prefix}-linux.yml`,
  };
}

/** The inverse the desktop differential-update provider applies. */
export function releaseTagForVersion(version) {
  const match = /^(\d{4})\.(\d{3,4})\.(0|[1-9]\d*)$/u.exec(String(version ?? ""));
  if (!match) throw new Error(`Unsupported differential base version: ${version}`);
  const year = Number(match[1]);
  const date = Number(match[2]);
  const revision = Number(match[3]);
  const month = Math.floor(date / 100);
  const day = date % 100;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > days) throw new Error(`Invalid differential base date: ${version}`);
  const pad = (value) => String(value).padStart(2, "0");
  return `v${year}.${pad(month)}.${pad(day)}${revision ? `-r${revision + 1}` : ""}`;
}

/**
 * @param {string} version e.g. `2026.1201.1722`
 * @param {string} tag     e.g. `v2026.12.01-r1723`
 * @returns {{version: string, tag: string, channel: null}}
 */
export function validateReleaseIdentity(version, tag) {
  const problems = [];
  const fail = (message) => problems.push(message);

  if (!/^\d+\.\d+\.\d+$/u.test(String(version ?? ""))) {
    fail(`version ${version} is not plain numeric semver (releaseService.compareVersions requires ^\\d+\\.\\d+\\.\\d+$)`);
  }
  if (!RELEASE_TAG.test(String(tag ?? ""))) {
    fail(`tag ${tag} does not match releaseService.RELEASE_TAG ${RELEASE_TAG}`);
  }
  const channel = updateChannelFor(version);
  if (channel !== null) {
    const feeds = feedsForChannel(channel);
    fail(`version ${version} has prerelease channel "${channel}" — electron-builder would emit `
      + `${feeds.windows}/${feeds.macos}/${feeds.linux} instead of latest*.yml`);
  }
  let expectedTag = "";
  try {
    expectedTag = releaseTagForVersion(version);
  } catch (error) {
    fail(error.message);
  }
  if (expectedTag && expectedTag !== tag) {
    fail(`tag ${tag} is not the inverse of version ${version} (JsonReleaseProvider expects ${expectedTag})`);
  }
  if (!problems.length) {
    let serviceVersion = "";
    try {
      serviceVersion = releaseVersion(tag);
    } catch (error) {
      fail(`releaseService.releaseVersion rejected ${tag}: ${error.message}`);
    }
    if (serviceVersion && serviceVersion !== version) {
      fail(`releaseService.releaseVersion(${tag}) is ${serviceVersion}, manifest version is ${version}`);
    }
    if (!problems.length) {
      try {
        compareVersions(version, version);
      } catch (error) {
        fail(error.message);
      }
    }
  }
  if (problems.length) {
    throw new Error(`Unusable release identity:\n  - ${problems.join("\n  - ")}`);
  }
  return { version, tag, channel: null };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [version, tag] = process.argv.slice(2);
  if (!version || !tag) {
    throw new Error("Usage: validate-release-identity.mjs <version> <release-tag>");
  }
  const validated = validateReleaseIdentity(version, tag);
  console.log(`Release identity OK: version=${validated.version} tag=${validated.tag} channel=latest*`);
}
