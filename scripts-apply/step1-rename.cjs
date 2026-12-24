// Section 1: Engineering rename pilotdeck -> eastyundesk / EastYunDesk
// Contextual text replacements across source files.
// Protects upstream identity strings: OpenBMB/PilotDeck, pilotdeck.openbmb.cn
const fs = require('fs');
const path = require('path');

const SKIP_DIRS = new Set(['node_modules', '.git', 'scripts-apply', 'dist', 'build', '.pnpm-store']);
const TEXT_EXTS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.sh', '.ps1', '.md',
  '.html', '.css', '.yml', '.yaml', '.nsh', '.cs', '.svg', '.xml', '.txt',
  '.env',
]);
const TEXT_NOEXT = new Set(['Dockerfile', '.gitignore', '.dockerignore', '.nvmrc', '.npmrc', '.editorconfig']);

function shouldProcess(filePath, name) {
  const ext = path.extname(name);
  if (ext && TEXT_EXTS.has(ext)) return true;
  if (!ext && TEXT_NOEXT.has(name)) return true;
  if (name === 'pnpm-lock.yaml') return true;
  return false;
}

function walkDir(dir, results = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return results; }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith('.git') && entry.name !== '.gitignore' && entry.name !== '.gitattributes') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, results);
    } else if (entry.isFile() && shouldProcess(fullPath, entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

// Upstream identity strings to protect (preserve as-is).
// These contain "PilotDeck" or "pilotdeck" but must NOT be renamed.
const PROTECT_PATTERNS = [
  /OpenBMB\/PilotDeck/g,           // repo slug
  /OpenBMB\.PilotDeck/g,           // dotted form (if any)
  /pilotdeck\.openbmb\.cn/g,       // upstream website domain
  /pilotdeck\.github\.io/g,        // upstream docs/demo domain
  /github\.com\/OpenBMB\/PilotDeck/g, // already covered by OpenBMB/PilotDeck
];

function replaceText(text) {
  // Step 1: Protect upstream identity strings with unique placeholders
  const protectMap = [];
  let idx = 0;
  for (const re of PROTECT_PATTERNS) {
    text = text.replace(re, (m) => {
      const ph = `\u0001PROTECT${idx}\u0001`;
      protectMap.push({ ph, original: m });
      idx++;
      return ph;
    });
  }

  // Step 2: Do the replacements (order matters - longest/most specific first)

  // Env vars: PILOT_HOME -> EASTYUN_HOME, PILOT_AGENT_MODEL -> EASTYUN_AGENT_MODEL
  text = text.replace(/\bPILOT_HOME\b/g, 'EASTYUN_HOME');
  text = text.replace(/\bPILOT_AGENT_MODEL\b/g, 'EASTYUN_AGENT_MODEL');
  // Internal constants (not env vars but referenced widely)
  text = text.replace(/\bPILOT_CONFIG_FILE_NAME\b/g, 'EASTYUN_CONFIG_FILE_NAME');
  text = text.replace(/\bPILOT_PROJECT_DIR_NAME\b/g, 'EASTYUN_PROJECT_DIR_NAME');
  text = text.replace(/\bPILOT_HOME_DIR\b/g, 'EASTYUN_HOME_DIR');
  text = text.replace(/\bPILOT_SECTION_FORBIDDEN\b/g, 'EASTYUN_SECTION_FORBIDDEN');
  text = text.replace(/CONFIG_PILOT_SECTION_FORBIDDEN/g, 'CONFIG_EASTYUN_SECTION_FORBIDDEN');
  text = text.replace(/\bPILOT_WIDTH\b/g, 'EASTYUN_WIDTH');

  // PILOTDECK_ prefix -> EASTYUNDESK_
  text = text.replace(/\bPILOTDECK_/g, 'EASTYUNDESK_');

  // Path fragments: .pilotdeck/ -> .eastyundesk/
  text = text.replace(/\.pilotdeck\//g, '.eastyundesk/');
  // pilotdeck.yaml -> eastyundesk.yaml
  text = text.replace(/pilotdeck\.yaml/g, 'eastyundesk.yaml');
  // '.pilotdeck' and ".pilotdeck" (string literal without trailing slash)
  text = text.replace(/(['"])\.pilotdeck\1/g, '$1.eastyundesk$1');

  // Module/file names: pilotdeck-bridge -> eastyundesk-bridge, pilotdeck-message -> eastyundesk-message
  text = text.replace(/pilotdeck-bridge/g, 'eastyundesk-bridge');
  text = text.replace(/pilotdeck-message/g, 'eastyundesk-message');

  // CSS class: pilotdeck-settings-app -> eastyundesk-settings-app
  text = text.replace(/pilotdeck-settings-app/g, 'eastyundesk-settings-app');

  // General brand replacements (case-sensitive, word boundary)
  text = text.replace(/\bPILOTDECK\b/g, 'EASTYUNDESK');
  text = text.replace(/\bPilotDeck\b/g, 'EastYunDesk');
  text = text.replace(/\bpilotDeck\b/g, 'eastyunDesk');
  text = text.replace(/\bpilotdeck\b/g, 'eastyundesk');
  // "Pilot Deck" (with space) -> "EastYunDesk"
  text = text.replace(/Pilot Deck/g, 'EastYunDesk');

  // Step 3: Restore protected strings
  for (const { ph, original } of protectMap) {
    text = text.split(ph).join(original);
  }

  return text;
}

const files = walkDir('.');
console.log(`Scanning ${files.length} text files...`);

let filesChanged = 0;
const changedFiles = [];
for (const file of files) {
  const raw = fs.readFileSync(file, 'utf8');
  const transformed = replaceText(raw);
  if (transformed !== raw) {
    filesChanged++;
    changedFiles.push(file);
    fs.writeFileSync(file, transformed, 'utf8');
  }
}

console.log(`\nTotal files changed: ${filesChanged}`);
