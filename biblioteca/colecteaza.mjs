// Biblioteca de reviste românești pentru Verificatorul de text.
// Parcurge arhivele revistelor, citește fiecare PDF o singură dată și păstrează doar
// titlul, autorii, anul, linkul și cuvintele caracteristice (nu textul lucrărilor).
// Rulează pe GitHub Actions. Mod: fișierul biblioteca/mod.txt ("lista" = doar numără lucrările; "complet" = citește PDF-urile).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as cheerio from 'cheerio';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const Eng = require('./engine.cjs');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.join(DIR, '..');
const MODE = (fs.readFileSync(path.join(DIR, 'mod.txt'), 'utf8').trim() || 'lista');
const BUDGET_MS = (+process.env.BUDGET_MIN || 300) * 60000;
const T0 = Date.now();
const UA = 'VerificatorText/1.0 (biblioteca; https://github.com/KooXVNI/verificator-text)';
const YEAR = new Date().getFullYear();

// ---------- reviste ----------
const USAMV = [
  ['B', 'Scientific Papers. Series B. Horticulture (USAMV București)', 'horticulturejournal.usamv.ro'],
  ['A', 'Scientific Papers. Series A. Agronomy (USAMV București)', 'agronomyjournal.usamv.ro'],
  ['D', 'Scientific Papers. Series D. Animal Science (USAMV București)', 'animalsciencejournal.usamv.ro'],
  ['E', 'Scientific Papers. Series E. Land Reclamation, Earth Observation & Surveying, Environmental Engineering (USAMV București)', 'landreclamationjournal.usamv.ro'],
  ['F', 'Scientific Bulletin. Series F. Biotechnologies (USAMV București)', 'biotechnologyjournal.usamv.ro'],
  ['C', 'Scientific Works. Series C. Veterinary Medicine (USAMV București)', 'veterinarymedicinejournal.usamv.ro'],
];
const OJS = [
  ['CJH', 'Bulletin USAMV Cluj-Napoca. Horticulture', 'https://journals.usamvcluj.ro/index.php/horticulture'],
  ['CJA', 'Bulletin USAMV Cluj-Napoca. Agriculture', 'https://journals.usamvcluj.ro/index.php/agriculture'],
  ['CVH', 'Annals of the University of Craiova. Biology, Horticulture, Food products processing technology, Environmental engineering', 'https://anale-horticultura.reviste.ucv.ro/index.php/bihpt'],
  ['HMP', 'Hop and Medicinal Plants (USAMV Cluj-Napoca)', 'https://journals.usamvcluj.ro/index.php/hamei'],
  ['AHB', 'Acta Horti Botanici Bucurestiensis (Grădina Botanică București)', 'https://journals.unibuc.ro/index.php/ahbb'],
  ['RBL', 'Romanian Biotechnological Letters', 'https://journals.unibuc.ro/index.php/rbl'],
];
const SOURCES = [
  ...USAMV.map(([code, name, host]) => ({ code, name, kind: 'usamv', base: 'https://' + host })),
  { code: 'IH', name: 'Lucrări Științifice. Seria Horticultură (USV Iași)', kind: 'iasi', base: 'https://www.uaiasi.ro/revista_horti/' },
  { code: 'PI', name: 'Lucrări Științifice ICDP Pitești-Mărăcineni', kind: 'icdp', base: 'https://publications.icdp.ro/' },
  ...OJS.map(([code, name, base]) => ({ code, name, kind: 'ojs', base })),
  { code: 'IA', name: 'Lucrări Științifice. Seria Agronomie (USV Iași)', kind: 'iasiAgro', base: 'https://www.uaiasi.ro/revagrois/' },
  { code: 'TR', name: 'Research Journal of Agricultural Science (USV Timișoara)', kind: 'rjas', base: 'https://rjas.ro/' },
  { code: 'OR', name: 'Analele Universității din Oradea. Fascicula Protecția Mediului', kind: 'oradea', base: 'https://protmed.uoradea.ro/nou/' },
  { code: 'TH', name: 'Journal of Horticulture, Forestry and Biotechnology (USV Timișoara)', kind: 'jhfb', base: 'https://journal-hfb.usab-tm.ro/engleza/' },
  { code: 'BG', name: 'Bulgarian Journal of Agricultural Science', kind: 'bulgaria', base: 'https://www.agrojournal.org/' },
  { code: 'PP', name: 'Romanian Journal for Plant Protection (ICDPP București)', kind: 'rjpp', base: 'https://www.rjpp.ro/' },
  { code: 'FS', name: 'Annals. Food Science and Technology (Universitatea Valahia Târgoviște)', kind: 'afst', base: 'https://afst.valahia.ro/' },
];

