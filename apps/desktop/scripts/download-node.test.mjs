import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

for (const arch of ['x64', 'arm64']) {
  test(`Linux cached Node ${arch} must match requested x64`, { skip: process.platform !== 'linux' }, () => {
    const root = mkdtempSync(join(tmpdir(), 'eastyundesk-node-cache-'));
    try {
      const scripts = join(root, 'scripts');
      const bin = join(root, 'resources/node/bin');
      mkdirSync(scripts, { recursive: true });
      mkdirSync(bin, { recursive: true });
      for (const file of ['download-node.mjs', 'download-sources.mjs', 'windows-architecture.cjs', 'archive-paths.mjs']) {
        cpSync(new URL(file, import.meta.url), join(scripts, file));
      }
      writeFileSync(join(bin, 'node'), `#!/bin/sh\nif [ "$1" = --version ]; then echo v22.23.1; else echo ${arch}; fi\n`, { mode: 0o755 });
      const result = spawnSync(process.execPath, [join(scripts, 'download-node.mjs')], {
        encoding: 'utf8', timeout: 5000,
        env: { ...process.env, NODE_OPTIONS: '', EASTYUNDESK_DESKTOP_NODE_ARCH: 'x64',
          EASTYUNDESK_DESKTOP_NODE_VERSION: '22.23.1', EASTYUNDESK_DESKTOP_NODE_ARCHIVE: join(root, 'missing.tar.gz') },
      });
      assert.ifError(result.error);
      if (arch === 'x64') {
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /already present/);
      } else {
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /archive not found/);
      }
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}

test('archiveToolArgs strips the Windows volume prefix and never uses the short -C switch', async () => {
  // Windows bsdtar parses `-xf D:\a\repo\x.zip` as rsh syntax and fails with
  // "tar: Cannot connect to D: resolve failed"; the MSYS tar in Git-Bash
  // understands drive letters but rejects -C, and bsdtar rejects it as well.
  const original = process.platform;
  const stub = (platform) => {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
    return process.platform;
  };
  const { archiveToolArgs } = await import('./archive-paths.mjs');
  try {
    assert.equal(stub('win32'), 'win32');
    assert.deepEqual(
      archiveToolArgs('-xf', 'D:\\a\\PilotDeck\\resources\\.node-download\\node.zip', 'D:\\a\\PilotDeck\\resources\\.node-download'),
      ['-xf', 'D:/a/PilotDeck/resources/.node-download/node.zip', '--directory', 'D:\\a\\PilotDeck\\resources\\.node-download'],
    );
    assert.deepEqual(
      archiveToolArgs('-xf', 'D:/a/x/y.zip', 'D:/a/x'),
      ['-xf', 'D:/a/x/y.zip', '--directory', 'D:/a/x'],
    );
    stub('linux');
    assert.deepEqual(archiveToolArgs('-xf', '/tmp/y.tar.gz', '/tmp'), ['-xf', '/tmp/y.tar.gz', '--directory', '/tmp']);
  } finally {
    Object.defineProperty(process, 'platform', { value: original, configurable: true });
  }
  const nodeSource = readFileSync(new URL('download-node.mjs', import.meta.url), 'utf8');
  const playwrightSource = readFileSync(new URL('download-playwright-browsers.mjs', import.meta.url), 'utf8');
  for (const [name, source] of [['download-node.mjs', nodeSource], ['download-playwright-browsers.mjs', playwrightSource]]) {
    assert.ok(source.includes('archiveToolArgs("-xf"'), `${name} must extract through archiveToolArgs`);
    assert.ok(!source.includes('"-C",'), `${name} must not pass the short -C switch to tar`);
  }
});
