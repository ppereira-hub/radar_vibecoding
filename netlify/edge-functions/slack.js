/*
  Netlify Edge Function: /api/slack

  É o "intermediário" entre o Radar (no browser) e a API do Slack.
  - O token do bot só existe no Netlify, na variável SLACK_BOT_TOKEN. Nunca sai daqui.
  - O browser pede:
      GET /api/slack                          → lista os canais onde o bot foi adicionado
      GET /api/slack?channel=C123&days=30     → mensagens desse canal nos últimos N dias
      GET /api/slack?channel=C123&since=1765550000 → só as mensagens depois dessa data (leitura agendada)
  - Só lê. Não escreve nada no Slack.

  Permissões que a app do Slack precisa (Bot Token Scopes):
  channels:read (ver os canais) e channels:history (ler as mensagens).
*/

const API = 'https://slack.com/api';
const MAX_PAGES = 5;      // 5 × 200 = até 1000 mensagens por pedido
const PAGE_SIZE = 200;

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// Chama um método da API do Slack. O Slack responde sempre 200, com ok:false quando há erro.
async function slack(token, method, params = {}) {
  const url = `${API}/${method}?${new URLSearchParams(params)}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 429) throw Object.assign(new Error('ratelimited'), { slack: 'ratelimited' });
  const data = await r.json();
  if (!data.ok) throw Object.assign(new Error(data.error || 'erro'), { slack: data.error, needed: data.needed });
  return data;
}

// Traduz os erros mais comuns do Slack para algo que a Patrícia percebe
function explain(e) {
  switch (e.slack) {
    case 'invalid_auth':
    case 'not_authed':
    case 'token_revoked':
    case 'account_inactive':
      return 'O token do Slack não é válido. Confirma o SLACK_BOT_TOKEN no Netlify (começa por xoxb-).';
    case 'missing_scope':
      return `Falta uma permissão à app do Slack${e.needed ? ` (${e.needed})` : ''}. Adiciona-a em OAuth & Permissions e reinstala a app.`;
    case 'not_in_channel':
      return 'O bot não está neste canal. No Slack, escreve /invite @nome-da-app dentro do canal.';
    case 'channel_not_found':
      return 'Canal não encontrado. Confirma que o bot foi adicionado a esse canal.';
    case 'ratelimited':
      return 'O Slack pediu para esperar um pouco. Tenta outra vez daqui a um minuto.';
    default:
      return `Não foi possível ler o Slack agora. Tenta outra vez daqui a pouco. (Detalhe técnico: ${e.slack || e.message})`;
  }
}

// Converte a formatação do Slack em texto simples:
// <https://x.pt|texto> → texto · <https://x.pt> → https://x.pt · <@U123> → @utilizador · <#C1|geral> → #geral
function cleanText(t) {
  return String(t || '')
    .replace(/<@[A-Z0-9]+(\|([^>]+))?>/g, (m, _, name) => '@' + (name || 'utilizador'))
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, '#$1')
    .replace(/<!(here|channel|everyone)>/g, '@$1')
    .replace(/<!subteam\^[A-Z0-9]+(\|([^>]+))?>/g, (m, _, name) => name || '@equipa')
    .replace(/<([^|>]+)\|([^>]+)>/g, '$2')
    .replace(/<([^>]+)>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .trim();
}

// Mensagens que não são comentários (entradas no canal, mudanças de tópico, etc.)
const SKIP_SUBTYPES = new Set(['channel_join', 'channel_leave', 'channel_topic', 'channel_purpose', 'channel_name',
  'channel_archive', 'channel_unarchive', 'pinned_item', 'unpinned_item', 'bot_add', 'bot_remove', 'tombstone']);

export default async (request) => {
  if (request.method !== 'GET') return reply(405, { error: 'Pedido inválido.' });

  const token = Netlify.env.get('SLACK_BOT_TOKEN');
  if (!token) return reply(500, { error: 'O Slack ainda não está configurado: falta a variável SLACK_BOT_TOKEN no Netlify.' });

  const q = new URL(request.url).searchParams;
  const channel = (q.get('channel') || '').trim();

  try {
    // 1. Sem canal: devolve os canais públicos onde o bot está
    if (!channel) {
      const channels = [];
      let cursor = '';
      for (let i = 0; i < MAX_PAGES; i++) {
        const d = await slack(token, 'conversations.list', { types: 'public_channel', exclude_archived: 'true', limit: '200', ...(cursor && { cursor }) });
        (d.channels || []).filter(c => c.is_member).forEach(c => channels.push({ id: c.id, name: c.name }));
        cursor = d.response_metadata && d.response_metadata.next_cursor;
        if (!cursor) break;
      }
      channels.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
      return reply(200, { channels });
    }

    // 2. Com canal: lê as mensagens do período pedido
    if (!/^[A-Z0-9]+$/.test(channel)) return reply(400, { error: 'Canal inválido.' });
    const days = Math.min(365, Math.max(1, parseInt(q.get('days'), 10) || 30));
    const nowSec = Math.floor(Date.now() / 1000);
    const since = parseFloat(q.get('since'));
    // "since" (segundos desde 1970) é usado pela leitura agendada; no máximo 1 ano para trás
    const oldest = String(Number.isFinite(since) && since > 0 ? Math.max(since, nowSec - 365 * 86400) : nowSec - days * 86400);

    // O endereço do workspace serve para criar o link de cada mensagem
    const auth = await slack(token, 'auth.test');
    const base = (auth.url || '').replace(/\/$/, '');

    const messages = [];
    let cursor = '', more = false;
    for (let i = 0; i < MAX_PAGES; i++) {
      const d = await slack(token, 'conversations.history', { channel, oldest, limit: String(PAGE_SIZE), ...(cursor && { cursor }) });
      for (const m of d.messages || []) {
        if (m.type !== 'message' || SKIP_SUBTYPES.has(m.subtype)) continue;
        const text = cleanText(m.text);
        if (!text) continue;
        messages.push({ text, ts: Number(m.ts), link: base ? `${base}/archives/${channel}/p${m.ts.replace('.', '')}` : '' });
      }
      cursor = d.response_metadata && d.response_metadata.next_cursor;
      more = !!cursor;
      if (!cursor) break;
    }
    messages.sort((a, b) => a.ts - b.ts);  // mais antigas primeiro
    // fetchedAt = hora do servidor desta leitura; o Radar guarda-a para a próxima leitura agendada começar aqui
    return reply(200, { messages, truncated: more, fetchedAt: nowSec });
  } catch (e) {
    return reply(502, { error: explain(e) });
  }
};

export const config = { path: '/api/slack' };