// ---------- rețea: o cerere pe secundă la fiecare site ----------
const lastHit = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url, binary) => getRaw(url, binary, new URL(url).host, {});
const getRaw = async (url, binary, host, extra, tries = 3) => {
  const wait = (lastHit.get(host) || 0) + 1000 - Date.now();
  lastHit.set(host, Date.now() + Math.max(0, wait));
  if (wait > 0) await sleep(wait);
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 45000);
      const r = await fetch(url, { headers: { 'User-Agent': UA, ...extra }, signal: c.signal, redirect: 'follow' });
      if (!r.ok) { clearTimeout(t); if (r.status >= 500 && attempt < tries - 1) { await sleep(5000); continue; } throw new Error('HTTP ' + r.status); }
      const out = binary ? new Uint8Array(await r.arrayBuffer()) : await r.text();
      clearTimeout(t);
      return out;
    } catch (e) {
      if (attempt === tries - 1 || /HTTP 4/.test(e.message)) throw e;
      await sleep(5000);
    }
  }
};
const page = async (url) => cheerio.load(await get(url));
const abs = (href, base) => {
  // unele site-uri folosesc \ în linkuri și spații necodate
  const h = String(href || '').trim().replace(/\\/g, '/');
  try { return new URL(encodeURI(decodeURI(h)), base).toString(); } catch (e) { return ''; }
};
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const yearOf = (s) => { const m = String(s).match(/(?:19|20)\d\d/g); return m ? +m[m.length - 1] : 0; };

// ---------- liste de lucrări, pe tip de site ----------
const listUsamv = async (src) => {
  const out = [];
  const issues = new Set([src.base + '/index.php/scientific-papers/current-issue']);
  const $ = await page(src.base + '/index.php/scientific-papers/past-issues');
  $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/component\/content\/article|view=article&(?:amp;)?id=\d+/.test(h)) issues.add(abs(h, src.base + '/')); });
  for (const iu of issues) {
    let $i;
    try { $i = await page(iu); } catch (e) { continue; }
    const body = $i('[itemprop="articleBody"]').length ? $i('[itemprop="articleBody"]') : $i('body');
    let title = '', authors = '';
    body.find('h4, h5, a').each((_, el) => {
      const tag = el.tagName.toLowerCase();
      if (tag === 'h4') { const t = clean($i(el).text()); if (t && !/full volume|print cover|print summary/i.test(t)) { title = t; authors = ''; } }
      else if (tag === 'h5') { const t = clean($i(el).text()); if (/written by/i.test(t)) authors = t.replace(/^written by\s*/i, '').replace(/\s*Pages?\s+\d.*$/i, ''); }
      else if (tag === 'a') {
        const h = $i(el).attr('href') || '';
        if (/\/art[^/]*\.pdf$/i.test(h) && title) {
          const u = abs(h, src.base + '/');
          out.push({ t: title, a: authors, y: yearOf(h) || yearOf(iu), u });
          title = '';
        }
      }
    });
  }
  return out;
};

const listIasi = async (src) => {
  const out = [];
  for (let y = 2005; y <= YEAR; y++) {
    const pages = new Set([src.base + 'arhiva.php?an=' + y]);
    let $;
    try { $ = await page(src.base + 'arhiva.php?an=' + y); } catch (e) { continue; }
    $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (new RegExp('an=' + y + '.*numar=').test(h)) pages.add(abs(h, src.base)); });
    for (const pu of pages) {
      let $p;
      try { $p = pu.endsWith('an=' + y) ? $ : await page(pu); } catch (e) { continue; }
      $p('a').each((_, a) => {
        const h = $p(a).attr('href') || '';
        const t = clean($p(a).text());
        if (!/\.pdf$/i.test(h) || !/^\d+\.\s/.test(t)) return;
        const body = t.replace(/^\d+\.\s*/, '');
        const k = body.indexOf(' - ');
        out.push({ t: k > 0 ? body.slice(k + 3) : body, a: k > 0 ? body.slice(0, k) : '', y, u: abs(h, src.base) });
      });
    }
  }
  return out;
};

