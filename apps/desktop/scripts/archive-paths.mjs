/**
 * Archive extraction helpers for cross-platform desktop packaging scripts.
 *
 * Windows runners ship Git-Bash's GNU `tar` earlier on PATH than the Windows
 * `bsdtar`. GNU tar cannot read `.zip` archives and interprets a Windows drive
 * letter (`D:\...`) as an rsh host (`Cannot connect to D: resolve failed`).
 * Both failure modes are fatal for `download-node.mjs` on the Windows job.
 *
 * Resolve the real Windows bsdtar (`%SystemRoot%\System32\tar.exe`, which reads
 * zip and tar archives) on win32 and fall back to plain `tar` everywhere else.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Return the archive tool command for the current platform.
 *
 * On Windows prefer the system bsdtar at `%SystemRoot%\System32\tar.exe` so
 * `.zip` archives extract correctly and drive-letter paths do not trip the
 * rsh syntax. Fall back to `tar` when bsdtar is not present.
 *
 * @param {NodeJS.ProcessEnv} [env] Defaults to `process.env`.
 * @returns {string} Archive tool command path or name.
 */
export function archiveToolCommand(env = process.env) {
  if (process.platform === "win32") {
    const systemRoot = env.SystemRoot || "C:\\Windows";
    const bsdtar = join(systemRoot, "System32", "tar.exe");
    return existsSync(bsdtar) ? bsdtar : "tar";
  }
  return "tar";
}

/**
 * Return the extraction arguments for the given archive and destination.
 *
 * Always uses `-xf <archive> -C <destination>`, compatible with both bsdtar
 * (Windows) and GNU tar (macOS/Linux).
 *
 * @param {"-xf" | "-cf"} mode Extract (`-xf`) or create (`-cf`).
 * @param {string} archivePath Path to the archive file.
 * @param {string} destination Target directory for extraction.
 * @returns {string[]} argv array suitable for `spawnSync`.
 */
export function archiveToolArgs(mode, archivePath, destination) {
  return [mode, archivePath, "-C", destination];
}
