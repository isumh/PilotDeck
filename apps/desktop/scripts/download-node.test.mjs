import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test('archive tool resolves to Windows bsdtar on win32 and uses -C for extraction', { skip: process.platform !== 'win32' }, () => {
  const fakeRoot = join(tmpdir(), 'eastyundesk-archive-fake-root');
  mkdirSync(join(fakeRoot, 'System32'), { recursive: true });
  writeFileSync(join(fakeRoot, 'System32', 'tar.exe'), '', { mode: 0o755 });
  try {
    const command = archiveToolCommand({ SystemRoot: fakeRoot });
    assert.equal(command, join(fakeRoot, 'System32', 'tar.exe'),
      'win32 resolves to %SystemRoot%\\System32\\tar.exe when present');
    const args = archiveToolArgs('-xf', 'D:\\a\\archive.zip', 'D:\\a\\out');
    assert.deepEqual(args, ['-xf', 'D:\\a\\archive.zip', '-C', 'D:\\a\\out'],
      'extraction uses -C destination, not rsh drive-letter syntax');
  } finally { rmSync(fakeRoot, { recursive: true, force: true }); }
});

test('archive tool falls back to plain tar when Windows bsdtar is absent', () => {
  const command = archiveToolCommand({ SystemRoot: join(tmpdir(), 'eastyundesk-archive-missing-root') });
  assert.equal(command, 'tar', 'falls back to bare tar without System32\\tar.exe');
  assert.deepEqual(archiveToolArgs('-xf', 'archive.tar.gz', '/tmp/out'), ['-xf', 'archive.tar.gz', '-C', '/tmp/out']);
});

test('download-node.mjs source uses archiveToolCommand, not a bare tar call', () => {
  const source = readFileSync(new URL('download-node.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /spawnSync\("tar"|runChecked\("tar"/, 'no bare tar spawn in download-node.mjs');
  assert.match(source, /archiveToolCommand\(/, 'download-node.mjs routes extraction through archiveToolCommand');
});