const listIcdp = async (src) => {
  const out = [];
  for (let y = 2008; y <= YEAR + 1; y++) {
    let $;
    try { $ = await page(src.base + '?target=content&year=' + y); } catch (e) { continue; }
    $('a').each((_, a) => {
      const h = $(a).attr('href') || '';
      const t = clean($(a).text());
      if (/\.pdf$/i.test(h) && /^\d+\.\s/.test(t)) out.push({ t: t.replace(/^\d+\.\s*/, ''), a: '', y: yearOf(h) || y, u: abs(h, src.base) });
    });
  }
  return out;
};

const listOjs = async (src) => {
  const out = [];
  const issues = new Set();
  for (let p = 1; p <= 30; p++) {
    let $;
    try { $ = await page(src.base + '/issue/archive' + (p > 1 ? '/' + p : '')); } catch (e) { break; }
    const before = issues.size;
    $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/\/issue\/view\/[^/?#]+\/?$/.test(h)) issues.add(abs(h, src.base + '/')); });
    if (issues.size === before) break;
  }
  for (const iu of issues) {
    let $i;
    try { $i = await page(iu); } catch (e) { continue; }
    const issueYear = yearOf(clean($i('h1, h2, .page_title, title').first().text()));
    const arts = new Set();
    $i('a').each((_, a) => { const h = $i(a).attr('href') || ''; if (/\/article\/view\/[^/?#]+\/?$/.test(h)) arts.add(abs(h, src.base + '/')); });
    for (const au of arts) {
      let $a;
      try { $a = await page(au); } catch (e) { continue; }
      const meta = (n) => $a('meta[name="' + n + '"]').map((_, m) => $a(m).attr('content')).get();
      let pdf = meta('citation_pdf_url')[0] || '';
      if (!pdf) {
        const id = au.match(/article\/view\/([^/?#]+)/)[1];
        $a('a').each((_, a) => {
          const h = $a(a).attr('href') || '';
          const m = h.match(new RegExp('article\\/(?:view|download)\\/' + id + '\\/(\\d+)'));
          if (m && !pdf && /pdf/i.test($a(a).text() + ' ' + ($a(a).attr('class') || ''))) pdf = abs(h, src.base + '/').replace('/article/view/', '/article/download/');
        });
      }
      const title = meta('citation_title')[0] || clean($a('h1.page_title, #articleTitle, .article-details h1, h1').first().text());
      const authors = meta('citation_author').join(', ') || clean($a('.authors .name, #authorString, .item.authors').first().text());
      const y = yearOf(meta('citation_date')[0] || meta('citation_publication_date')[0] || '') || issueYear;
      if (pdf && title) out.push({ t: clean(title), a: clean(authors), y, u: pdf });
    }
  }
  return out;
};

const listIasiAgro = async (src) => {
  const out = [];
  const $ = await page(src.base + 'index.php?lang=ro&pagina=pagini/arhiva.html');
  const issues = new Set([src.base + 'index.php?lang=ro&pagina=pagini/curent.html']);
  $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/pagini\/revista_\d{4}_\d+\.html/.test(h)) issues.add(abs(h, src.base)); });
  for (const iu of issues) {
    let $i;
    try { $i = await page(iu); } catch (e) { continue; }
    $i('a.stil_link_paper, a').each((_, a) => {
      const h = $i(a).attr('href') || '';
      if (!/\/paper\/[^/]+\.pdf$/i.test(h)) return;
      const box = $i(a).parent();
      const t = clean(box.find('.stil_titlu_articol').first().text());
      const raw = clean(box.text());
      const au = raw.includes(' - ') ? raw.slice(0, raw.indexOf(' - ')) : '';
      out.push({ t: t || raw.replace(/\[.*$/, ''), a: au, y: yearOf(h) || yearOf(iu), u: abs(h, src.base) });
    });
  }
  return out;
};

const listRjas = async (src) => {
  const out = [];
  let miss = 0;
  for (let id = 1; id <= 800 && miss < 15; id++) {
    let $;
    try { $ = await page(src.base + 'issue_detail/' + id); } catch (e) { miss++; continue; }
    const arts = $('article.issue-paper');
    if (!arts.length) { miss++; continue; }
    miss = 0;
    const y = yearOf(clean($('h1').first().text()));
    arts.each((_, el) => {
      const t = clean($(el).find('.paper_title').first().text());
      const a = clean($(el).find('.paper_authors').first().text());
      const h = $(el).find('a[href*="download/paper_version"]').first().attr('href');
      if (t && h && !/^cover$/i.test(t)) out.push({ t, a, y, u: abs(h, src.base) });
    });
  }
  return out;
};

const listOradea = async (src) => {
  const out = [];
  const vols = new Set();
  for (let start = 0; start <= 400; start += 10) {
    let $;
    try { $ = await page(src.base + 'index.php/more-categories/15-protectia-mediului-arhiva?start=' + start); } catch (e) { break; }
    const before = vols.size;
    $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/15-protectia-mediului-arhiva\/\d+-/.test(h)) vols.add(abs(h, src.base).split('?')[0]); });
    if (vols.size === before) break;
  }
  for (const vu of vols) {
    let $v;
    try { $v = await page(vu); } catch (e) { continue; }
    $v('a').each((_, a) => {
      const h = $v(a).attr('href') || '';
      if (!/\.pdf$/i.test(h) || /cover|contents|cuprins/i.test(h)) return;
      const t = clean($v(a).text());
      if (t.length < 15) return;
      const row = clean($v(a).closest('td').text());
      const au = row.endsWith(t) ? row.slice(0, row.length - t.length).trim() : '';
      out.push({ t, a: au, y: yearOf(h) || yearOf(vu), u: abs(h, src.base) });
    });
  }
  return out;
};

// autori și titlu în textul linkului: „AUTORI - Titlu” (cu cratimă sau linie)
const splitAT = (t) => { const m = t.match(/^(.*?)\s+[-–—]\s*(.+)$/); return m ? { a: m[1], t: m[2] } : { a: '', t }; };

const listJhfb = async (src) => {
  const out = [];
  const $ = await page(src.base + 'arhiva.html');
  const years = new Set([src.base + 'jhfb.html']);
  $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/^(jhfb\d*|cs\d+)\.html$/.test(h)) years.add(abs(h, src.base)); });
  const issues = new Set();
  for (const yu of years) {
    let $y;
    try { $y = await page(yu); } catch (e) { continue; }
    issues.add(yu);
    $y('a').each((_, a) => { const h = $y(a).attr('href') || ''; if (/lucrari.*\.html$/i.test(h)) issues.add(abs(h, yu)); });
  }
  for (const iu of issues) {
    let $i;
    try { $i = await page(iu); } catch (e) { continue; }
    $i('a').each((_, a) => {
      const h = $i(a).attr('href') || '';
      const t = clean($i(a).text());
      if (!/\.pdf$/i.test(h) || /cuprins|abstract|cover|coperta/i.test(h + ' ' + t) || t.length < 20) return;
      const x = splitAT(t);
      out.push({ t: x.t, a: x.a, y: yearOf(h) || yearOf(iu), u: abs(h, iu) });
    });
  }
  return out;
};

