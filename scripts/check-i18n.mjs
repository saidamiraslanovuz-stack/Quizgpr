// Verifies every translation key used in the UI exists in every language.
import fs from 'fs';
import path from 'path';
import { DICTS } from '../public/js/i18n.js';
const dir = new URL('../public/js/', import.meta.url).pathname;
const used = new Set();
for (const f of fs.readdirSync(dir)) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const m of src.matchAll(/\bt\('([a-zA-Z0-9]+\.[a-zA-Z0-9_]+)'/g)) used.add(m[1]);
}
const dynamic = { 'nav.': ['home','history','learn','settings','account'], 'cat.': ['all','science','geography','history','math','tech','language'], 'cost.': ['openai','gemini','groq','openrouter','ollama','custom'], 'learn.': ['easy','medium','hard'], 'theme.': ['midnight','navy','light'], 'account.': ['p1','p2','p3','p4'], 'loading.': ['s1','s2','s3'], 'errors.': ['imageType','imageSize','imageDecode','code.no_provider','code.no_provider_locked','code.no_model','code.auth','code.rate_limited','code.timeout','code.unreachable','code.bad_format','code.empty','code.bad_code'] };
for (const [p, ks] of Object.entries(dynamic)) ks.forEach((k) => used.add(p + k));
let bad = 0;
for (const [lang, d] of Object.entries(DICTS)) for (const k of used) if (!(k in d)) { console.log(`missing ${lang}: ${k}`); bad++; }
const en = Object.keys(DICTS.en), tr = Object.keys(DICTS.tr);
for (const k of en) if (!tr.includes(k)) { console.log('tr lacks', k); bad++; }
console.log(bad ? `${bad} problems` : `i18n OK — ${used.size} keys used, all present in ${Object.keys(DICTS).length} languages`);
process.exit(bad ? 1 : 0);
