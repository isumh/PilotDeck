/**
 * Shared helper for unpacking downloaded archives on every platform.
 *
 * The windows runners put Git-Bash first on PATH, so a bare "tar" resolves to
 * GNU tar. That binary cannot read zip archives at all ("tar: This does not
 * look like a tar archive") and it also parses `-xf D:\a\repo\x.zip` as rsh
 * syntax, dying with "tar: Cannot connect to D: resolve failed". Windows ships
 * bsdtar at System32\tar.exe, which handles zip and treats the operand as a
 * plain path — the same binary prepare-python.mjs already pins. So resolve the
 * command instead of relying on PATH, and keep one argument list for both.
 */
import { existsSync } from "node:fs";

export function windowsTarPath(env = process.env) {
  const systemRoot = env.SystemRoot || env.SYSTEMROOT || "C:\\Windows";
  return `${systemRoot}\\System32\\tar.exe`;
}

export function archiveToolCommand(env = process.env, fileExists = existsSync) {
  if (process.platform !== "win32") return "tar";
  const bsdtar = windowsTarPath(env);
  return fileExists(bsdtar) ? bsdtar : "tar";
}

export function archiveToolArgs(operation, archivePath, destination) {
  return [operation, archivePath, "-C", destination];
}
