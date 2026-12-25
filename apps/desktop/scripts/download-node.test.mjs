import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { windowsTarPath, archiveToolCommand, archiveToolArgs } from './archive-paths.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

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

test('archive-paths resolves System32\\tar.exe on win32 and uses -C form', () => {
  // §9: Windows extraction must use the system bsdtar, never a bare "tar".
  assert.equal(windowsTarPath({ SystemRoot: 'C:\\Windows' }), 'C:\\Windows\\System32\\tar.exe');
  assert.deepEqual(archiveToolArgs('-xf', 'D:\\a\\x.zip', 'D:\\out'), ['-xf', 'D:\\a\\x.zip', '-C', 'D:\\out']);
});

test('download-node.mjs and download-playwright-browsers.mjs never call a bare tar binary', () => {
  // §9: every archive extraction must go through archive-paths.mjs so Windows
  // picks up System32\tar.exe instead of Git-Bash GNU tar.
  for (const file of ['download-node.mjs', 'download-playwright-browsers.mjs']) {
    const source = readFileSync(join(__dirname, file), 'utf8');
    assert.ok(!/runChecked\(\s*["']tar["']/.test(source), `${file} must not call runChecked("tar")`);
    assert.ok(!/spawnSync\(\s*["']tar["']/.test(source), `${file} must not call spawnSync("tar")`);
    assert.ok(source.includes('archiveToolCommand'), `${file} must use archiveToolCommand from archive-paths.mjs`);
  }
});