const listBulgaria = async (src) => {
  const out = [];
  for (let y = 2012; y <= YEAR; y++) {
    const f = String(y - 1994).padStart(2, '0');
    const yu = src.base + f + '/' + f + '.html';
    let $;
    try { $ = await page(yu); } catch (e) { continue; }
    $('a').each((_, a) => {
      const h = $(a).attr('href') || '';
      const t = clean($(a).text());
      if (/^\d\d-\d\d\.html$/.test(h) && t.length > 15) out.push({ t, a: '', y, u: abs(h.replace(/\.html$/, '.pdf'), yu) });
    });
  }
  return out;
};

const listRjpp = async (src) => {
  const out = [];
  const $ = await page(src.base + 'index.php/archive');
  const vols = new Set();
  $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/\/index\.php\/archive\/[^/]+$/.test(h)) vols.add(abs(h, src.base)); });
  for (const vu of vols) {
    let $v;
    try { $v = await page(vu); } catch (e) { continue; }
    let title = '', authors = '';
    $v('p').each((_, p) => {
      const st = clean($v(p).children('strong').first().text());
      const whole = clean($v(p).text());
      if (st && st === whole && st.length > 15 && !/^abstract/i.test(st)) { title = st; authors = ''; return; }
      const em = $v(p).find('em').first();
      if (title && !authors && em.length) authors = clean((em.html() || '').split(/<br\s*\/?>/i)[0].replace(/<[^>]+>/g, ''));
      $v(p).find('a').each((_, a) => {
        const h = $v(a).attr('href') || '';
        if (/\.pdf$/i.test(h) && title) { out.push({ t: title, a: authors, y: yearOf(h) || yearOf(vu), u: abs(h, src.base) }); title = ''; }
      });
    });
  }
  return out;
};

