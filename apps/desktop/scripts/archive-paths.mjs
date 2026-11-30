/**
 * Shared helper for unpacking downloaded archives on every platform.
 *
 * Windows bsdtar parses `-xf D:\a\repo\x.zip` as rsh syntax and dies with
 * "tar: Cannot connect to D: resolve failed". Git-Bash's MSYS tar accepts the
 * drive-letter form but rejects the short `-C` switch, while Windows bsdtar
 * rejects `-C` too. Passing the volume-relative path plus `--directory` works
 * for both, so all extractions go through here.
 */
export function archiveToolArgs(operation, archivePath, destination) {
  if (process.platform === "win32") {
    const driveRelative = archivePath
      .replace(/^([A-Za-z]):[\\/]/, "$1:/")
      .replace(/\\/g, "/");
    return [operation, driveRelative, "--directory", destination];
  }
  return [operation, archivePath, "--directory", destination];
}
