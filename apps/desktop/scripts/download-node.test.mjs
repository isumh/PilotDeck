import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { archiveToolCommand, archiveToolArgs } from './archive-paths.mjs';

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

test('archive-paths uses bsdtar on Windows and plain tar elsewhere', () => {
  // §9 supplement: Windows runners must use %SystemRoot%\System32\tar.exe (bsdtar)
  // because Git-Bash GNU tar cannot read zip archives and mishandles drive-letter paths.
  const cmd = archiveToolCommand({ SYSTEMROOT: 'D:\\Windows' });
  if (process.platform === 'win32') {
    assert.equal(cmd, 'D:\\Windows\\System32\\tar.exe');
  } else {
    assert.equal(cmd, 'tar');
  }
  const args = archiveToolArgs('-xf', '/tmp/archive.zip', '/tmp/dest');
  assert.deepEqual(args, ['-xf', '/tmp/archive.zip', '-C', '/tmp/dest']);
});

test('download-node.mjs source has no bare tar extraction calls', () => {
  // §9 supplement: extraction must go through archiveToolCommand/archiveToolArgs,
  // not spawnSync("tar", ...) or runChecked("tar", ...).
  const source = readFileSync(new URL('download-node.mjs', import.meta.url), 'utf8');
  assert.ok(!/runChecked\(\s*["']tar["']/.test(source), 'download-node.mjs must not call runChecked("tar", ...)');
  assert.ok(!/spawnSync\(\s*["']tar["']/.test(source), 'download-node.mjs must not call spawnSync("tar", ...)');
  assert.ok(source.includes('archiveToolCommand'), 'download-node.mjs must import and use archiveToolCommand');
});

test('download-playwright-browsers.mjs source has no bare tar extraction calls', () => {
  const source = readFileSync(new URL('download-playwright-browsers.mjs', import.meta.url), 'utf8');
  assert.ok(!/spawnSync\(\s*["']tar["']/.test(source), 'download-playwright-browsers.mjs must not call spawnSync("tar", ...)');
  assert.ok(source.includes('archiveToolCommand'), 'download-playwright-browsers.mjs must import and use archiveToolCommand');
});
