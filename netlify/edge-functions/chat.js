/*
  Netlify Edge Function: /api/chat

  Porquê uma Edge Function: as Netlify Functions normais são cortadas aos
  10 segundos e o Gemini às vezes demora mais. Uma Edge Function pode ficar
  à espera da resposta até cerca de 40 segundos.

  É o "intermediário" entre o Radar (no browser) e a API do Gemini (Google).
  - O browser envia os comentários por agrupar e os problemas que já existem.
  - Esta função junta a API key (que só existe no Netlify, em GEMINI_API_KEY)
    e pergunta ao modelo como agrupar os comentários.
  - Devolve ao browser só as sugestões. A key nunca sai daqui.

  As instruções para a IA ficam aqui (e não no browser) para ninguém
  conseguir usar esta função como uma "ChatGPT grátis" com a tua key.
*/

// Modelos a experimentar, por ordem: primeiro os "Flash-Lite", os mais rápidos.
// Se nenhum existir para a key, a função pergunta à Google que modelos "flash" a key pode usar.
// Pode ser fixado sem mexer no código com a variável GEMINI_MODEL no Netlify.
const MODELS = [Netlify.env.get('GEMINI_MODEL'), 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash-lite',
  'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(Boolean);

// Memória enquanto a função está "acordada": o modelo que funcionou e se aceita desligar o raciocínio.
// Assim os pedidos seguintes vão direto ao modelo certo, sem tentativas.
let knownModel = null;
const variantFor = new Map();   // modelo → que versão do pedido ele aceita (ver VARIANTS)

// Versões do pedido, da mais rápida para a mais simples. Alguns modelos recusam certas opções
// com "erro 400"; nesse caso a função tenta a versão seguinte e lembra-se da que funcionou.
const VARIANTS = [
  { thinking: true, schema: true },    // raciocínio desligado + formato JSON exato
  { thinking: false, schema: true },   // sem a opção de raciocínio
  { thinking: false, schema: false }   // só "responde em JSON"
];
const API = 'https://generativelanguage.googleapis.com/v1beta';

// Cancela um pedido que demore mais do que ms milissegundos
function timeoutSignal(ms) {
  const c = new AbortController();
  setTimeout(() => c.abort(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), Math.max(500, ms));
  return c.signal;
}

// Tira a mensagem de erro legível da resposta da Google (não contém a key)
function googleMessage(detail) {
  try { return JSON.parse(detail).error.message.slice(0, 200); } catch (e) { return 'sem detalhe.'; }
}

// Pergunta à Google que modelos esta key pode usar e escolhe o "flash" mais recente
async function findFlashModel(apiKey) {
  try {
    const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': apiKey }, signal: timeoutSignal(3000) });
    if (!r.ok) return null;
    const names = ((await r.json()).models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace(/^models\//, ''))
      .filter(n => /flash/i.test(n) && !/(image|tts|audio|live|thinking|embedding)/i.test(n));
    const stable = names.filter(n => !/(preview|exp)/i.test(n));
    const pool = stable.length ? stable : names;
    pool.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    // Prefere um "lite" (mais rápido)
    return pool.find(n => /lite/i.test(n)) || pool[0] || null;
  } catch (e) {
    return null;
  }
}
const MAX_COMMENTS = 60;       // limite por pedido (o Radar envia lotes de 15, em paralelo)
const MAX_TEXT = 500;          // caracteres por comentário enviados à IA

// Usado quando o modelo não aceita o formato exato (responseSchema)
const FORMAT_HINT = `
Responde só com JSON neste formato:
{"groups":[{"title":"","problemId":"","commentIds":["c1"],"reason":""}]}`;

const INSTRUCTIONS = `És um assistente de Product Design de um software de faturação português.
Recebes comentários de clientes que ainda não estão agrupados e a lista de problemas que já existem.
Agrupa os comentários que falam do MESMO problema de utilização.
- Se um grupo encaixa num problema existente, usa o id desse problema em "problemId".
- Se não encaixa, deixa "problemId" vazio ("") e propõe um título curto em português de Portugal,
  que descreva o problema do ponto de vista do utilizador (ex.: "Não é claro se a fatura foi emitida").
- Usa apenas ids de comentários que recebeste. Cada comentário entra no máximo num grupo.
- Deixa de fora comentários que não falam de um problema claro.
- Em "reason", no máximo 12 palavras a dizer o que os comentários têm em comum.
- Responde depressa, sem explicações fora do JSON.`;

// Formato exato da resposta que pedimos ao modelo (tipos em maiúsculas, como na documentação do Gemini)
const SCHEMA = {
  type: 'OBJECT',
  required: ['groups'],
  properties: {
    groups: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['title', 'problemId', 'commentIds', 'reason'],
        properties: {
          title: { type: 'STRING' },
          problemId: { type: 'STRING' },
          commentIds: { type: 'ARRAY', items: { type: 'STRING' } },
          reason: { type: 'STRING' }
        }
      }
    }
  }
};

// Novo (12/12): resumo do período para o Dashboard (pedido com "task": "summary")
const SUMMARY_INSTRUCTIONS = `És um assistente de Product Design de um software de faturação português.
Recebes os números do período escolhido no Radar, os problemas (com comentários de clientes) e comentários ainda por agrupar.
Escreve em português de Portugal, num tom direto e simples, para a equipa de produto.
- "summary": um parágrafo de 2 a 4 frases (máximo 90 palavras) sobre o que mais se falou no período,
  o que mudou face ao período anterior e o que merece atenção. Usa números quando ajudarem. Não inventes dados.
- "watch": até 3 problemas a vigiar, por ordem de importância. Usa só ids de problemas que recebeste.
  Dá prioridade a problemas em crescimento, com muitos comentários, ainda por analisar ou com sinais de impacto
  (por exemplo, clientes que erram, repetem ações ou contactam o suporte). Ignora problemas resolvidos,
  a não ser que voltem a ter comentários. Em "reason", no máximo 20 palavras a dizer porquê.
- Se houver poucos dados, di-lo no resumo e devolve menos problemas.`;
const SUMMARY_HINT = `
Responde só com JSON neste formato:
{"summary":"","watch":[{"problemId":"p1","reason":""}]}`;
const SUMMARY_SCHEMA = {
  type: 'OBJECT',
  required: ['summary', 'watch'],
  properties: {
    summary: { type: 'STRING' },
    watch: { type: 'ARRAY', items: { type: 'OBJECT', required: ['problemId', 'reason'],
      properties: { problemId: { type: 'STRING' }, reason: { type: 'STRING' } } } }
  }
};
const cut = (v, n) => String(v ?? '').slice(0, n);

// Resposta JSON com uma mensagem de erro em português que o Radar mostra tal como está
function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

export default async (request) => {
  if (request.method !== 'POST') {
    return reply(405, { error: 'Pedido inválido.' });
  }

  const apiKey = Netlify.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    return reply(500, { error: 'A IA ainda não está configurada: falta a variável GEMINI_API_KEY no Netlify.' });
  }

  // 1. Ler e limpar o que o browser enviou
  let input;
  try {
    input = JSON.parse((await request.text()) || '{}');
  } catch (e) {
    return reply(400, { error: 'Pedido inválido.' });
  }
  const isSummary = input.task === 'summary';
  const comments = (Array.isArray(input.comments) ? input.comments : [])
    .slice(0, MAX_COMMENTS)
    .map(c => ({ id: String(c.id || ''), text: String(c.text || '').slice(0, MAX_TEXT), channel: String(c.channel || '') }))
    .filter(c => c.id && c.text.trim());
  const problems = (Array.isArray(input.problems) ? input.problems : [])
    .slice(0, 300)
    .map(p => ({ id: String(p.id || ''), title: String(p.title || '').slice(0, 200) }))
    .filter(p => p.id && p.title);

  // Resumo do período: só os campos esperados, com limites de tamanho
  const sProblems = isSummary ? (Array.isArray(input.problems) ? input.problems : []).slice(0, 40).map(p => ({
    id: cut(p.id, 60), title: cut(p.title, 200), status: cut(p.status, 30), screen: cut(p.screen, 100),
    inPeriod: Number(p.inPeriod) || 0, total: Number(p.total) || 0, last7: Number(p.last7) || 0, prev7: Number(p.prev7) || 0,
    comments: (Array.isArray(p.comments) ? p.comments : []).slice(0, 6).map(t => cut(t, 300))
  })).filter(p => p.id && p.title) : [];
  const sUnassigned = isSummary ? (Array.isArray(input.unassigned) ? input.unassigned : []).slice(0, 25).map(t => cut(t, 300)) : [];

  if (isSummary && !sProblems.length && !sUnassigned.length) {
    return reply(400, { error: 'Não há comentários neste período para resumir.' });
  }
  if (!isSummary && !comments.length) {
    return reply(400, { error: 'Não há comentários por agrupar.' });
  }

  // 2. Perguntar ao modelo (API do Gemini). Se um modelo não existir (erro 404), tenta o seguinte.
  // A Edge Function tem de começar a responder em 40 segundos, por isso há um limite total de 35 segundos.
  // O "raciocínio" do modelo fica desligado: é mais rápido e chega para agrupar comentários.
  const deadline = Date.now() + 35000;
  // Ids curtos (c1, c2… e p1, p2…) em vez dos ids longos do Radar: menos texto para o modelo ler e escrever
  const cId = new Map(comments.map((c, i) => ['c' + (i + 1), c.id]));
  const pId = new Map(problems.map((p, i) => ['p' + (i + 1), p.id]));
  const sId = new Map(sProblems.map((p, i) => ['p' + (i + 1), p.id]));
  const prompt = isSummary ? JSON.stringify({
    periodo: cut(input.period, 60),
    numeros: Object.fromEntries(Object.entries(input.kpis || {}).slice(0, 12).map(([k, v]) => [cut(k, 40), typeof v === 'number' ? v : cut(v, 80)])),
    problemas: sProblems.map((p, i) => ({ id: 'p' + (i + 1), titulo: p.title, estado: p.status, ecra: p.screen || 'Por identificar',
      comentariosNoPeriodo: p.inPeriod, comentariosTotal: p.total, ultimos7dias: p.last7, sete7diasAnteriores: p.prev7, exemplos: p.comments })),
    comentariosPorAgrupar: sUnassigned
  }) : JSON.stringify({
    comentarios: comments.map((c, i) => ({ id: 'c' + (i + 1), texto: c.text })),
    problemasExistentes: problems.map((p, i) => ({ id: 'p' + (i + 1), titulo: p.title }))
  });
  const [inst, hint, schema] = isSummary ? [SUMMARY_INSTRUCTIONS, SUMMARY_HINT, SUMMARY_SCHEMA] : [INSTRUCTIONS, FORMAT_HINT, SCHEMA];
  const body = v => JSON.stringify({
    systemInstruction: { parts: [{ text: v.schema ? inst : inst + hint }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      ...(v.schema ? { responseSchema: schema } : {}),
      ...(v.thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {})
    }
  });
  const ask = async model => {
    const left = deadline - Date.now();
    if (left < 500) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const call = v => fetch(`${API}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: body(v),
      signal: timeoutSignal(deadline - Date.now())
    });
    let i = variantFor.get(model) || 0, r;
    for (; i < VARIANTS.length; i++) {
      r = await call(VARIANTS[i]);
      if (r.status !== 400) break;
      const detail = await r.clone().text().catch(() => '');
      if (/API_KEY_INVALID|API key not valid/i.test(detail)) break;   // key errada: não adianta tentar outra versão
      console.log('Gemini: 400 com a versão', i, model, googleMessage(detail));
    }
    if (r.ok) variantFor.set(model, i);
    return r;
  };

  let res, model;
  const started = Date.now();
  try {
    for (model of (knownModel ? [knownModel, ...MODELS.filter(m => m !== knownModel)] : MODELS)) {
      res = await ask(model);
      if (res.status !== 404) break;
    }
    if (res.status === 404) {
      const found = await findFlashModel(apiKey);
      if (found && !MODELS.includes(found)) { model = found; res = await ask(model); }
    }
  } catch (e) {
    console.error('Gemini: falha no pedido', model, e.name, e.message);
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      return reply(504, { error: 'O Gemini demorou demasiado a responder. Tenta outra vez; se continuar, experimenta com menos comentários.' });
    }
    return reply(502, { error: 'Não foi possível contactar o Gemini. Tenta outra vez daqui a pouco.' });
  }
  console.log('Gemini: modelo usado', model, res.status, isSummary ? 'resumo' : `${comments.length} comentários`, `${Date.now() - started} ms`);
  if (res.ok) knownModel = model;

  if (!res.ok) {
    // O detalhe técnico fica nos logs do Netlify; a pessoa vê uma mensagem clara
    const detail = await res.text().catch(() => '');
    console.error('Gemini', res.status, detail.slice(0, 500));
    const badKey = /API_KEY_INVALID|API key not valid/i.test(detail);
    const msg =
      badKey || res.status === 401 ? 'A API key do Gemini não é válida. Confirma GEMINI_API_KEY no Netlify.' :
      res.status === 403 ? 'A API key do Gemini não tem permissão para usar este modelo. Confirma a key no Google AI Studio.' :
      res.status === 429 ? 'O Gemini recusou o pedido por excesso de uso. Espera um minuto e tenta outra vez.' :
      res.status === 404 ? 'Nenhum modelo Gemini Flash está disponível para esta key. Confirma a key no Google AI Studio.' :
      `A IA não conseguiu responder agora. Tenta outra vez daqui a pouco. (Detalhe técnico: erro ${res.status} do Gemini, ${googleMessage(detail)})`;
    return reply(502, { error: msg });
  }

  // 3. Tirar o texto da resposta e validar as sugestões
  try {
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map(part => part.text || '')
      .join('');
    const parsed = JSON.parse(text);

    if (isSummary) {
      const seen = new Set();
      const watch = (parsed.watch || []).map(w => ({ problemId: sId.get(w.problemId) || '', reason: String(w.reason || '').trim() }))
        .filter(w => w.problemId && !seen.has(w.problemId) && seen.add(w.problemId)).slice(0, 3);
      const summary = String(parsed.summary || '').trim();
      if (!summary) throw new Error('resumo vazio');
      return reply(200, { summary, watch });
    }

    // Converte os ids curtos de volta para os ids do Radar
    const used = new Set();
    const groups = (parsed.groups || [])
      .map(g => {
        const ids = (g.commentIds || []).map(id => cId.get(id)).filter(id => id && !used.has(id));
        ids.forEach(id => used.add(id));
        return {
          title: String(g.title || '').trim(),
          problemId: pId.get(g.problemId) || '',
          commentIds: ids,
          reason: String(g.reason || '').trim()
        };
      })
      .filter(g => g.commentIds.length && (g.problemId || g.title));

    return reply(200, { groups });
  } catch (e) {
    console.error('Resposta inesperada do Gemini', e);
    return reply(502, { error: 'A resposta da IA veio num formato inesperado. Tenta outra vez.' });
  }
};

// Endereço onde o Radar chama esta função
export const config = { path: '/api/chat' };
