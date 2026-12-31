// Calibrarea filei „Tipare AI”: trece un eșantion de lucrări prin aceleași reguli ca aplicația și păstrează doar cifre.
// Lucrările de până în 2021 sunt sigur scrise de oameni: orice semnalare pe ele e falsă.
// Nu se salvează linkuri, titluri sau autori, ca să nu iasă un „scor” public pentru lucrarea cuiva.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Eng = require('./engine.cjs');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OLD = +process.env.OLD || 95, NEW = +process.env.NEW || 50, END = Date.now() + (+process.env.BUDGET_MIN || 90) * 60000;
const UA = 'VerificatorText/1.0 (biblioteca; https://github.com/KooXVNI/verificator-text)';
const LIST = 'https://raw.githubusercontent.com/berenslab/llm-excess-vocab/main/results/excess_words.csv';

let seed = 20261231;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pdfText = async (data) => {
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  let out = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    for (const it of tc.items) out += it.str + (it.hasEOL ? '\n' : (it.str.endsWith(' ') ? '' : ' '));
    out += '\n\n';
  }
  await doc.destroy();
  return out.replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2').replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ');
};
const fetchPdf = async (url) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 45000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  } finally { clearTimeout(t); }
};

const EN = new Set(['the', 'and', 'of', 'to', 'is', 'that', 'with', 'for', 'are', 'this', 'was', 'were', 'which', 'by', 'on', 'in', 'a']);
const run = async () => {
  const csv = await (await fetch(LIST)).text();
  const style = new Set(csv.split('\n').map((l) => l.split(',')).filter((c) => c[2] === '"style"').map((c) => c[1].replace(/"/g, '')));
  console.log('cuvinte de stil în listă:', style.size);
  const byHost = new Map(), plan = {};
  for (const f of fs.readdirSync(path.join(DIR, 'cache')).sort()) {
    const code = f.split('.')[0];
    const P = Object.entries(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'cache', f)))).papers).filter(([, x]) => x.k && x.y && x.n > 1200);
    // rezerve în plus, pentru PDF-urile care nu răspund sau nu sunt în engleză
    for (const [g, want, ok] of [['vechi', OLD, (y) => y <= 2021], ['nou', NEW, (y) => y >= 2024]]) {
      const L = shuffle(P.filter(([, x]) => ok(x.y)));
      plan[code + '/' + g] = { want, got: 0, avail: L.length };
      for (const [u, x] of L.slice(0, Math.ceil(want * 1.6))) { const h = new URL(u).host; if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push({ u, y: x.y, code, g }); }
    }
  }
  const rows = [], skip = { limba: 0, scurt: 0, eroare: 0 };
  const save = () => fs.writeFileSync(path.join(DIR, 'calibrare.json'), JSON.stringify({ data: new Date().toISOString(), plan, skip, rows }));
  await Promise.all([...byHost.values()].map(async (L) => {
    shuffle(L);
    let last = 0;
    for (const d of L) {
      if (Date.now() > END) return;
      const pl = plan[d.code + '/' + d.g];
      if (pl.got >= pl.want) continue;
      await sleep(Math.max(0, last + 1000 - Date.now()));
      last = Date.now();
      try {
        const h = Eng.hidden(await pdfText(await fetchPdf(d.u)));
        const a = Eng.ai(h.clean);
        const bs = Eng.bibStart(h.clean), T = Eng.tokenize(bs >= 0 ? h.clean.slice(0, bs) : h.clean);
        if (a.words < 800) { skip.scurt++; continue; }
        if (a.lg !== 'en' || T.filter((t) => EN.has(t.w)).length / T.length < 0.18) { skip.limba++; continue; }
        const k = {};
        for (const t of T) if (style.has(t.w)) k[t.w] = (k[t.w] || 0) + 1;
        rows.push({ j: d.code, y: d.y, w: a.words, n: a.prose, m: +a.mean.toFixed(1), cv: +a.cv.toFixed(3), num: +a.numShare.toFixed(3), nh: a.nh, hid: [h.level, h.homo.length, h.inv.length], p: Object.fromEntries(a.items.filter((i) => i.hits.length).map((i) => [i.id, i.hits.length])), k });
        pl.got++;
        if (rows.length % 100 === 0) { console.log(rows.length, JSON.stringify(skip)); save(); }
      } catch (e) { skip.eroare++; if (skip.eroare <= 15) console.log("eroare", d.code, e.message); }
    }
  }));
  save();
  console.log('gata', rows.length, JSON.stringify(skip));
  console.log(Object.entries(plan).map(([k, v]) => `${k} ${v.got}/${v.want} (din ${v.avail})`).join('\n'));
};
run();
