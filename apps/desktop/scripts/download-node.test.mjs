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

test('archive extraction uses bsdtar on Windows and never inherits PATH tar', async () => {
  // Git-Bash puts GNU tar first on PATH on the windows runners. That binary
  // cannot read zip archives at all ("This does not look like a tar archive")
  // and additionally parses `-xf D:\a\r\x.zip` as rsh syntax ("Cannot connect
  // to D: resolve failed"). System32\tar.exe is bsdtar and handles both, so the
  // helper must resolve the command instead of inheriting PATH.
  const { archiveToolCommand, archiveToolArgs, windowsTarPath } = await import('./archive-paths.mjs');
  const original = process.platform;
  try {
    assert.equal(windowsTarPath({ SystemRoot: 'D:\\Windows' }), 'D:\\Windows\\System32\\tar.exe');
    assert.equal(windowsTarPath({ SYSTEMROOT: 'C:\\WinNT' }), 'C:\\WinNT\\System32\\tar.exe');
    assert.equal(windowsTarPath({}), 'C:\\Windows\\System32\\tar.exe');
    assert.equal(archiveToolCommand({}), 'tar');
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    // A hosted runner always has System32\tar.exe, so the resolved command is
    // the bsdtar path rather than the PATH lookup.
    const hosted = archiveToolCommand({ SystemRoot: 'C:\\Windows' }, () => true);
    assert.equal(hosted, 'C:\\Windows\\System32\\tar.exe');
    assert.equal(archiveToolCommand({ SystemRoot: 'C:\\Windows' }, () => false), 'tar');
  } finally {
    Object.defineProperty(process, 'platform', { value: original, configurable: true });
  }
  assert.deepEqual(archiveToolArgs('-xf', '/tmp/x/node.tar.gz', '/tmp/x'), ['-xf', '/tmp/x/node.tar.gz', '-C', '/tmp/x']);

  const sources = [
    ['download-node.mjs', readFileSync(new URL('download-node.mjs', import.meta.url), 'utf8')],
    ['download-playwright-browsers.mjs', readFileSync(new URL('download-playwright-browsers.mjs', import.meta.url), 'utf8')],
  ];
  for (const [name, source] of sources) {
    assert.match(source, /archiveToolCommand\(\)/, `${name} must resolve the tar binary itself`);
    assert.ok(source.includes('archiveToolArgs("-xf"'), `${name} must extract through archiveToolArgs`);
    assert.ok(!source.includes('spawnSync("tar"') && !source.includes('runChecked("tar"'), `${name} must not call bare tar`);
  }
});
