// Intermediar CORE pentru Verificator de text (Cloudflare Worker)
// Cheia CORE se pune în Settings → Variables and Secrets, ca Secret, cu numele CORE_KEY.
const ORIGIN = 'https://kooxvni.github.io';

export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    if (req.method !== 'GET') return new Response('Doar GET', { status: 405, headers: cors });
    if (req.headers.get('Origin') !== ORIGIN) return new Response('Interzis', { status: 403, headers: cors });

    const u = new URL(req.url);
    let target;
    if (u.pathname === '/search') {
      const q = u.searchParams.get('q') || '';
      const limit = Math.min(10, parseInt(u.searchParams.get('limit') || '5', 10) || 5);
      if (!q || q.length > 500) return new Response('Cerere greșită', { status: 400, headers: cors });
      target = 'https://api.core.ac.uk/v3/search/works?' + new URLSearchParams({ q, limit: String(limit), apiKey: env.CORE_KEY });
    } else if (u.pathname === '/pdf') {
      const id = u.searchParams.get('id') || '';
      if (!/^\d{1,12}$/.test(id)) return new Response('Id greșit', { status: 400, headers: cors });
      target = 'https://core.ac.uk/download/' + id + '.pdf';
    } else {
      return new Response('Nu există', { status: 404, headers: cors });
    }

    const r = await fetch(target);
    const h = new Headers(cors);
    h.set('Content-Type', r.headers.get('Content-Type') || 'application/octet-stream');
    return new Response(r.body, { status: r.status, headers: h });
  },
};
