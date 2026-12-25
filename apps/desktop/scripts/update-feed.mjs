// Minimal reader for electron-updater's `latest*.yml` schema.
//
// The publish job deliberately has no `node_modules`: it only merges artifacts
// and writes the manifest, and installing the workspace there would add minutes
// to every packaging run. So the feed is read with this small block-style YAML
// reader instead of `electron-updater`'s own `parseUpdateInfo`. The two are kept
// in sync by `update-feed.test.mjs`, which parses the same documents with the
// real library and asserts identical results, so a divergent shape fails here
// long before an installed desktop app cannot update.

/**
 * @param {string} text feed contents
 * @param {string} [name] feed filename, used in error messages
 * @returns {{ version: string, files: { url: string, sha512: string, size: number }[], path?: string, sha512?: string, releaseDate?: string }}
 */
export function parseUpdateFeed(text, name = "latest.yml") {
  const fail = (reason) => {
    throw new Error(`${name} is not a usable update feed: ${reason}`);
  };
  const root = {};
  let files = null;
  let current = null;
  let inFiles = false;

  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.replace(/\s+$/u, "");
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (line.includes("\t")) fail("tab indentation");
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (indent === 0) {
      inFiles = false;
      current = null;
      const match = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/u.exec(trimmed);
      if (!match) fail(`unexpected top-level line "${trimmed}"`);
      const [, key, value] = match;
      if (key === "files") {
        if (value) fail("only the block form of `files` is supported");
        inFiles = true;
        files = [];
        continue;
      }
      if (value === undefined) fail(`"${key}" has no value`);
      root[key] = unquote(value);
      continue;
    }
    if (!inFiles) fail(`unexpected indented line "${trimmed}"`);
    if (indent === 2 && trimmed.startsWith("- ")) {
      current = parseField(trimmed.slice(2), fail);
      files.push(current);
      continue;
    }
    if (indent === 4 && current) {
      const [key, value] = Object.entries(parseField(trimmed, fail))[0];
      current[key] = value;
      continue;
    }
    fail(`unexpected indentation ${indent} on "${trimmed}"`);
  }

  if (!root.version) fail("missing `version`");
  if (!files?.length) fail("missing `files`");
  for (const file of files) {
    if (!file.url) fail("a `files` entry has no `url`");
    if (!file.sha512) fail(`no sha512 for ${file.url}`);
    if (!Number.isFinite(file.size)) fail(`no size for ${file.url}`);
  }
  const numbers = { size: Number };
  return {
    version: root.version,
    files: files.map((file) => ({ ...file, size: numbers.size(file.size) })),
    ...(root.path ? { path: root.path } : {}),
    ...(root.sha512 ? { sha512: root.sha512 } : {}),
    ...(root.releaseDate ? { releaseDate: root.releaseDate } : {}),
  };
}

function parseField(text, fail) {
  const match = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/u.exec(text);
  if (!match) fail(`unexpected line "${text}"`);
  const [, key, value] = match;
  if (value === undefined) fail(`"${key}" has no value`);
  return { [key]: unquote(value) };
}

function unquote(value) {
  const trimmed = value.trim();
  if (/^'([^']*)'$/u.test(trimmed)) return trimmed.slice(1, -1);
  if (/^"([^"]*)"$/u.test(trimmed)) return trimmed.slice(1, -1);
  if (/^-?\d+$/u.test(trimmed)) return Number(trimmed);
  return trimmed;
}
