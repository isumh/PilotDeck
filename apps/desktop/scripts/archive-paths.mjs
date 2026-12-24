/**
 * §9 supplement: Cross-platform archive extraction helpers.
 *
 * Windows runners have Git-Bash's GNU tar first on PATH. GNU tar cannot read
 * zip archives ("This does not look like a tar archive") and treats drive-letter
 * paths like `D:` as remote hosts ("Cannot connect to D: resolve failed").
 * Use the system bsdtar (`%SystemRoot%\System32\tar.exe`) on Windows instead;
 * it reads zip files natively and handles drive-letter paths correctly.
 */

import { spawnSync } from "node:child_process";

/**
 * Returns the archive tool command for the current platform.
 * On Windows this is `%SystemRoot%\System32\tar.exe` (bsdtar); on other
 * platforms it is the plain `tar` found on PATH.
 * @param {NodeJS.ProcessEnv} [env] - process environment (used to resolve `%SystemRoot%`)
 * @returns {string}
 */
export function archiveToolCommand(env = process.env) {
  if (process.platform === "win32") {
    const systemRoot = env.SYSTEMROOT || "C:\\Windows";
    return `${systemRoot}\\System32\\tar.exe`;
  }
  return "tar";
}

/**
 * Returns the argv flags to extract an archive into a destination directory.
 * @param {"-xf"} _action - extraction action (always "-xf" for tar)
 * @param {string} archivePath - path to the archive file
 * @param {string} destination - target directory (created by the caller)
 * @returns {string[]}
 */
export function archiveToolArgs(_action, archivePath, destination) {
  return ["-xf", archivePath, "-C", destination];
}
