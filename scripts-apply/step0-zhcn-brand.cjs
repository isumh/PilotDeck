// Step 0: zh-CN value-only brand replacement (corrected).
// Replace pilotdeck/PilotDeck/PILOTDECK/Pilot Deck -> 东云智台 in JSON VALUES only.
// Preserve ~/.pilotdeck/* , .pilotdeck/* (project config), and pilotdeck.yaml fragments.
const fs = require('fs');
const path = require('path');

const dir = 'ui/src/i18n/locales/zh-CN';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));

// Match brand words as whole words (case-sensitive variants).
// pilotdeck (lowercase), PilotDeck, PILOTDECK, Pilot Deck
const BRAND_RE = /\b(?:PILOTDECK|PilotDeck|Pilot Deck|pilotdeck)\b/g;
// Protect these path/yaml fragments
const PROTECT_RES = [
  /~\/\.pilotdeck\//g,   // ~/.pilotdeck/ (home config dir)
  /(^|[^~])\.pilotdeck\//g, // .pilotdeck/ (project config dir) - capture preceding char
];

const preserved = [];

function transformValue(value, keyPath, file) {
  if (typeof value === 'string') {
    // Collect preserved fragments (for reporting)
    if (value.includes('~/.pilotdeck/') || value.includes('pilotdeck.yaml') || /\.pilotdeck\//.test(value)) {
      preserved.push({ file, key: keyPath, value });
    }
    let result = value;
    const placeholders = [];
    let idx = 0;
    // Protect ~/.pilotdeck/
    result = result.replace(/~\/\.pilotdeck\//g, (m) => { placeholders.push(m); return `\u0000P${idx++}\u0000`; });
    // Protect pilotdeck.yaml
    result = result.replace(/\bpilotdeck\.yaml\b/g, (m) => { placeholders.push(m); return `\u0000P${idx++}\u0000`; });
    // Protect .pilotdeck/ (project config, e.g. "项目配置位于 .pilotdeck/mcp.json")
    result = result.replace(/(^|[^~a-zA-Z0-9])\.pilotdeck\//g, (m, p1) => { placeholders.push('.pilotdeck/'); return `${p1}\u0000P${idx++}\u0000`; });
    // Replace brand words
    result = result.replace(BRAND_RE, '东云智台');
    // Restore placeholders
    result = result.replace(/\u0000P(\d+)\u0000/g, (m, n) => placeholders[Number(n)]);
    return result;
  }
  if (Array.isArray(value)) {
    return value.map((v, i) => transformValue(v, `${keyPath}[${i}]`, file));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = transformValue(v, keyPath ? `${keyPath}.${k}` : k, file);
    }
    return out;
  }
  return value;
}

for (const file of files) {
  const filePath = path.join(dir, file);
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  const before = JSON.stringify(data, null, 2);
  const transformed = transformValue(data, '', file);
  const after = JSON.stringify(transformed, null, 2);
  JSON.parse(after); // validate
  if (before !== after) {
    fs.writeFileSync(filePath, after + '\n', 'utf8');
    console.log(`${file}: changed`);
  } else {
    console.log(`${file}: unchanged`);
  }
}

console.log('\n=== Preserved values (containing ~/.pilotdeck/ or .pilotdeck/ or pilotdeck.yaml) ===');
for (const p of preserved) {
  console.log(`- ${p.file} ${p.key}: "${p.value}"`);
}
