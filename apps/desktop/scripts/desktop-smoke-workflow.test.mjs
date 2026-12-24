import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { classifyCiChanges } from './classify-ci-changes.mjs';

const { parse } = createRequire(new URL('../../../package.json', import.meta.url))('yaml');
const workflow = name => parse(readFileSync(new URL(`../../../.github/workflows/${name}.yml`, import.meta.url), 'utf8'));
const { jobs } = workflow('desktop-smoke');
const web = workflow('web-regression').jobs.web;
const computerUse = 'node --test apps/desktop/scripts/computer-use.test.mjs';

function context(files) {
  const outputs = files ? Object.fromEntries(Object.entries(classifyCiChanges(files)).map(([k, v]) => [k, String(v)])) : {};
  return { github: { event_name: files ? 'pull_request' : 'workflow_dispatch' }, needs: { changes: { outputs } } };
}

function enabled(condition, values) {
  return !condition || runInNewContext(condition.replace(/^\$\{\{|\}\}$/g, ''), values);
}

const regression = jobs['checkpoint-regression'];
const { os } = regression.strategy.matrix;

function runsFor(platform, values = context([])) {
  const runner = { os: { 'windows-latest': 'Windows', 'macos-latest': 'macOS', 'ubuntu-latest': 'Linux' }[platform] };
  return regression.steps
    .filter(step => step.run && enabled(step.if, { ...values, runner, matrix: { os: platform } }))
    .map(step => step.run);
}

const focused = commands => commands.filter(run => run.includes('exec vitest run'))
  .flatMap(run => run.split(/\s+/).filter(file => /^(server|src)\//.test(file))).sort();

test('the full Web suite runs once on Windows without sharding, leaving only the dedicated updater suites to Checks', () => {
  assert.equal(regression.strategy['fail-fast'], false);
  assert.equal(regression.strategy.matrix.shard, undefined);
  assert.equal(regression.strategy.matrix.include, undefined);
  const updater = jobs['static-checks'].steps.find(step => step.run?.includes('exec vitest run')).run;
  const excluded = updater.split(/\s+/).filter(file => file.startsWith('server/'));
  assert.ok(excluded.length);
  assert.equal(new Set(excluded).size, excluded.length);
  const webCommand = web.steps.find(step => step.run?.includes('exec vitest run')).run;
  assert.deepEqual(webCommand.split(/\s+--exclude\s+/).slice(1).map(file => file.trim().replaceAll("'", '')).sort(), [...excluded].sort());
  // The Windows-only Web regression step excludes the same updater suites.
  const windowsStep = regression.steps.find(step => step.if === 'runner.os == \'Windows\'');
  assert.ok(windowsStep);
  assert.deepEqual(windowsStep.run.split(/\s+--exclude\s+/).slice(1).map(file => file.trim().replaceAll("'", '')).sort(), [...excluded].sort());
});

test('all native gates run once per OS without sharding', () => {
  assert.deepEqual(os, ['macos-latest', 'windows-latest', 'ubuntu-latest']);
  for (const platform of os) {
    const commands = runsFor(platform);
    for (const gate of ['pnpm run test:mcp', 'pnpm run test:checkpoints', computerUse]) {
      assert.equal(commands.filter(run => run === gate).length, 1, platform + ' ' + gate);
    }
    if (platform !== 'windows-latest') {
      const files = focused(commands);
      assert.ok(files.some(file => file.startsWith('src/')), platform);
      assert.ok(files.some(file => file.startsWith('server/')), platform);
      assert.equal(new Set(files).size, files.length, platform);
      for (const file of files) {
        assert.match(file, /\.(test|spec)\.[jt]sx?$/);
        assert.ok(existsSync(new URL(`../../../ui/${file}`, import.meta.url)), file);
      }
    }
  }
});

test('checkpoint jobs run the full Web regression on every OS and defer packaging to native jobs', () => {
  const all = focused(runsFor('ubuntu-latest'));
  const mac = workflow('desktop-macos').jobs.macos;
  const permissions = focused(mac.steps.map(step => step.run || '')).filter(file => all.includes(file));
  assert.ok(permissions.length);
  assert.ok(jobs['static-checks'].steps.some(s => s.run?.includes('packages/config/tests/*.test.cjs')));
  // The checkpoint job always runs the same suites on every OS; the Windows-only
  // Web regression step excludes the updater suites that Checks already covers.
  for (const platform of os) {
    const commands = runsFor(platform);
    assert.deepEqual(focused(commands), all, platform);
    assert.equal(commands.includes(computerUse), true, platform);
  }
  // A packaging change selects the native platform jobs alongside checkpoints.
  for (const files of [
    ['src/gateway/SessionRouter.ts'], ['apps/desktop/scripts/computer-use.test.mjs'],
    ['src/cli/eastyundesk.ts', 'apps/desktop/resources/entitlements.mac.plist'],
    ['src/cli/eastyundesk.ts', 'apps/desktop/scripts/verify-update-download.cjs'],
    ['package.json'], null,
  ]) {
    const values = context(files);
    assert.ok(enabled(regression.if, values));
    // The checkpoint job always runs computer-use.test.mjs on every OS.
    for (const platform of os) {
      assert.equal(runsFor(platform + '-latest', values).includes(computerUse), true, platform + ' ' + files);
    }
  }
});

test('Python changes reach their suites without duplicating package work', () => {
  for (const file of ['src/runtime/pythonRuntime.ts', 'tests/runtime/python-native.spec.ts',
    'tests/runtime/fixtures/python-workload.py', 'tests/runtime/fixtures/python-mcp.py']) {
    const values = context([file]);
    for (const job of [jobs.linux, jobs.macos, jobs.windows]) assert.ok(enabled(job.if, values), file);
  }
  const spec = 'tests/runtime/python-runtime.spec.ts';
  const values = context([spec]);
  assert.ok(enabled(regression.if, values));
  for (const platform of os) {
    assert.equal(runsFor(platform, values).includes('pnpm run test:python:runtime'), false);
    assert.equal(runsFor(platform, context(['src/session/store.ts'])).includes('pnpm run test:python:runtime'), false);
    assert.equal(runsFor(platform, context(['package.json'])).includes('pnpm run test:python:runtime'), false);
  }
});

test('Python groups partition the local suite and retain native checks for each package', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url)));
  const files = name => scripts[name].split(/\s+/).filter(arg => arg.endsWith('.spec.ts'));
  assert.deepEqual(['contracts', 'runtime', 'native'].flatMap(group => files('test:python:' + group)).sort(),
    files('test:python').sort());
  for (const platform of ['linux', 'macos', 'windows']) {
    const packages = Object.values(workflow('desktop-' + platform).jobs);
    assert.ok(packages.some(job => job.steps.some(s => s.run === computerUse)));
    for (const architecture of platform === 'linux' ? ['all', 'arm64', 'x64'] : ['all']) {
      for (const job of packages) {
        const rows = job.strategy.matrix.include ?? (architecture === 'all' ? [{ arch: 'x64' }, { arch: 'arm64' }] : [{ arch: architecture }]);
        for (const matrix of rows) {
          const steps = job.steps.filter(s => s.run?.includes('pnpm run test:python') && enabled(s.if, { matrix, inputs: { architecture } }));
          assert.equal(steps.length, 1, platform + ' ' + architecture + ' ' + job.name);
          assert.ok(steps.every(s => s.env?.EASTYUNDESK_PYTHON_TEST_ROOT || s.run.includes('EASTYUNDESK_PYTHON_TEST_ROOT=')));
        }
      }
    }
  }
});
