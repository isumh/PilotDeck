// Pass 5: Rename in skills/ and remaining directories
const fs = require('fs');
const path = require('path');
const SKIP_DIRS = new Set(['node_modules', '.git', 'scripts-apply', 'dist', 'build', '.pnpm-store', '.cache']);
const TEXT_EXTS = new Set(['.ts','.tsx','.js','.jsx','.mjs','.cjs','.json','.sh','.ps1','.md','.html','.css','.yml','..yaml','.nsh','.cs','.svg','.xml','.txt','.env','.py']);
const TEXT_NOEXT = new Set(['Dockerfile','.gitignore','.dockerignore','.nvmrc','.npmrc','.editorconfig']);
function shouldProcess(name) {
  const ext = path.extname(name);
  if (ext && TEXT_EXTS.has(ext)) return true;
  if (!ext && TEXT_NOEXT.has(name)) return true;
  return false;
}
function walkDir(dir, results = []) {
  let entries;
  try { entries = fs.readdirSync(dir, {withFileTypes: true}); } catch { return results; }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    if (e.name === '.git') continue;
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkDir(fp, results);
    else if (e.isFile() && shouldProcess(e.name)) results.push(fp);
  }
  return results;
}
const PROTECT = [/OpenBMB\/PilotDeck/g, /pilotdeck\.openbmb\.cn/g, /pilotdeck\.github\.io/g];
function replaceText(text) {
  const pm = [];
  let idx = 0;
  for (const re of PROTECT) {
    text = text.replace(re, (m) => { const ph = '\u0001P'+(idx++)+'\u0001'; pm.push({ph, o: m}); return ph; });
  }
  text = text.replace(/\bPILOT_HOME\b/g, 'EASTYUN_HOME');
  text = text.replace(/\bPILOT_AGENT_MODEL\b/g, 'EASTYUN_AGENT_MODEL');
  text = text.replace(/\bPILOT_CONFIG_FILE_NAME\b/g, 'EASTYUN_CONFIG_FILE_NAME');
  text = text.replace(/\bPILOT_PROJECT_DIR_NAME\b/g, 'EASTYUN_PROJECT_DIR_NAME');
  text = text.replace(/\bPILOT_HOME_DIR\b/g, 'EASTYUN_HOME_DIR');
  text = text.replace(/\bPILOT_SECTION_FORBIDDEN\b/g, 'EASTYUN_SECTION_FORBIDDEN');
  text = text.replace(/CONFIG_PILOT_SECTION_FORBIDDEN/g, 'CONFIG_EASTYUN_SECTION_FORBIDDEN');
  text = text.replace(/\bPILOT_WIDTH\b/g, 'EASTYUN_WIDTH');
  text = text.replace(/PILOTDECK_/g, 'EASTYUNDESK_');
  text = text.replace(/\.pilotdeck\//g, '.eastyundesk/');
  text = text.replace(/pilotdeck\.yaml/g, 'eastyundesk.yaml');
  text = text.replace(/(['"])\.pilotdeck\1/g, '$1.eastyundesk$1');
  text = text.replace(/pilotdeck-bridge/g, 'eastyundesk-bridge');
  text = text.replace(/pilotdeck-message/g, 'eastyundesk-message');
  text = text.replace(/pilotdeck-settings-app/g, 'eastyundesk-settings-app');
  text = text.replace(/PILOTDECK/g, 'EASTYUNDESK');
  text = text.replace(/PilotDeck/g, 'EastYunDesk');
  text = text.replace(/pilotDeck/g, 'eastyunDesk');
  text = text.replace(/pilotdeck/g, 'eastyundesk');
  text = text.replace(/Pilot Deck/g, 'EastYunDesk');
  for (const {ph, o} of pm) text = text.split(ph).join(o);
  return text;
}
const dirs = ['skills', '.github/scripts', 'packages'];
let changed = 0;
for (const dir of dirs) {
  const files = walkDir(dir);
  for (const f of files) {
    const raw = fs.readFileSync(f, 'utf8');
    const t = replaceText(raw);
    if (t !== raw) { changed++; fs.writeFileSync(f, t, 'utf8'); }
  }
}
console.log('Files changed (skills/.github/packages):', changed);