const listAfst = async (src) => {
  const out = [];
  const issues = new Set([src.base + 'current-issue/']);
  const $ = await page(src.base + 'issues/');
  $('a').each((_, a) => { const h = $(a).attr('href') || ''; if (/afst\.valahia\.ro\/annals-[^/]*\d{4}/.test(h)) issues.add(h); });
  for (const iu of issues) {
    let $i;
    try { $i = await page(iu); } catch (e) { continue; }
    $i('a').each((_, a) => {
      const h = $i(a).attr('href') || '';
      const t = clean($i(a).text());
      if (!/wp-content\/uploads\/.+\.pdf$/i.test(h) || t.length < 15 || /template|cover|contents?[_.]/i.test(h.split('/').pop())) return;
      const box = clean($i(a).closest('p, li, td').text());
      const au = box.startsWith(t) ? box.slice(t.length).trim() : '';
      out.push({ t, a: au, y: yearOf(iu) || yearOf(h), u: abs(h, src.base) });
    });
  }
  return out;
};

const LISTERS = { afst: listAfst, rjpp: listRjpp, jhfb: listJhfb, bulgaria: listBulgaria, usamv: listUsamv, iasi: listIasi, icdp: listIcdp, ojs: listOjs, iasiAgro: listIasiAgro, rjas: listRjas, oradea: listOradea };

// ---------- citirea PDF-urilor ----------
const pdfText = async (data) => {
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  const parts = [];
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
    const p = await doc.getPage(i);
    const c = await p.getTextContent();
    parts.push(c.items.map((x) => x.str + (x.hasEOL ? '\n' : ' ')).join(''));
  }
  await doc.destroy();
  return parts.join('\n\n');
};

// ---------- cache: ce s-a citit deja (doar titlu, link, cuvinte caracteristice) ----------
const cacheFile = (code) => path.join(DIR, 'cache', code + '.json.gz');
const loadCache = (code) => { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(cacheFile(code)))); } catch (e) { return { papers: {} }; } };
const saveCache = (code, c) => { fs.mkdirSync(path.join(DIR, 'cache'), { recursive: true }); fs.writeFileSync(cacheFile(code), zlib.gzipSync(JSON.stringify(c), { level: 9 })); };

