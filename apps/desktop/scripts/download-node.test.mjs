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

test('archiveToolArgs keeps colons out of tar arguments', async () => {
  // GNU tar (first on PATH in Git-Bash on windows runners) treats any
  // `host:path` argument as remote rsh syntax, so `-xf D:/a/r/x.zip` fails the
  // same way `-xf D:\a\r\x.zip` does with "Cannot connect to D: resolve failed".
  // The helper therefore runs tar from the archive's directory and passes only
  // the file name; the destination travels as a --directory option value.
  const { archiveToolArgs, archiveToolCwd } = await import('./archive-paths.mjs');
  const archivePath = 'D:\\a\\PilotDeck\\resources\\.node-download\\node.zip';
  const destination = 'D:\\a\\PilotDeck\\resources\\.node-download';
  assert.deepEqual(archiveToolArgs('-xf', archivePath, destination), ['-xf', 'node.zip', '--directory', destination.replace(/\\/g, '/')]);
  assert.equal(archiveToolCwd(archivePath), 'D:\\a\\PilotDeck\\resources\\.node-download');
  // Only the operation and the archive operand are scanned for `host:path`;
  // the destination is an option value and may keep its drive letter.
  const [, archiveOperand] = archiveToolArgs('-xf', archivePath, destination);
  assert.ok(!archiveOperand.includes(':'), `archive operand must not look remote: ${archiveOperand}`);

  const posix = archiveToolArgs('-xf', '/tmp/x/node.tar.gz', '/tmp/x');
  assert.deepEqual(posix, ['-xf', 'node.tar.gz', '--directory', '/tmp/x']);
  assert.equal(archiveToolCwd('/tmp/x/node.tar.gz'), '/tmp/x');

  const nodeSource = readFileSync(new URL('download-node.mjs', import.meta.url), 'utf8');
  const playwrightSource = readFileSync(new URL('download-playwright-browsers.mjs', import.meta.url), 'utf8');
  for (const [name, source] of [['download-node.mjs', nodeSource], ['download-playwright-browsers.mjs', playwrightSource]]) {
    assert.ok(source.includes('archiveToolArgs("-xf"'), `${name} must extract through archiveToolArgs`);
    assert.ok(source.includes('archiveToolCwd('), `${name} must run tar from the archive directory`);
    assert.ok(!source.includes('"-C",'), `${name} must not pass the short -C switch to tar`);
  }
});
