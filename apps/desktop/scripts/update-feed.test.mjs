import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { parseUpdateFeed } from "./update-feed.mjs";

// The real parser, so this file fails if the local reader drifts from the
// library the installed desktop app updates with.
const { parseUpdateInfo } = createRequire(import.meta.url)("electron-updater/out/providers/Provider");

const FEEDS = {
  "latest-x64.yml": `version: 2026.1201.1722
files:
  - url: EastYunDesk-2026.1201.1722-win-x64-setup.exe
    sha512: c2hhNTEyLXdpbg==
    size: 123456789
path: EastYunDesk-2026.1201.1722-win-x64-setup.exe
sha512: c2hhNTEyLXdpbg==
releaseDate: '2026-12-01T09:22:45.000Z'
`,
  "latest-arm64-mac.yml": `version: 2026.1201.1722
files:
  - url: EastYunDesk-2026.1201.1722-mac-arm64.zip
    sha512: c2hhNTEyLW1hYw==
    size: 987654321
    blockMapSize: 4321
path: EastYunDesk-2026.1201.1722-mac-arm64.zip
sha512: c2hhNTEyLW1hYw==
releaseDate: '2026-12-01T09:22:45.000Z'
`,
  "latest-linux.yml": `version: 2026.1201.1722
files:
  - url: EastYunDesk-2026.1201.1722-linux-x64.deb
    sha512: c2hhNTEyLWxpbnV4
    size: 456789012
path: EastYunDesk-2026.1201.1722-linux-x64.deb
sha512: c2hhNTEyLWxpbnV4
releaseDate: '2026-12-01T09:22:45.000Z'
`,
};

const base = new URL("https://github.com/isumh/PilotDeck/releases/download/v2026.12.01-r1723/");

test("agrees with electron-updater on the feeds this workflow writes", () => {
  for (const [name, text] of Object.entries(FEEDS)) {
    const local = parseUpdateFeed(text, name);
    const reference = parseUpdateInfo(text, name, base);
    assert.equal(local.version, reference.version, name);
    assert.equal(local.files.length, reference.files.length, name);
    for (const [index, file] of local.files.entries()) {
      assert.equal(file.url, reference.files[index].url, name);
      assert.equal(file.sha512, reference.files[index].sha512, name);
      assert.equal(file.size, reference.files[index].size, name);
    }
    // electron-updater resolves the download URL through the tag; a feed whose
    // `url` is already the published filename must resolve to that filename.
    assert.equal(reference.path, local.path, name);
  }
});

test("rejects feeds a desktop install could not follow", () => {
  // The regression this workflow exists for: a channel-suffixed name.
  assert.throws(() => parseUpdateFeed("version: 2026.1201.1722\n", "latest-linux.yml"), /missing `files`/);
  assert.throws(
    () => parseUpdateFeed("version: 2026.1201.1722\nfiles:\n  - url: a.deb\n", "latest-linux.yml"),
    /no sha512 for a\.deb/,
  );
  assert.throws(
    () => parseUpdateFeed("version: 2026.1201.1722\nfiles:\n  - url: a.deb\n    sha512: x\n", "latest-linux.yml"),
    /no size for a\.deb/,
  );
  // A blockmap-only variant must be a separate files entry, not a tab-indented one.
  assert.throws(() => parseUpdateFeed("version: 1\nfiles:\n\t- url: a\n", "latest.yml"), /tab indentation/);
});

test("accepts the shapes electron-builder emits for nsis, dmg and deb", () => {
  // Quoted scalars, single files entries and a trailing newline are all normal.
  const local = parseUpdateFeed(
    "version: 2026.1201.1722\nfiles:\n  - url: 'EastYunDesk-2026.1201.1722-win-x64-setup.exe'\n"
      + '    sha512: "c2hhNTEy"\n    size: 1\n    blockMapSize: 2\npath: "EastYunDesk-2026.1201.1722-win-x64-setup.exe"\n',
    "latest-x64.yml",
  );
  assert.equal(local.version, "2026.1201.1722");
  assert.equal(local.files[0].url, "EastYunDesk-2026.1201.1722-win-x64-setup.exe");
  assert.equal(local.files[0].size, 1);
});
