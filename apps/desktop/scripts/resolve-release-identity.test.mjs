import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDatedRelease, pickUnusedIdentity } from "./resolve-release-identity.mjs";
import { validateReleaseIdentity, updateChannelFor, feedsForChannel } from "./validate-release-identity.mjs";

const scriptsRoot = fileURLToPath(new URL(".", import.meta.url));

test("builds a plain semver version carrying the build clock", () => {
  assert.deepEqual(buildDatedRelease("2026-12-01", "1722"), {
    version: "2026.1201.1722", tag: "v2026.12.01-r1723",
    date: "2026-12-01", clock: "1722", revision: 1722,
  });
});

test("drops the leading zero of the clock so semver stays valid", () => {
  // `09:30` must not become `0930`: semver forbids leading zeroes and the
  // release-tag inverse requires a plain numeric component.
  const identity = buildDatedRelease("2026-12-01", "0930");
  assert.equal(identity.version, "2026.1201.930");
  assert.match(identity.version, /^\d+\.\d+\.\d+$/);
  assert.equal(identity.tag, "v2026.12.01-r931");
  assert.equal(validateReleaseIdentity(identity.version, identity.tag).channel, null);
});

test("keeps minute-level ordering inside one day", () => {
  const early = buildDatedRelease("2026-12-01", "0930").version;
  const late = buildDatedRelease("2026-12-01", "1722").version;
  assert.ok(Number(late.split(".")[2]) > Number(early.split(".")[2]));
  assert.match(late, /^\d+\.\d+\.\d+$/);
});

test("rejects releases whose tag would not match the published regexes", () => {
  // The regression that broke the Linux installer: a semver prerelease part is
  // used by electron-builder as the update channel, renaming latest*.yml.
  assert.throws(() => validateReleaseIdentity("2026.1201.0-20261201-1722", "v2026.1201.0-20261201-1722"), /not plain numeric semver/);
  assert.throws(() => validateReleaseIdentity("2026.1201.1722", "v2026.1201.1722"), /does not match releaseService\.RELEASE_TAG/);
  assert.throws(() => validateReleaseIdentity("2026.1201.1722", "v2026.12.01"), /not the inverse of version/);
  assert.throws(() => buildDatedRelease("2026-12-01", "2400"), /Invalid release clock/);
  assert.throws(() => buildDatedRelease("2026-02-30", "1200"), /Invalid release date/);
});

test("maps the version to the update channel electron-builder would derive", () => {
  assert.equal(updateChannelFor("2026.1201.1722"), null);
  assert.equal(updateChannelFor("2026.1201.0-20261201-1722"), "20261201-1722");
  // A derived channel is exactly what renames latest*.yml -> <channel>-linux.yml.
  assert.equal(feedsForChannel("20261201-1722").linux, "20261201-1722--linux.yml");
  assert.equal(feedsForChannel(null).linux, "latest-linux.yml");
});

test("steps past tags another run already published in the same minute", () => {
  const first = pickUnusedIdentity("2026-12-01", "1722", []);
  assert.equal(first.tag, "v2026.12.01-r1723");
  const second = pickUnusedIdentity("2026-12-01", "1722", [first.tag]);
  assert.notEqual(second.tag, first.tag);
  assert.ok(Number(second.version.split(".")[2]) > Number(first.version.split(".")[2]));
});

test("writes the identity to GITHUB_OUTPUT and GITHUB_ENV", (t) => {
  const root = mkdtempSync(join(tmpdir(), "eastyundesk-identity-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, "github-output");
  const env = join(root, "github-env");
  mkdirSync(root, { recursive: true });
  const result = spawnSync(process.execPath, [join(scriptsRoot, "resolve-release-identity.mjs")], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_ENV: env, EASTYUNDESK_RELEASE_TIME_ZONE: "Asia/Shanghai" },
  });
  assert.equal(result.status, 0, result.stderr);
  const values = Object.fromEntries(readFileSync(output, "utf8").trim().split("\n").map((line) => line.split("=")));
  assert.match(values.version, /^\d+\.\d+\.\d+$/);
  assert.match(values.release_tag, /^v\d{4}\.\d{2}\.\d{2}(?:-r[1-9]\d*)?$/);
  assert.equal(validateReleaseIdentity(values.version, values.release_tag).channel, null);
  assert.deepEqual(readdirSync(root).sort(), ["github-env", "github-output"]);
});
