// Resolve the system archive extractor. On Windows, Git-Bash's GNU tar cannot
// read ZIP archives and treats drive-letter paths like remote hosts, so always
// invoke the bsdtar shipped with Windows instead of relying on PATH.
// Linux distributions ship GNU tar, which cannot read ZIP archives either:
// use unzip for .zip there (macOS tar is bsdtar and handles both formats).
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

export function isZipArchive(archivePath) {
  return /\.zip$/i.test(archivePath);
}

export function resolveExtractPlan(archivePath, targetDir, { platform = process.platform, env = process.env } = {}) {
  if (isZipArchive(archivePath) && platform === "linux") {
    return { command: "unzip", args: ["-q", "-o", archivePath, "-d", targetDir] };
  }
  return {
    command: resolveTarCommand({ platform, env }),
    args: tarExtractArgs(archivePath, targetDir),
  };
}

export function extractArchive(archivePath, targetDir, { platform = process.platform, env = process.env, stdio = "inherit" } = {}) {
  const { command, args } = resolveExtractPlan(archivePath, targetDir, { platform, env });
  const result = spawnSync(command, args, {
    stdio,
    windowsHide: platform === "win32",
    env: { ...env, LANG: "C", LC_ALL: "C" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Failed to extract archive ${archivePath} with ${command}`);
  }
}
