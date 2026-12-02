import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { validateReleaseIdentity } from "./validate-release-identity.mjs";
import { buildDatedRelease } from "./resolve-release-identity.mjs";
import { REQUIRED_MANIFEST_ENV } from "./finalize-release-assets.mjs";

const { parse } = createRequire(new URL("../../../package.json", import.meta.url))("yaml");
const workflow = parse(readFileSync(new URL("../../../.github/workflows/build-installer.yml", import.meta.url), "utf8"));

const matrix = workflow.jobs.build.strategy.matrix.include;
const steps = (name) => workflow.jobs[name].steps;
const findStep = (job, fragment) => steps(job).find((step) => step.run?.includes(fragment));

test("the packaging matrix matches the desktop scripts and artifact names", () => {
  assert.equal(matrix[0].package_script, "dist:win:x64");
  assert.equal(matrix[2].package_script, "dist:linux:x64");
  assert.deepEqual(matrix.map((entry) => entry.artifact_name), [
    "eastyundesk-installer-windows-x64",
    "eastyundesk-installer-macos",
    "eastyundesk-installer-linux-x64",
  ]);
  const [[windows, macos, linux]] = [matrix];
  assert.match(windows.artifact_globs, /-win-x64-setup\.exe\n/);
  assert.match(windows.artifact_globs, /-win-x64-setup\.exe\.blockmap\n/);
  assert.match(windows.artifact_globs, /latest\.yml\n/);
  // The macOS payload architecture follows the runner (no cross-build).
  assert.match(macos.artifact_globs, /-mac-arm64\.dmg\n/);
  assert.match(macos.artifact_globs, /-mac-x64\.dmg\n/);
  assert.match(macos.artifact_globs, /-mac-arm64\.zip\n/);
  assert.match(macos.artifact_globs, /-mac-x64\.zip\n/);
  // Without the blockmap the Windows/macOS differential updates cannot publish.
  assert.match(macos.artifact_globs, /-mac-arm64\.zip\.blockmap\n/);
  assert.match(macos.artifact_globs, /-mac-x64\.zip\.blockmap\n/);
  assert.match(macos.artifact_globs, /latest-mac\.yml\n/);
  assert.match(linux.artifact_globs, /-linux-amd64\.deb\n/);
  assert.match(linux.artifact_globs, /-linux-x64\.deb\n/);
  assert.match(linux.artifact_globs, /latest-linux\.yml\n/);
  // Linux is pinned: electron-builder's glibc baseline must not drift with the
  // runner image. macOS is overridable because GitHub's arm64 pool is not
  // reliably available; the Intel runner cross-builds the same arm64 payload.
  assert.equal(matrix[0].runner, "windows-latest");
  assert.equal(matrix[1].runner, "${{ inputs.macos_runner || 'macos-15-intel' }}");
  // `prepare-python.mjs` refuses a foreign host, so arch must track the runner.
  assert.equal(matrix[1].arch, "${{ inputs.macos_arch || 'x64' }}");
  assert.equal(matrix[1].package_script, "dist:mac:${{ inputs.macos_arch || 'x64' }}");
  assert.equal(matrix[2].runner, "ubuntu-22.04");
  // The arm64 hosted pool does not hand out machines, so the buildable default
  // is the Intel runner; arm64 stays selectable for when that pool recovers.
  assert.equal(workflow.on.workflow_dispatch.inputs.macos_runner.default, "macos-15-intel");
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.macos_arch.options, ["x64", "arm64"]);
  assert.equal(workflow.on.workflow_call.inputs.macos_arch.default, "x64");
});

test("the metadata job shares one version with every matrix entry", () => {
  assert.deepEqual(Object.keys(workflow.jobs.metadata.outputs).sort(),
    ["build_time", "release_date", "release_tag", "version"]);
  for (const entry of matrix) assert.equal(workflow.jobs.build.needs, "metadata");
  const version = findStep("metadata", "resolve-release-identity.mjs");
  assert.ok(version, "metadata must resolve the shared identity");
  // A shallow clone cannot see tags published in the same minute.
  assert.equal(steps("metadata")[0].with["fetch-depth"], 0);
});

test("the release identity satisfies every published contract", () => {
  const identity = buildDatedRelease("2026-12-01", "1722");
  assert.equal(identity.version, "2026.1201.1722");
  assert.equal(identity.tag, "v2026.12.01-r1723");
  // The regression: a prerelease part is electron-builder's update channel, so
  // latest*.yml is renamed and Linux packaging dies on the missing feed.
  assert.doesNotThrow(() => validateReleaseIdentity(identity.version, identity.tag));
  const validate = findStep("metadata", "validate-release-identity.mjs");
  assert.ok(validate, "metadata must validate the identity before building");
  assert.match(validate.run, /steps\.version\.outputs\.version/);
  assert.match(validate.run, /steps\.version\.outputs\.release_tag/);
});

test("publish reads the environment the manifest script actually consumes", () => {
  const env = workflow.jobs.publish.env;
  for (const name of REQUIRED_MANIFEST_ENV) {
    assert.ok(env[name], `publish must export ${name}`);
  }
  assert.equal(env.EASTYUNDESK_RELEASE_VERSION, "${{ needs.metadata.outputs.version }}");
  assert.equal(env.EASTYUNDESK_RELEASE_TAG, "${{ needs.metadata.outputs.release_tag }}");
  const publish = findStep("publish", "gh release create");
  // `--notes-file` and `--generate-notes` are mutually exclusive.
  assert.match(publish.run, /--notes-file/);
  assert.doesNotMatch(publish.run, /--generate-notes/);
  // Pull requests validate the payload but must never publish.
  const condition = runInNewContext(publish.if.slice(3, -2), { github: { event_name: "pull_request" } });
  assert.equal(condition, false);
  assert.equal(runInNewContext(publish.if.slice(3, -2), { github: { event_name: "workflow_dispatch" } }), true);
});

test("the payload is assembled and verified before any release is created", () => {
  const names = steps("publish").map((step) => step.name);
  const assemble = names.indexOf("Assemble and verify the release payload");
  const publish = names.indexOf("Publish GitHub Release");
  assert.ok(assemble >= 0 && publish > assemble);
  const assembleStep = findStep("publish", "finalize-release-assets.mjs");
  assert.ok(assembleStep, "the publish job must assemble and verify the payload");
  // Validation must still gate a matrix failure, otherwise a partial payload
  // could reach the release step.
  assert.match(workflow.jobs.publish.if, /always\(\)/);
  assert.match(workflow.jobs.publish.if, /needs\.metadata\.result == 'success'/);
});

test("packaging is provable on the pull request that changes it", () => {
  assert.ok(workflow.on.pull_request, "build-installer must run on pull requests");
  assert.ok(workflow.on.pull_request.paths.includes("apps/desktop/**"));
  assert.ok(workflow.on.push.branches.includes("main"));
  assert.ok(workflow.on.push.branches.includes("release/**"));
});
