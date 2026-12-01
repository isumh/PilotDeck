import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDatedRelease,
  formatReleaseMoment,
  normalizeSuffix,
} from "./resolve-release-identity.mjs";

test("formats the run moment in the release time zone", () => {
  assert.deepEqual(formatReleaseMoment(new Date("2026-12-01T05:39:39Z")), {
    date: "2026-12-01",
    clock: "1339",
  });
  assert.deepEqual(formatReleaseMoment(new Date("2026-09-01T18:00:00Z")), {
    date: "2026-09-02",
    clock: "0200",
  });
});

test("builds a semver-parseable date+time version and tag", () => {
  const identity = buildDatedRelease("2026-12-01", "1340");
  assert.equal(identity.version, "2026.1201.0-20261201-1340");
  assert.equal(identity.tag, "v2026.1201.0-20261201-1340");
  assert.match(identity.version, /^\d+\.\d+\.\d+-[0-9A-Za-z.-]+$/);
});

test("keeps the same-day revision inside the build part", () => {
  assert.equal(buildDatedRelease("2026-12-01", "0930", 2).version, "2026.1201.2-20261201-0930");
});

test("accepts an optional tag suffix", () => {
  assert.equal(normalizeSuffix(""), "");
  assert.equal(normalizeSuffix(" rc1 "), "-rc1");
  assert.throws(() => normalizeSuffix("bad suffix!"));
  assert.equal(buildDatedRelease("2026-12-01", "1340", 0, "rc1").tag, "v2026.1201.0-20261201-1340-rc1");
});

test("rejects impossible dates and clocks", () => {
  assert.throws(() => buildDatedRelease("2026-02-30", "1340"));
  assert.throws(() => buildDatedRelease("2026-12-01", "134"));
  assert.throws(() => buildDatedRelease("2026-12-01", "13400"));
});
