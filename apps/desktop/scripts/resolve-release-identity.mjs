#!/usr/bin/env node
// Resolve the date+time identity shared by every matrix job of one
// build-installer run.
//
// Version scheme: `YYYY.MMDD.HHmm` — the patch component is the build wall clock
// in Asia/Shanghai (`17:22` -> `2026.1201.1722`), so every installer filename and
// the release tag carry the date *and* time while the version stays plain semver
// (`^\d+\.\d+\.\d+$`).
//
// Why not a semver prerelease (`2026.1201.0-20261201-1722`)? electron-builder
// derives the update feed channel from the first prerelease identifier of the
// version, so it writes `<channel>-linux.yml` / `<channel>.yml` instead of
// `latest-linux.yml` / `latest.yml`. Linux packaging then fails while
// normalizing the DEB, the Windows feed silently disappears from the artifact,
// and semver orders every prerelease *below* the plain release, so the updater
// would never see a same-day build as newer.
//
// The tag is derived from the version with the same inverse the desktop
// differential-update provider uses (`releaseTagForVersion`):
// `2026.1201.1722` -> `v2026.12.01-r1723`. That keeps
// `ui/server/services/releaseService.js` (`^v\d{4}\.\d{2}\.\d{2}(?:-r[1-9]\d*)?$`),
// `apps/desktop/src/JsonReleaseProvider.ts` and `verify-release-assets.mjs`
// satisfied at the same time.
import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildDateVersion, buildReleaseTag, parseRevision } from "./release-version.mjs";

export const DEFAULT_TIME_ZONE = "Asia/Shanghai";

/**
 * `2026-12-01T05:39:39Z` in Asia/Shanghai -> `{ date: '2026-12-01', clock: '1339' }`.
 */
export function formatReleaseMoment(date, timeZone = DEFAULT_TIME_ZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  // `hour12: false` can yield `24` for midnight in some ICU versions.
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, clock: `${hour}${parts.minute}` };
}

/**
 * Build the release identity for one run.
 *
 * `2026-12-01` + `1722` + offset 0 -> version `2026.1201.1722`,
 * tag `v2026.12.01-r1723`. The patch component is the numeric `HHmm` clock
 * (09:30 -> `930`), never a zero-padded component: semver rejects leading
 * zeroes and `releaseTagForVersion` needs a plain numeric part.
 *
 * `offset` only exists to step past a tag that the same minute already
 * published (`offset` 1 -> `2026.1201.1723` / `v2026.12.01-r1724`).
 */
export function buildDatedRelease(date, clock, offset = 0) {
  const normalized = String(clock ?? "");
  if (!/^\d{4}$/.test(normalized)) throw new Error(`Invalid release clock: ${clock}`);
  const hour = Number(normalized.slice(0, 2));
  const minute = Number(normalized.slice(2));
  if (hour > 23 || minute > 59) throw new Error(`Invalid release clock: ${clock}`);
  // The patch component is plain numeric, so `HHmm` loses its leading zero
  // before 10:00 (09:30 -> 930). Semver forbids leading zeroes, and both the
  // tag inverse and the updater require a plain numeric component.
  const revision = parseRevision(String(Number(normalized) + parseRevision(offset)));
  if (revision < 1) throw new Error(`Invalid release clock: ${clock}`);
  const version = buildDateVersion(date, revision);
  const tag = buildReleaseTag(date, revision);
  return { version, tag, date, clock: normalized, revision };
}

/** Step past tags another run of the same minute already published. */
export function pickUnusedIdentity(date, clock, takenTags = [], limit = 120) {
  const taken = new Set(takenTags);
  for (let offset = 0; offset <= limit; offset += 1) {
    const identity = buildDatedRelease(date, clock, offset);
    if (!taken.has(identity.tag)) return identity;
  }
  throw new Error(`Cannot allocate a release tag for ${date} ${clock}: ${limit} minutes are taken`);
}

function publishedTags() {
  try {
    return execFileSync("git", ["tag", "--list", "v*"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split("\n")
      .map((tag) => tag.trim())
      .filter(Boolean);
  } catch {
    // A shallow or tagless checkout simply cannot collide with a local tag;
    // `gh release create` still refuses to overwrite an existing release.
    return [];
  }
}

function writeOutputs(values) {
  const lines = Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines}\n`);
  if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `${lines}\n`);
  process.stdout.write(`${lines}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const timeZone = process.env.EASTYUNDESK_RELEASE_TIME_ZONE || DEFAULT_TIME_ZONE;
  const moment = formatReleaseMoment(new Date(), timeZone);
  const identity = pickUnusedIdentity(moment.date, moment.clock, publishedTags());
  writeOutputs({
    version: identity.version,
    release_tag: identity.tag,
    release_date: identity.date,
    release_clock: identity.clock,
    build_time: new Date().toISOString(),
  });
}
