// Resolve the system archive extractor. On Windows, Git-Bash's GNU tar cannot
// read ZIP archives and treats drive-letter paths like remote hosts, so always
// invoke the bsdtar shipped with Windows instead of relying on PATH.
import { join } from "node:path";
import { spawnSync } from "node:child_process";

export function resolveTarCommand({ platform = process.platform, env = process.env } = {}) {
  if (platform !== "win32") return "tar";
  const systemRoot = env.SystemRoot || env.SYSTEMROOT || env.windir || "C:\\Windows";
  return join(systemRoot, "System32", "tar.exe");
}

export function tarExtractArgs(archivePath, targetDir) {
  return ["-xf", archivePath, "-C", targetDir];
}

export function extractArchive(archivePath, targetDir, { platform = process.platform, env = process.env, stdio = "inherit" } = {}) {
  const command = resolveTarCommand({ platform, env });
  const result = spawnSync(command, tarExtractArgs(archivePath, targetDir), {
    stdio,
    windowsHide: platform === "win32",
    env: { ...env, LANG: "C", LC_ALL: "C" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Failed to extract archive ${archivePath} with ${command}`);
  }
}
