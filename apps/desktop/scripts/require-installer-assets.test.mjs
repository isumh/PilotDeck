import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { requireInstallerAssets } from "./require-installer-assets.mjs";

const MB = 1024 * 1024;

function fixture(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "installer-assets-"));
  const files = {
    "EastYunDesk-2026.1201.0-20261201-1340-linux-x64.deb": Buffer.alloc(MB + 1),
    "EastYunDesk-2026.1201.0-20261201-1340-mac-arm64.dmg": Buffer.alloc(MB + 1),
    "EastYunDesk-2026.1201.0-20261201-1340-win-x64-setup.exe": Buffer.alloc(MB + 1),
    "latest.yml": Buffer.from("version: 2026.1201.0-20261201-1340\n"),
    "latest-mac.yml": Buffer.from("version: 2026.1201.0-20261201-1340\n"),
    "latest-linux.yml": Buffer.from("version: 2026.1201.0-20261201-1340\n"),
    ...overrides,
  };
  for (const [name, body] of Object.entries(files)) {
    if (body !== null) writeFileSync(join(dir, name), body);
  }
  return dir;
}

test("accepts a complete cross-platform set", () => {
  const result = requireInstallerAssets(fixture());
  assert.match(result.deb, /-linux-x64\.deb$/);
  assert.match(result.dmg, /-mac-arm64\.dmg$/);
  assert.match(result.exe, /-win-x64-setup\.exe$/);
});

test("rejects a run that lost one platform", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "EastYunDesk-2026.1201.0-20261201-1340-mac-arm64.dmg": null })),
    /macOS arm64 DMG/,
  );
});

test("rejects a truncated installer", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "EastYunDesk-2026.1201.0-20261201-1340-win-x64-setup.exe": Buffer.alloc(1024) })),
    /truncated/,
  );
});

test("rejects a missing update feed", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "latest-linux.yml": null })),
    /Missing Linux update feed/,
  );
});