const main = async () => {
  const report = { mode: MODE, started: new Date().toISOString(), sources: {} };
  const caches = {};
  const lists = {};
  // listele de lucrări se refac doar dacă au mai mult de 10 zile (la colectările de pe 15 și de la sfârșit de lună); între timp se citesc PDF-urile rămase
  for (const src of SOURCES) {
    caches[src.code] = loadCache(src.code);
    const c = caches[src.code];
    const fresh = c.list && c.list.length && Date.now() - (c.listedAt || 0) < 10 * 86400000;
    if (fresh) { lists[src.code] = c.list; console.log(src.code, c.list.length, 'lucrări (listă salvată)'); }
    else {
      try {
        lists[src.code] = await LISTERS[src.kind](src);
        const seen = new Set(); lists[src.code] = lists[src.code].filter((p) => p.u && !seen.has(p.u) && seen.add(p.u));
        if (lists[src.code].length) { c.list = lists[src.code]; c.listedAt = Date.now(); saveCache(src.code, c); }
        else if (c.list) lists[src.code] = c.list; // site căzut azi: rămâne lista veche
      } catch (e) { lists[src.code] = c.list || []; report.sources[src.code] = { error: String(e.message || e) }; }
    }
    const L = lists[src.code];
    const years = {};
    for (const p of L) years[p.y] = (years[p.y] || 0) + 1;
    report.sources[src.code] = { ...(report.sources[src.code] || {}), name: src.name, found: L.length, years, sample: L.slice(0, 3).concat(L.slice(-2)) };
    console.log(src.code, L.length, 'lucrări');
  }
  if (MODE === 'complet') {
    // lucrările necitite, amestecate între reviste, ca să lucreze mai multe site-uri deodată
    const todo = [];
    for (const src of SOURCES) for (const p of lists[src.code]) {
      const c = caches[src.code].papers[p.u];
      if (!c || (c.err && c.err < 3)) todo.push({ src, p });
    }
    todo.sort((a, b) => (b.p.y - a.p.y) || (a.src.code < b.src.code ? -1 : 1));
    let done = 0, failed = 0, next = 0, lastCk = Date.now(), ckBusy = false;
    // la fiecare 40 de minute: salvează, refă indexul și îl publică, ca biblioteca să crească pe parcurs
    const checkpoint = () => {
      if (ckBusy || !process.env.GITHUB_ACTIONS) return;
      ckBusy = true;
      try {
        for (const s of SOURCES) saveCache(s.code, caches[s.code]);
        report.read = { done, failed, left: todo.length - next };
        buildIndex(caches, report);
        fs.writeFileSync(path.join(DIR, 'raport.json'), JSON.stringify(report, null, 1));
        execSync('git add biblioteca/raport.json biblioteca/cache biblioteca-index && (git diff --cached --quiet || (git commit -q -m "Biblioteca: actualizare automată (pe parcurs)" && git pull -q --rebase origin main && git push -q origin main))', { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
        console.log('salvat pe parcurs:', done, 'citite');
      } catch (e) { console.log('salvarea pe parcurs a eșuat:', e.message); }
      lastCk = Date.now(); ckBusy = false;
    };
    const worker = async () => {
      while (next < todo.length && Date.now() - T0 < BUDGET_MS) {
        const { src, p } = todo[next++];
        const store = caches[src.code].papers;
        try {
          const data = await get(p.u, true);
          if (data.length > 40 * 1024 * 1024) throw new Error('prea mare');
          const text = await pdfText(data);
          const tm = Eng.terms(text);
          const words = Eng.tokenize(text).length;
          if (words < 300) throw new Error('fără text (scanat?)');
          const top = [...tm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200);
          store[p.u] = { t: p.t, a: p.a, y: p.y, n: words, k: top };
          done++;
        } catch (e) {
          store[p.u] = { t: p.t, a: p.a, y: p.y, err: ((store[p.u] && store[p.u].err) || 0) + 1, why: String(e.message || e).slice(0, 80) };
          failed++;
        }
        if ((done + failed) % 50 === 0) { console.log('citite', done, 'eșuate', failed, 'din', todo.length); for (const s of SOURCES) saveCache(s.code, caches[s.code]); }
        if (Date.now() - lastCk > 40 * 60000) checkpoint();
      }
    };
    await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    report.read = { done, failed, left: todo.length - next };
    for (const s of SOURCES) saveCache(s.code, caches[s.code]);
    buildIndex(caches, report);
  }
  report.finished = new Date().toISOString();
  fs.writeFileSync(path.join(DIR, 'raport.json'), JSON.stringify(report, null, 1));
};

// ---------- indexul pentru aplicație ----------
const buildIndex = (caches, report) => {
  const docs = [];
  for (const src of SOURCES) for (const [u, c] of Object.entries(caches[src.code].papers)) if (c.k) docs.push({ ...c, u, j: src.code });
  docs.sort((a, b) => (b.y - a.y) || (a.u < b.u ? -1 : 1));
  const N = docs.length;
  const df = new Map();
  for (const d of docs) for (const [s] of d.k) df.set(s, (df.get(s) || 0) + 1);
  const post = new Map();
  docs.forEach((d, i) => {
    // cele mai caracteristice 60 de cuvinte ale lucrării (frecvente în ea, rare în celelalte)
    const top = d.k.map(([s, n]) => [s, n * Math.log(N / df.get(s))]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 60);
    for (const [s] of top) { if (!post.has(s)) post.set(s, []); post.get(s).push(i); }
  });
  const terms = [...post.keys()].sort();
  const enc = (ids) => { let prev = 0; return ids.map((x) => { const d = (x - prev).toString(36); prev = x; return d; }).join('.'); };
  const index = {
    v: 1,
    built: new Date().toISOString().slice(0, 10),
    journals: Object.fromEntries(SOURCES.map((s) => [s.code, s.name])),
    docs: docs.map((d) => [d.t, d.a, d.y, d.j, d.u]),
    terms,
    post: terms.map((s) => enc(post.get(s))),
  };
  fs.mkdirSync(path.join(ROOT, 'biblioteca-index'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'biblioteca-index', 'index.json'), JSON.stringify(index));
  report.index = { docs: N, terms: terms.length, bytes: fs.statSync(path.join(ROOT, 'biblioteca-index', 'index.json')).size, perJournal: Object.fromEntries(SOURCES.map((s) => [s.code, docs.filter((d) => d.j === s.code).length])) };
};

main().catch((e) => { console.error(e); process.exit(1); });
