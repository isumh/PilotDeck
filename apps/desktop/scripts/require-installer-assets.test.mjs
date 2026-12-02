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
    "EastYunDesk-2026.1201.1722-linux-x64.deb": Buffer.alloc(MB + 1),
    "EastYunDesk-2026.1201.1722-mac-arm64.dmg": Buffer.alloc(MB + 1),
    "EastYunDesk-2026.1201.1722-win-x64-setup.exe": Buffer.alloc(MB + 1),
    "latest.yml": Buffer.from("version: 2026.1201.1722\n"),
    "latest-mac.yml": Buffer.from("version: 2026.1201.1722\n"),
    "latest-linux.yml": Buffer.from("version: 2026.1201.1722\n"),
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
  assert.equal(result.macArch, "arm64");
});

test("accepts either architecture as the complete macOS payload", () => {
  // electron-builder cannot cross-build the bundled Python runtime, so the
  // architecture follows whichever runner could build natively.
  const result = requireInstallerAssets(fixture({
    "EastYunDesk-2026.1201.1722-mac-arm64.dmg": null,
    "EastYunDesk-2026.1201.1722-mac-x64.dmg": Buffer.alloc(MB + 1),
    "latest-mac.yml": null,
    "latest-x64-mac.yml": Buffer.from("version: 2026.1201.1722\n"),
  }));
  assert.match(result.dmg, /-mac-x64\.dmg$/);
  assert.equal(result.macArch, "x64");
});

test("rejects two macOS payloads at once", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "EastYunDesk-2026.1201.1722-mac-x64.dmg": Buffer.alloc(MB + 1) })),
    /Expected exactly one macOS DMG, found 2/,
  );
});

test("rejects a run that lost one platform", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "EastYunDesk-2026.1201.1722-mac-arm64.dmg": null })),
    /macOS DMG/,
  );
});

test("rejects a truncated installer", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "EastYunDesk-2026.1201.1722-win-x64-setup.exe": Buffer.alloc(1024) })),
    /truncated/,
  );
});

test("rejects a missing update feed", () => {
  assert.throws(
    () => requireInstallerAssets(fixture({ "latest-linux.yml": null })),
    /Missing Linux update feed/,
  );
});
