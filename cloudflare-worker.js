// Intermediar pentru Verificator de text (Cloudflare Worker)
// În Settings → Variables and Secrets:
//   CORE_KEY = cheia CORE (obligatorie pentru CORE)
//   S2_KEY   = cheia Semantic Scholar (opțională; fără ea, Semantic Scholar refuză des cererile)
const ORIGIN = 'https://kooxvni.github.io';
const UA = 'VerificatorText/1.0 (https://github.com/KooXVNI/verificator-text)';
// baze de date deschise, întrebate prin /api?u=...
const API_HOSTS = new Set(['api.crossref.org', 'doaj.org', 'zenodo.org', 'api.archives-ouvertes.fr', 'export.arxiv.org', 'api.unpaywall.org', 'api.openaire.eu']);
const MAX_FILE = 30 * 1024 * 1024;

export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Vary': 'Origin' };
    const bad = (msg, status) => new Response(msg, { status, headers: cors });
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    if (req.method !== 'GET') return bad('Doar GET', 405);
    if (req.headers.get('Origin') !== ORIGIN) return bad('Interzis', 403);

    const u = new URL(req.url);
    const p = u.searchParams;
    const q = p.get('q') || '';
    const limit = String(Math.min(10, parseInt(p.get('limit') || '5', 10) || 5));
    const badQ = !q || q.length > 500;
    let target;
    const headers = { 'User-Agent': UA };
    let fileMode = false;

    switch (u.pathname) {
      case '/search': // CORE
        if (badQ) return bad('Cerere greșită', 400);
        target = 'https://api.core.ac.uk/v3/search/works?' + new URLSearchParams({ q, limit, apiKey: env.CORE_KEY || '' });
        break;
      case '/pdf': { // CORE, PDF după număr
        const id = p.get('id') || '';
        if (!/^\d{1,12}$/.test(id)) return bad('Id greșit', 400);
        target = 'https://core.ac.uk/download/' + id + '.pdf';
        break;
      }
      case '/epmc/search': // Europe PMC
        if (badQ) return bad('Cerere greșită', 400);
        target = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + new URLSearchParams({ query: q, format: 'json', resultType: 'core', pageSize: limit });
        break;
      case '/epmc/fulltext': { // Europe PMC, text integral open access
        const id = p.get('id') || '';
        if (!/^PMC\d{1,10}$/.test(id)) return bad('Id greșit', 400);
        target = 'https://www.ebi.ac.uk/europepmc/webservices/rest/' + id + '/fullTextXML';
        break;
      }
      case '/s2/snippet': // Semantic Scholar, fragmente de text
        if (badQ) return bad('Cerere greșită', 400);
        target = 'https://api.semanticscholar.org/graph/v1/snippet/search?' + new URLSearchParams({ query: q, limit });
        if (env.S2_KEY) headers['x-api-key'] = env.S2_KEY;
        break;
      case '/api': { // Crossref, DOAJ, Zenodo, HAL, arXiv, Unpaywall, OpenAIRE
        let t;
        try { t = new URL(p.get('u') || ''); } catch (e) { return bad('Adresă greșită', 400); }
        if (t.protocol !== 'https:' || !API_HOSTS.has(t.hostname)) return bad('Bază de date nepermisă', 400);
        target = t.toString();
        break;
      }
      case '/file': { // text integral open access (PDF sau pagină HTML) de la adresa dată de baza de date
        let t;
        try { t = new URL(p.get('u') || ''); } catch (e) { return bad('Adresă greșită', 400); }
        if (t.protocol !== 'https:' && t.protocol !== 'http:') return bad('Adresă greșită', 400);
        target = t.toString();
        fileMode = true;
        break;
      }
      default:
        return bad('Nu există', 404);
    }

    const r = await fetch(target, { headers, redirect: 'follow' });
    const type = r.headers.get('Content-Type') || 'application/octet-stream';
    if (fileMode) {
      if (!/pdf|html|xml|text\/plain/i.test(type)) return bad('Fișier nepermis', 415);
      const len = parseInt(r.headers.get('Content-Length') || '0', 10);
      if (len > MAX_FILE) return bad('Fișier prea mare', 413);
    }
    const h = new Headers(cors);
    h.set('Content-Type', type);
    // limitele de cereri ale bazei de date ajung la aplicație, ca să știe cât să aștepte
    const lim = [];
    for (const [k, v] of r.headers) if (/^(x-ratelimit|retry-after)/i.test(k)) { h.set(k, v); lim.push(k); }
    if (lim.length) h.set('Access-Control-Expose-Headers', lim.join(', '));
    return new Response(r.body, { status: r.status, headers: h });
  },
};
