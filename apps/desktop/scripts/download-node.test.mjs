import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { resolveExtractPlan, resolveTarCommand, tarExtractArgs } from './archive-paths.mjs';

for (const arch of ['x64', 'arm64']) {
  test(`Linux cached Node ${arch} must match requested x64`, { skip: process.platform !== 'linux' }, () => {
    const root = mkdtempSync(join(tmpdir(), 'eastyundesk-node-cache-'));
    try {
      const scripts = join(root, 'scripts');
      const bin = join(root, 'resources/node/bin');
      mkdirSync(scripts, { recursive: true });
      mkdirSync(bin, { recursive: true });
      for (const file of ['download-node.mjs', 'download-sources.mjs', 'archive-paths.mjs', 'windows-architecture.cjs']) {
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

test('Windows archives always resolve to the system bsdtar and use -C extraction', () => {
  assert.equal(
    resolveTarCommand({ platform: 'win32', env: { SystemRoot: 'C:\\Windows', PATH: 'C:\\Program Files\\Git\\usr\\bin' } }),
    join('C:\\Windows', 'System32', 'tar.exe'),
  );
  assert.equal(
    resolveTarCommand({ platform: 'win32', env: { windir: 'D:\\WinNT' } }),
    join('D:\\WinNT', 'System32', 'tar.exe'),
  );
  assert.equal(resolveTarCommand({ platform: 'linux', env: { PATH: '/usr/bin' } }), 'tar');
  assert.equal(resolveTarCommand({ platform: 'darwin', env: {} }), 'tar');
  assert.deepEqual(tarExtractArgs('C:\\tmp\\node.zip', 'C:\\tmp\\out'), ['-xf', 'C:\\tmp\\node.zip', '-C', 'C:\\tmp\\out']);
});

test('Linux ZIP archives use unzip while tar archives and non-Linux platforms keep tar', () => {
  assert.deepEqual(
    resolveExtractPlan('/tmp/node.zip', '/tmp/out', { platform: 'linux', env: { PATH: '/usr/bin' } }),
    { command: 'unzip', args: ['-q', '-o', '/tmp/node.zip', '-d', '/tmp/out'] },
  );
  assert.deepEqual(
    resolveExtractPlan('/tmp/node.tar.gz', '/tmp/out', { platform: 'linux', env: { PATH: '/usr/bin' } }),
    { command: 'tar', args: ['-xf', '/tmp/node.tar.gz', '-C', '/tmp/out'] },
  );
  assert.deepEqual(
    resolveExtractPlan('/tmp/node.zip', '/tmp/out', { platform: 'darwin', env: {} }),
    { command: 'tar', args: ['-xf', '/tmp/node.zip', '-C', '/tmp/out'] },
  );
  assert.deepEqual(
    resolveExtractPlan('C:\\tmp\\node.zip', 'C:\\tmp\\out', { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } }),
    { command: join('C:\\Windows', 'System32', 'tar.exe'), args: ['-xf', 'C:\\tmp\\node.zip', '-C', 'C:\\tmp\\out'] },
  );
});

test('download scripts never call a bare tar binary', () => {
  for (const file of ['download-node.mjs', 'download-playwright-browsers.mjs', 'archive-paths.mjs']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /runChecked\(\s*["']tar["']/, `${file} must go through archive-paths.mjs`);
    assert.doesNotMatch(source, /spawnSync\(\s*["']tar["']/, `${file} must go through archive-paths.mjs`);
  }
  const nodeSource = readFileSync(new URL('download-node.mjs', import.meta.url), 'utf8');
  assert.match(nodeSource, /extractArchive\(archivePath, tmpDir\)/);
  const playwrightSource = readFileSync(new URL('download-playwright-browsers.mjs', import.meta.url), 'utf8');
  assert.match(playwrightSource, /extractArchive\(archivePath, targetDir\)/);
});
