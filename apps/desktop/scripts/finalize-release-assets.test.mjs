import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finalizeReleaseAssets, REQUIRED_MANIFEST_ENV } from "./finalize-release-assets.mjs";

const MB = 1024 * 1024;
const VERSION = "2026.1201.1722";

const ENV = {
  EASTYUNDESK_RELEASE_VERSION: VERSION,
  EASTYUNDESK_RELEASE_TAG: "v2026.12.01-r1723",
  EASTYUNDESK_RELEASE_DATE: "2026-12-01",
  EASTYUNDESK_RELEASE_BUILD_TIME: "2026-12-01T09:22:45Z",
  EASTYUNDESK_COMMIT_SHA: "a".repeat(40),
  EASTYUNDESK_UPDATE_REPOSITORY: "isumh/PilotDeck",
};

function blockmap(size) {
  return gzipSync(JSON.stringify({ version: "2", files: [{ name: "file", offset: 0, sizes: [size], checksums: ["synthetic"] }] }));
}

/** Payload exactly as the three matrix jobs upload it. */
function fixture({ version = VERSION, feeds = true, ...overrides } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "eastyundesk-release-payload-"));
  const payload = {
    [`EastYunDesk-${version}-win-x64-setup.exe`]: Buffer.alloc(MB + 1, 1),
    [`EastYunDesk-${version}-linux-amd64.deb`]: Buffer.alloc(MB + 1, 2),
    [`EastYunDesk-${version}-mac-arm64.dmg`]: Buffer.alloc(MB + 1, 3),
    [`EastYunDesk-${version}-mac-arm64.zip`]: Buffer.alloc(MB + 1, 4),
  };
  for (const [name, body] of Object.entries({ ...payload, ...overrides })) {
    if (body !== null) writeFileSync(join(directory, name), body);
  }
  for (const [name, body] of Object.entries(payload)) {
    if (/\.(exe|zip)$/u.test(name) && overrides[name] !== null && !(`${name}.blockmap` in overrides)) {
      writeFileSync(join(directory, `${name}.blockmap`), blockmap(body.length));
    }
  }
  if (feeds) {
    writeFileSync(join(directory, "latest.yml"), `version: ${version}\n`);
    writeFileSync(join(directory, "latest-linux.yml"), `version: ${version}\npath: EastYunDesk-${version}-linux-amd64.deb\nfiles:\n  - url: EastYunDesk-${version}-linux-amd64.deb\n`);
    writeFileSync(join(directory, "latest-mac.yml"), `version: ${version}\n`);
  }
  return directory;
}

test("assembles a publishable payload from the raw matrix artifacts", (t) => {
  const directory = fixture();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const result = finalizeReleaseAssets(directory, ENV);
  assert.equal(result.version, VERSION);
  assert.equal(result.tag, "v2026.12.01-r1723");
  assert.deepEqual(result.feeds.sort(), ["latest-arm64-mac.yml", "latest-linux.yml", "latest-x64.yml"]);
  assert.ok(result.installers.some((name) => name.endsWith("-linux-x64.deb")));
  assert.ok(!result.installers.some((name) => name.endsWith("-linux-amd64.deb")));
  const linux = readFileSync(join(directory, "latest-linux.yml"), "utf8");
  assert.match(linux, /url: EastYunDesk-2026\.1201\.1722-linux-x64\.deb/);
  // The builder feeds are replaced by the manifest-derived ones.
  assert.ok(!readFileSync(join(directory, "release.json"), "utf8").includes("linux-amd64"));
});

test("refuses a payload that lost a platform", (t) => {
  const directory = fixture();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  rmSync(join(directory, `EastYunDesk-${VERSION}-mac-arm64.dmg`));
  assert.throws(() => finalizeReleaseAssets(directory, ENV), /macOS DMG/);
});

test("refuses a payload whose builder feeds are missing", (t) => {
  const directory = fixture({ feeds: false });
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  // No latest*.yml means electron-builder renamed the feed, which is exactly
  // what a prerelease version does; the guard must name the platform.
  assert.throws(() => finalizeReleaseAssets(directory, ENV), /Missing Linux update feed/);
});

test("refuses to assemble without the release identity environment", (t) => {
  const directory = fixture();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const { EASTYUNDESK_RELEASE_TAG: _omitted, ...partial } = ENV;
  assert.throws(() => finalizeReleaseAssets(directory, partial), /Missing required release environment variable/);
  for (const name of REQUIRED_MANIFEST_ENV) {
    const env = { ...ENV };
    delete env[name];
    assert.throws(() => finalizeReleaseAssets(directory, env), new RegExp(name), `missing ${name} must fail`);
  }
});

test("follows the architecture of the macOS payload", (t) => {
  // electron-builder cannot cross-build the bundled Python runtime, so the macOS
  // runner decides whether the payload is arm64 or x64 and the feed name follows.
  const directory = fixture({
    "EastYunDesk-2026.1201.1722-mac-arm64.dmg": null,
    "EastYunDesk-2026.1201.1722-mac-arm64.zip": null,
    "EastYunDesk-2026.1201.1722-mac-arm64.zip.blockmap": null,
    "EastYunDesk-2026.1201.1722-mac-x64.dmg": Buffer.alloc(MB + 1, 3),
    "EastYunDesk-2026.1201.1722-mac-x64.zip": Buffer.alloc(MB + 1, 4),
  });
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, "EastYunDesk-2026.1201.1722-mac-x64.zip.blockmap"), blockmap(MB + 1));
  const result = finalizeReleaseAssets(directory, ENV);
  assert.ok(result.feeds.includes("latest-x64-mac.yml"));
  assert.ok(!result.feeds.includes("latest-arm64-mac.yml"));
  assert.ok(result.installers.includes("EastYunDesk-2026.1201.1722-mac-x64.zip"));
});

test("refuses an identity whose tag is not the inverse of the version", (t) => {
  const directory = fixture();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  // Differential updates derive the tag from the version, so a mismatched pair
  // strands the blockmap route even though both files exist.
  assert.throws(
    () => finalizeReleaseAssets(directory, { ...ENV, EASTYUNDESK_RELEASE_TAG: "v2026.12.02-r1" }),
    /Unusable release identity/,
  );
});

test("refuses installers that do not carry the release version", (t) => {
  const directory = fixture();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  // A valid identity, but the artifacts belong to another build.
  assert.throws(
    () => finalizeReleaseAssets(directory, { ...ENV, EASTYUNDESK_RELEASE_VERSION: "2026.1201.1723", EASTYUNDESK_RELEASE_TAG: "v2026.12.01-r1724" }),
    /does not carry the release version/,
  );
});
