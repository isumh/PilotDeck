#!/usr/bin/env node
// Resolve the date+time identity shared by every matrix job of one
// build-installer run. The desktop version stays semver-parseable
// (`YYYY.MMDD.N-YYYYMMDD-HHmm`) so electron-updater keeps ordering releases
// and continues to resolve the `latest*.yml` feed entries by name.
import { appendFileSync } from "node:fs";
import { buildDateVersion } from "./release-version.mjs";

export const DEFAULT_TIME_ZONE = "Asia/Shanghai";

/**
 * `2026-12-01T05:39:39Z` in Asia/Shanghai -> `{ date: '2026-12-01', clock: '1340' }`.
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
 * `2026-12-01` + `1340` + revision 0 -> version `2026.1201.0-20261201-1340`,
 * tag `v2026.1201.0-20261201-1340`.
 */
export function buildDatedRelease(date, clock, revision = 0, suffix = "") {
  if (!/^\d{4}$/.test(String(clock))) throw new Error(`Invalid release clock: ${clock}`);
  const base = buildDateVersion(date, revision);
  const stamp = `${String(clock).padStart(4, "0")}`;
  const extra = normalizeSuffix(suffix);
  const version = `${base}-${date.replaceAll("-", "")}-${stamp}${extra}`;
  return { version, tag: `v${version}`, date, clock: stamp, revision, suffix: extra };
}

export function normalizeSuffix(value) {
  const trimmed = value === undefined || value === null ? "" : String(value).trim();
  if (trimmed === "") return "";
  if (!/^[A-Za-z0-9]+$/u.test(trimmed)) throw new Error(`Invalid release tag suffix: ${value}`);
  return `-${trimmed}`;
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
  const identity = buildDatedRelease(
    moment.date,
    moment.clock,
    process.env.EASTYUNDESK_RELEASE_REVISION || 0,
    process.env.EASTYUNDESK_RELEASE_TAG_SUFFIX,
  );
  writeOutputs({
    version: identity.version,
    release_tag: identity.tag,
    release_date: identity.date,
    release_clock: identity.clock,
    build_time: new Date().toISOString(),
  });
}
