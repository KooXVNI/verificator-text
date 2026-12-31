const Eng = (() => {
  // Normalizare care păstrează lungimea: litere mici, fără diacritice (ș/ş/s, ț/ţ/t, ă/a ...)
  const normKeep = (text) => {
    let o = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      let l = c.toLowerCase();
      if (l.length !== 1) l = c;
      const d = l.normalize('NFD');
      let b = d.length ? d[0] : l;
      if (b === '’' || b === 'ʼ') b = "'";
      o += b;
    }
    return o;
  };

  const tokenize = (text) => {
    const n = normKeep(text);
    const re = /[\p{L}\p{N}]+(?:(?:['\-]|(?<=\d)[.,](?=\d))[\p{L}\p{N}]+)*/gu;
    const t = [];
    let m;
    while ((m = re.exec(n))) t.push({ w: m[0], s: m.index, e: m.index + m[0].length });
    return t;
  };

  const ABBR = new Set(['al', 'nr', 'ex', 'fig', 'sp', 'spp', 'var', 'cca', 'cf', 'etc', 'vs', 'dr', 'prof', 'conf', 'lect', 'ing', 'pag', 'p', 'pp', 'vol', 'ed', 'eds', 'tab', 'resp', 'aprox', 'max', 'min', 'subsp', 'cv', 'mill', 'l', 'e.g', 'i.e', 'st', 'mr', 'mrs']);

  // Fraze: limitele dintre tokeni, după . ! ? urmate de spațiu, sau paragraf gol
  const sentences = (text, T) => {
    const out = [];
    let a = 0;
    for (let i = 0; i < T.length; i++) {
      const last = i === T.length - 1;
      let br = last;
      if (!last) {
        const gap = text.slice(T[i].e, T[i + 1].s);
        if (/\n[ \t]*\n/.test(gap)) br = true;
        else if (/\n/.test(gap) && !/[,;:\-–]\s*$/.test(gap)) {
          // rând scurt fără punctuație finală urmat de majusculă = titlu
          const ls = text.lastIndexOf('\n', T[i].s) + 1;
          const nx = text.slice(T[i + 1].s, T[i + 1].s + 1);
          br = T[i].e - ls <= 80 && nx !== nx.toLowerCase() && !/[,;:]/.test(gap);
        }
        else if (/^[)\]"”»']*[.!?]/.test(gap) && /\s/.test(gap)) {
          const w = T[i].w;
          const abbr = gap[0] === '.' && (ABBR.has(w) || (w.length === 1 && /[,;]/.test(gap)));
          br = !abbr;
        }
      }
      if (br) {
        out.push({ a, b: i + 1, s: T[a].s, e: T[i].e });
        a = i + 1;
      }
    }
    return out;
  };

  const quoteSpans = (text) => {
    const sp = [];
    const re = /„[^”“"\n]{1,3000}[”“"]|“[^”\n]{1,3000}”|"[^"\n]{1,3000}"|«[^»\n]{1,3000}»/g;
    let m;
    while ((m = re.exec(text))) sp.push([m.index, m.index + m[0].length]);
    return sp;
  };

  const bibStart = (text) => {
    const n = normKeep(text);
    const re = /^[ \t]*(?:\d+\.?[ \t]*)?(?:bibliografie(?: selectiva)?|referinte(?: bibliografice)?|references|literature cited|bibliography|literatura(?: citata)?)[ \t]*:?[ \t]*$/gim;
    let m, last = -1;
    while ((m = re.exec(n))) if (m.index > n.length * 0.2) last = m.index;
    return last;
  };

  // Tokeni excluși (citate între ghilimele, bibliografie)
  const maskFor = (text, T, opt) => {
    const mask = new Uint8Array(T.length);
    if (opt.quotes) {
      const sp = quoteSpans(text);
      let k = 0;
      for (let i = 0; i < T.length; i++) {
        while (k < sp.length && sp[k][1] <= T[i].s) k++;
        if (k < sp.length && T[i].s >= sp[k][0] && T[i].e <= sp[k][1]) mask[i] = 1;
      }
    }
    if (opt.bib) {
      const b = bibStart(text);
      if (b >= 0) for (let i = 0; i < T.length; i++) if (T[i].s >= b) mask[i] = 1;
    }
    return mask;
  };

  // Fragmente identice maxime de cel puțin N cuvinte între text (T) și sursă (S)
  const exact = (T, S, N, mask) => {
    const tw = T.map((x, i) => (mask && mask[i] ? '\u0000' + i : x.w));
    const sw = S.map((x) => x.w);
    const idx = new Map();
    for (let j = 0; j + N <= sw.length; j++) {
      const k = sw.slice(j, j + N).join(' ');
      let a = idx.get(k);
      if (!a) idx.set(k, (a = []));
      if (a.length < 64) a.push(j);
    }
    const fr = [];
    let end = -1;
    for (let i = 0; i + N <= tw.length; i++) {
      if (i + N <= end) continue;
      const a = idx.get(tw.slice(i, i + N).join(' '));
      if (!a) continue;
      let best = 0, bj = -1;
      for (const j of a) {
        let L = N;
        while (i + L < tw.length && j + L < sw.length && tw[i + L] === sw[j + L]) L++;
        if (L > best) { best = L; bj = j; }
      }
      if (i + best > end) { fr.push({ i, j: bj, len: best }); end = i + best; }
    }
    return fr;
  };

  const STOP = new Set(('a ai al ale alt alta altor am ar are as asa asta aceasta acest aceste acestea acestei acestor acesta acel acea acei acele acolo acum adica ai aia aici al ale alte am ar are as au avea aveau avut ca cand care cat cate catre ce cea cei cel cele ceva chiar cu cum da daca dar de deci decat deja desi despre din dintre doar dupa e ea ei el ele era erau este eu fara fata fi fie fiecare fost fosti iar ii il in inca insa intr intre intr-un intr-o isi la le li lor lui mai mult multe multi ne ni nici noi nu o ori pe pentru prin putea sa sau se si spre sub sunt tot toate toti tu un una unei unele uneia unor unui unul va vor ' +
    'the and of to in is are was were be been being a an that this these those with for on as by at from or not but it its which who whom whose than then there their they them we our you your he she his her has have had do does did can could may might must shall should will would also such into over under between within about after before during while both each other some any all more most no nor only own same so too very').split(' '));

  const stem = (w) => (w.length > 6 ? w.slice(0, 6) : w);
  const content = (T, a, b) => {
    const s = new Set();
    for (let i = a; i < b; i++) {
      const w = T[i].w;
      if (w.length < 3 || STOP.has(w)) continue;
      s.add(stem(w));
    }
    return s;
  };

  const bigrams = (T, a, b) => {
    const s = new Set();
    for (let i = a; i < b - 1; i++) {
      const x = T[i].w, y = T[i + 1].w;
      if (STOP.has(x) && STOP.has(y)) continue;
      s.add(stem(x) + ' ' + stem(y));
    }
    return s;
  };

  // Fraze apropiate (parafrazare cu aceleași cuvinte de conținut), coeficient Dice
  const near = (txt, T, sources, opt, covered) => {
    const ST = sentences(txt, T);
    const inv = new Map();
    const srcS = [];
    sources.forEach((src, si) => {
      sentences(src.text, src.T).forEach((sn) => {
        if (sn.b - sn.a < 6) return;
        const set = content(src.T, sn.a, sn.b);
        if (set.size < 4) return;
        const id = srcS.length;
        srcS.push({ si, sn, n: set.size });
        for (const w of set) { let l = inv.get(w); if (!l) inv.set(w, (l = [])); l.push(id); }
      });
    });
    const res = [];
    for (const sn of ST) {
      const len = sn.b - sn.a;
      if (len < 8) continue;
      let cov = 0, msk = 0;
      for (let i = sn.a; i < sn.b; i++) { if (covered[i]) cov++; if (opt.mask[i]) msk++; }
      if (msk > len / 2) continue;
      if (cov / len >= 0.6) continue;
      const A = content(T, sn.a, sn.b);
      if (A.size < 5) continue;
      const cnt = new Map();
      for (const w of A) { const l = inv.get(w); if (l) for (const id of l) cnt.set(id, (cnt.get(id) || 0) + 1); }
      const cand = [];
      for (const [id, c] of cnt) {
        if (c < 5) continue;
        const d = (2 * c) / (A.size + srcS[id].n);
        if (d >= opt.thr) cand.push({ id, d, c });
      }
      cand.sort((x, y) => y.d - x.d);
      // pe lângă cuvinte comune, cere cel puțin 3 perechi de cuvinte consecutive comune
      // (altfel e doar același vocabular de domeniu, nu parafrazare)
      const BA = bigrams(T, sn.a, sn.b);
      let best = null;
      for (const c of cand.slice(0, 20)) {
        const o = srcS[c.id];
        const BB = bigrams(sources[o.si].T, o.sn.a, o.sn.b);
        let k = 0;
        for (const b of BA) if (BB.has(b)) k++;
        if (k >= 3) { best = c; break; }
      }
      if (best) {
        const o = srcS[best.id];
        res.push({ sn, si: o.si, ssn: o.sn, d: best.d, c: best.c });
      }
    }
    return res;
  };

  // Analiza completă de similitudine
  const similarity = (text, sources, opt) => {
    const T = tokenize(text);
    const mask = maskFor(text, T, opt);
    const total = T.length - mask.reduce((a, b) => a + b, 0);
    const owner = new Int16Array(T.length).fill(-1);
    const long = new Uint8Array(T.length);
    const per = [];
    const frags = [];
    sources.forEach((src, si) => {
      src.T = src.T || tokenize(src.text);
      const fr = exact(T, src.T, opt.N, mask);
      const cov = new Uint8Array(T.length);
      for (const f of fr) {
        for (let k = f.i; k < f.i + f.len; k++) {
          cov[k] = 1;
          if (owner[k] < 0) owner[k] = si;
          if (f.len >= 25) long[k] = 1;
        }
        frags.push({ ...f, si });
      }
      per.push(cov.reduce((a, b) => a + b, 0));
    });
    const covered = Uint8Array.from(owner, (o) => (o >= 0 ? 1 : 0));
    const nCov = covered.reduce((a, b) => a + b, 0);
    const nLong = long.reduce((a, b) => a + b, 0);
    const nr = near(text, T, sources, { thr: opt.thr, mask }, covered);
    frags.sort((a, b) => b.len - a.len);
    return { T, mask, total, owner, per, frags, near: nr, cov: total ? nCov / total : 0, long: total ? nLong / total : 0, nCov, nLong };
  };

  // ---------- Litere înlocuite și caractere invizibile ----------
  // Litere din alte alfabete care arată la fel ca literele latine
  const LOOK = new Map(Object.entries({
    а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', һ: 'h', ԁ: 'd', ԛ: 'q', ԝ: 'w', ѵ: 'v', ӏ: 'l', ӑ: 'ă',
    А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S', Ԛ: 'Q', Ԝ: 'W', Һ: 'H', Ӑ: 'Ă',
    т: 't', м: 'm', к: 'k', н: 'h', в: 'b',
    ο: 'o', α: 'a', ν: 'v', ρ: 'p', υ: 'u', ι: 'i', κ: 'k', χ: 'x', γ: 'y', η: 'n', τ: 't', ϲ: 'c', ϳ: 'j',
    Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X', օ: 'o',
  }));
  const LAT = /\p{Script=Latin}/u;
  const GRL = /[αβγδεζηθικλμνξπρστυφχψω]/;
  const INVIS = '\\u200b\\u200c\\u200d\\u2060\\u180e\\ufeff\\u2061-\\u2064';
  const IN_WORD = new RegExp(`(?<=[\\p{L}\\p{M}])[${INVIS}]+(?=[\\p{L}\\p{M}])`, 'gu');

  // Întoarce textul curățat (fără litere false și fără caractere invizibile în cuvinte) și ce a găsit.
  const hidden = (raw) => {
    let nInv = 0;
    const inv = [];
    // cratima de despărțire în silabe (soft hyphen) e normală în documente: se scoate, dar nu se numără
    let t = raw.replace(/(?<=\p{L})\u00ad+(?=\p{L})/gu, '');
    t = t.replace(IN_WORD, (m) => { nInv += m.length; return ''; });
    if (nInv) {
      const re = new RegExp(`[\\p{L}\\p{M}]+(?:[${INVIS}]+[\\p{L}\\p{M}]+)+`, 'gu');
      for (const m of raw.replace(/\u00ad/g, '').matchAll(re)) inv.push(m[0].replace(new RegExp(`[${INVIS}]`, 'g'), ''));
    }
    const homo = [];
    let nLet = 0;
    let clean = t.replace(/[\p{L}\p{M}]+/gu, (w, at) => {
      if (!/[\u0370-\u03ff\u0400-\u052f\u0585]/.test(w)) return w;
      const cs = [...w];
      const nl = cs.filter((c) => LAT.test(c)).length;
      if (!nl) {
        // cuvânt întreg din litere false („сор”): doar între cuvinte latine, altfel e text chirilic sau grecesc adevărat
        if (cs.length < 3 || !cs.every((c) => LOOK.has(c) && !GRL.test(c))) return w;
        const near = t.slice(Math.max(0, at - 40), at) + ' ' + t.slice(at + w.length, at + w.length + 40);
        if (!/\p{Script=Latin}{2}/u.test(near) || /[\u0370-\u03ff\u0400-\u052f]{2}/.test(near)) return w;
      }
      const bad = [];
      const out = cs.map((c, i) => {
        if (LAT.test(c) || !LOOK.has(c)) return c;
        // litera grecească mică e firească la marginea unui simbol (αs, TNFα, ηmax); suspectă doar între litere latine
        if (GRL.test(c) && c !== 'ο' && !(i > 0 && i < cs.length - 1 && LAT.test(cs[i - 1]) && LAT.test(cs[i + 1]))) return c;
        bad.push(c);
        return LOOK.get(c);
      });
      if (!bad.length) return w;
      const c = out.join('');
      // sub 3 litere (pН, Кm) e aproape mereu tastatura: se corectează, dar nu se numără
      if (cs.length >= 3) { homo.push({ w: c, bad }); nLet += bad.length; }
      return c;
    });
    // text înlocuit masiv: se repară și cuvintele scurte făcute numai din litere false („а”, „ор”)
    if (homo.length >= 5) clean = clean.replace(/[\p{L}\p{M}]+/gu, (w) => ([...w].every((c) => LOOK.has(c) && !GRL.test(c)) ? [...w].map((c) => LOOK.get(c)).join('') : w));
    const words = tokenize(clean).length || 1;
    const n = homo.length + inv.length;
    // puține cuvinte = tastatură chirilică sau copiere din PDF/pagini web (apare și în lucrări scrise de oameni); multe = înlocuire intenționată
    return { clean, homo, nLet, inv, nInv, n, words, share: n / words, level: !n ? 0 : (n >= 5 && n / words >= 0.005 ? 2 : 1) };
  };

  // ---------- Tipare de scris AI ----------
  const lang = (T) => {
    const ro = new Set(['si', 'este', 'care', 'pentru', 'din', 'sunt', 'sau', 'mai', 'unei', 'lui', 'fost', 'acest', 'aceasta', 'cu', 'la']);
    const en = new Set(['the', 'and', 'of', 'to', 'is', 'that', 'with', 'for', 'are', 'this', 'was', 'were', 'which', 'by', 'on']);
    let r = 0, e = 0;
    for (const t of T) { if (ro.has(t.w)) r++; if (en.has(t.w)) e++; }
    return r >= e ? 'ro' : 'en';
  };

  const P = [
    { id: 'enw', l: 'en', lab: 'Cuvinte folosite excesiv de programele AI', why: 'Frecvența lor a crescut brusc în articolele științifice după apariția ChatGPT (Kobak et al.).',
      re: /\b(?:delv(?:e|es|ed|ing)|showcas(?:e|es|ed|ing)|underscor(?:e|es|ed|ing)|crucial(?:ly)?|pivotal|intricate|notably|comprehensive|meticulous(?:ly)?|realm|landscape|tapestry|testament)\b/g },
    { id: 'enp', l: 'en', lab: 'Formule tipice AI', why: 'Formule din lista Wikipedia „Signs of AI writing”.',
      re: /\b(?:plays? an? (?:vital|significant|crucial|key|pivotal|important|essential) role|stands? as a testament|a testament to|rich heritage|enduring legacy|it is (?:important|worth|crucial|essential) to (?:note|mention|highlight)|worth noting|in conclusion)\b/g },
    { id: 'ennot', l: 'en', lab: '„not only … but also”', why: 'Construcție de contrast pe care programele AI o repetă des.', re: /\bnot only\b[^.!?]{1,150}?\bbut also\b/g },
    { id: 'entr', l: 'en', lab: 'Tranziții la început de frază', why: 'Moreover / Furthermore / Additionally în serie dau ritm mecanic.', re: /(?:^|[.!?]\s+|\n\s*)(moreover|furthermore|additionally)\b/g, grp: 1 },
    { id: 'enpot', l: 'en', lab: '„potential” (abuz)', why: 'Cuvânt normal, dar programele AI îl pun peste tot; contează doar când apare des.', re: /\bpotential(?:ly)?\b/g, dens: 3 },
    { id: 'rop', l: 'ro', lab: 'Formule tipice AI', why: 'Echivalentele în română ale formulelor clișeu (din lista ta).',
      re: /\b(?:joaca un rol (?:crucial|esential|important|vital|cheie|semnificativ|fundamental)|este (?:important|esential) de (?:mentionat|subliniat|remarcat|notat)|in contextul actual|reprezinta o marturie|abordare (?:holistica|cuprinzatoare)|aprofundam|exploram|mai mult decat atat|in concluzie)\b/g },
    { id: 'ropeis', l: 'ro', lab: '„peisajul …” la figurat', why: 'Calc după „landscape” (peisajul agricol, științific …).', re: /\bpeisajul (?:agricol|stiintific|cercetarii|actual|economic|digital|educational|tehnologic)\b/g },
    { id: 'ronu', l: 'ro', lab: '„nu doar/numai … ci și”', why: 'Construcție de contrast pe care programele AI o repetă des.', re: /\bnu (?:doar|numai)\b[^.!?]{1,150}?\bci si\b/g },
    { id: 'rotr', l: 'ro', lab: 'Tranziții la început de frază', why: '„De asemenea”, „Mai mult”, „În plus” în serie dau ritm mecanic.', re: /(?:^|[.!?]\s+|\n\s*)(de asemenea|mai mult|in plus|totodata)\b/g, grp: 1 },
    { id: 'roq', l: 'ro', lab: 'Ghilimele drepte "…"', why: 'În română se folosesc „…”; ghilimelele drepte vin des din text generat sau tradus.', re: /"[^"\n]{1,300}"/g, raw: true },
    { id: 'dash', l: '*', lab: 'Linii de pauză (—)', why: 'Programele AI le folosesc des; contează doar când apar des.', re: /—/g, raw: true, dens: 3 },
    { id: 'emo', l: '*', lab: 'Emoji', why: 'Nu au ce căuta într-un text formal.', re: /\p{Extended_Pictographic}/gu, raw: true },
    { id: 'three', l: '*', lab: 'Enumerări de câte trei', why: 'Tiparul „A, B și C” repetat des. Semnal slab: apare firesc și în textele scrise de oameni.', re: /\b[\p{L}-]+, [\p{L}-]+,? (?:si|and) [\p{L}-]+\b/gu, dens: 4 },
  ];

  const titleCase = (text, lg) => {
    if (lg !== 'ro') return [];
    const hits = [];
    let pos = 0;
    for (const line of text.split('\n')) {
      const t = line.trim();
      const ws = t.split(/\s+/).filter((w) => /\p{L}/u.test(w));
      if (ws.length >= 3 && ws.length <= 12 && !/[.:;,!?]$/.test(t)) {
        const big = ws.filter((w) => w.replace(/[^\p{L}]/gu, '').length >= 4);
        if (big.length >= 3 && big.every((w) => /^[^\p{L}]*\p{Lu}/u.test(w)) && !big.every((w) => w === w.toUpperCase())) {
          const s = pos + line.indexOf(t);
          hits.push({ s, e: s + t.length });
        }
      }
      pos += line.length + 1;
    }
    return hits;
  };

  const ai = (full) => {
    const bs = bibStart(full);
    const text = bs >= 0 ? full.slice(0, bs) : full;
    const T = tokenize(text);
    const lg = lang(T);
    const n = normKeep(text);
    const words = T.length || 1;
    const out = [];
    for (const p of P) {
      if (p.l !== '*' && p.l !== lg) continue;
      const src = p.raw ? text : n;
      const re = new RegExp(p.re.source, p.re.flags);
      const hits = [];
      let m;
      while ((m = re.exec(src))) {
        if (p.grp) {
          const off = m.index + m[0].length - m[p.grp].length;
          hits.push({ s: off, e: off + m[p.grp].length });
        } else hits.push({ s: m.index, e: m.index + m[0].length });
        if (m[0].length === 0) re.lastIndex++;
      }
      const d = (hits.length / words) * 1000;
      out.push({ ...p, lim: p.dens || 0, hits, dens: d, flag: hits.length > 0 && (!p.dens || d > p.dens) });
    }
    const tc = titleCase(text, lg);
    out.push({ id: 'tc', lab: 'Titluri cu Majusculă La Fiecare Cuvânt', why: 'Stil englezesc; în română doar primul cuvânt și numele proprii au majusculă.', hits: tc, dens: (tc.length / words) * 1000, flag: tc.length > 0 });
    // doar frazele de text curgător: fără celule de tabel, titluri scurte, rânduri numerice
    const ST = sentences(text, T).filter((s) => {
      const n = s.b - s.a;
      if (n < 4) return false;
      let dig = 0;
      for (let i = s.a; i < s.b; i++) if (/^[\d.,]+$/.test(T[i].w)) dig++;
      return dig / n < 0.5 && /^[)\]"”»'%°]*[.!?]/.test(text.slice(s.e, s.e + 4));
    });
    const lens = ST.map((s) => s.b - s.a);
    const mean = lens.reduce((a, b) => a + b, 0) / (lens.length || 1);
    const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / (lens.length || 1));
    const num = ST.filter((s) => /\d/.test(text.slice(s.s, s.e))).length;
    const flagged = out.filter((o) => o.flag);
    const nh = flagged.reduce((a, o) => a + o.hits.length, 0);
    return { lg, words: T.length, prose: ST.length, items: out, lens, mean, sd, cv: mean ? sd / mean : 0, numShare: ST.length ? num / ST.length : 0, per1000: (nh / words) * 1000, nh };
  };

  const absText = (inv) => {
    if (!inv) return '';
    const a = [];
    for (const [w, ps] of Object.entries(inv)) for (const p of ps) a[p] = w;
    return a.filter((x) => x !== undefined).join(' ');
  };

  // Fraze reprezentative pentru căutare în literatură
  // Fraze de căutat: cuvinte-cheie (pentru surse apropiate) + o bucată exactă de 8 cuvinte (pentru copiere textuală)
  const isContent = (w) => w.length >= 4 && !STOP.has(w) && !/^[\d.,]+$/.test(w);
  // termenii caracteristici ai unui text (rădăcini de cuvinte de conținut, cu numărul de apariții): pentru biblioteca de reviste
  const terms = (text) => {
    const m = new Map();
    for (const t of tokenize(text)) if (isContent(t.w)) { const s = stem(t.w); m.set(s, (m.get(s) || 0) + 1); }
    return m;
  };
  const queries = (text, k) => {
    const T = tokenize(text);
    const mask = maskFor(text, T, { quotes: true, bib: true });
    const ST = sentences(text, T).filter((s) => {
      const n = s.b - s.a;
      if (n < 8 || mask[s.a]) return false;
      let dig = 0;
      for (let i = s.a; i < s.b; i++) if (/^[\d.,]+$/.test(T[i].w)) dig++;
      return dig / n < 0.4;
    });
    const scored = ST.map((s) => {
      const ws = [];
      for (let i = s.a; i < s.b && ws.length < 10; i++) if (isContent(T[i].w) && !ws.includes(T[i].w)) ws.push(T[i].w);
      // bucăți exacte de 8 cuvinte: toate, una după alta, pe toată fraza (ca amprentele n-gram ale detectoarelor)
      const win = (i) => text.slice(T[i].s, T[i + 7].e).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim();
      const good = (i) => { let c = 0; for (let j = i; j < i + 8; j++) if (isContent(T[j].w)) c++; return c >= 3; };
      const starts = [];
      for (let i = s.a; i + 8 <= s.b; i += 8) starts.push(i);
      if (starts.length && s.b - (starts[starts.length - 1] + 8) >= 4) starts.push(s.b - 8);
      const phrases = starts.filter(good).map(win);
      let best = -1, bi = s.a;
      for (let i = s.a; i + 8 <= s.b; i++) {
        let c = 0;
        for (let j = i; j < i + 8; j++) if (isContent(T[j].w)) c++;
        if (c > best) { best = c; bi = i; }
      }
      const phrase = best >= 3 ? win(bi) : '';
      return { s, q: ws.join(' '), n: ws.length, phrase, phrases };
    }).filter((x) => x.n >= 4);
    let pick = scored;
    if (k && k < scored.length) {
      const step = scored.length / k;
      pick = [];
      for (let i = 0; pick.length < k && Math.floor(i) < scored.length; i += step) pick.push(scored[Math.floor(i)]);
    }
    return pick.map((x) => ({ q: x.q, phrase: x.phrase, phrases: x.phrases, sentence: text.slice(x.s.s, x.s.e) }));
  };

  return { normKeep, tokenize, sentences, similarity, ai, absText, queries, quoteSpans, bibStart, terms, hidden };
})();
if (typeof module !== 'undefined') module.exports = Eng;
