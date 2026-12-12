/*
  Netlify Edge Function: /api/sheets

  Lê uma folha do Google Sheets publicada na Web como CSV e devolve-a ao Radar.
  É preciso este "intermediário" porque o Google não deixa o browser ler a folha
  diretamente a partir de outro site (CORS).
  - O browser pede: GET /api/sheets?url=https://docs.google.com/spreadsheets/d/e/…/pub?output=csv
  - Só aceita links de docs.google.com/spreadsheets/, para não servir de proxy para outros sites.
  - Não precisa de token: a folha tem de estar publicada na Web (ou partilhada com "qualquer pessoa com o link").
  - Só lê. Não escreve nada na folha.
*/

const MAX_BYTES = 5 * 1024 * 1024;   // 5 MB chegam para dezenas de milhares de respostas

function fail(status, error) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// Nome do ficheiro, para a lista de leituras programadas. Vem do <title> da página publicada.
// Se falhar, o Radar mostra um nome genérico.
async function sheetTitle(u) {
  try {
    const m = u.pathname.match(/^\/spreadsheets\/d\/(e\/)?([\w-]+)/);
    if (!m) return '';
    const page = m[1] ? `https://docs.google.com/spreadsheets/d/e/${m[2]}/pubhtml` : `https://docs.google.com/spreadsheets/d/${m[2]}/htmlview`;
    const r = await fetch(page, { redirect: 'follow' });
    if (!r.ok) return '';
    const html = (await r.text()).slice(0, 200000);
    const t = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
    const name = t.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\s+[-–—]\s+(Google (Drive|Sheets|Docs)|Folhas de cálculo do Google|Hojas de cálculo de Google)\s*$/i, '').trim();
    return /^(Google (Sheets|Drive)|Iniciar sessão|Sign-in|Sign in)/i.test(name) ? '' : name.slice(0, 120);
  } catch (e) { return ''; }
}

const NOT_PUBLIC = 'O Google não deixou ler a folha. Confirma que está publicada na Web como CSV (Ficheiro → Partilhar → Publicar na Web → Valores separados por vírgulas).';

export default async (request) => {
  const link = new URL(request.url).searchParams.get('url') || '';
  let u;
  try { u = new URL(link); } catch (e) { return fail(400, 'Falta o link da folha.'); }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com' || !/^\/spreadsheets\/d\//.test(u.pathname)) {
    return fail(400, 'O link tem de ser de uma folha do Google Sheets (começa por https://docs.google.com/spreadsheets/).');
  }

  const titleP = sheetTitle(u);   // em paralelo com o CSV
  let r;
  try {
    r = await fetch(u.toString(), { redirect: 'follow', headers: { Accept: 'text/csv,*/*' } });
  } catch (e) {
    return fail(502, 'Não foi possível chegar ao Google. Tenta outra vez daqui a pouco.');
  }
  if (r.status === 404) return fail(404, 'Folha não encontrada. Confirma o link (e se a folha ainda está publicada).');
  if (r.status === 401 || r.status === 403) return fail(403, NOT_PUBLIC);
  if (!r.ok) return fail(502, `O Google respondeu com o erro ${r.status}.`);

  // Se a folha não estiver publicada, o Google devolve uma página de login (HTML) em vez do CSV
  const type = r.headers.get('content-type') || '';
  if (type.includes('text/html')) return fail(403, NOT_PUBLIC);

  const text = await r.text();
  if (text.length > MAX_BYTES) return fail(413, 'A folha é demasiado grande (mais de 5 MB). Publica só a folha ou as colunas com os comentários.');

  const title = await titleP;
  return new Response(text, {
    status: 200,
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'X-Sheet-Title': encodeURIComponent(title) }
  });
};

export const config = { path: '/api/sheets' };
