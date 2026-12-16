// Intermediar pentru Verificator de text (Cloudflare Worker)
// În Settings → Variables and Secrets:
//   CORE_KEY = cheia CORE (obligatorie pentru CORE)
//   S2_KEY   = cheia Semantic Scholar (opțională; fără ea, Semantic Scholar refuză des cererile)
const ORIGIN = 'https://kooxvni.github.io';
const UA = 'VerificatorText/1.0 (https://github.com/KooXVNI/verificator-text)';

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
      default:
        return bad('Nu există', 404);
    }

    const r = await fetch(target, { headers });
    const h = new Headers(cors);
    h.set('Content-Type', r.headers.get('Content-Type') || 'application/octet-stream');
    return new Response(r.body, { status: r.status, headers: h });
  },
};
