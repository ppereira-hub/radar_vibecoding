/*
  Netlify Function: /.netlify/functions/chat

  É o "intermediário" entre o Radar (no browser) e a OpenAI.
  - O browser envia os comentários por agrupar e os problemas que já existem.
  - Esta função junta a API key (que só existe no Netlify, em OPENAI_API_KEY)
    e pergunta ao modelo como agrupar os comentários.
  - Devolve ao browser só as sugestões. A key nunca sai daqui.

  As instruções para a IA ficam aqui (e não no browser) para ninguém
  conseguir usar esta função como uma "ChatGPT grátis" com a tua key.
*/

const MODEL = 'gpt-5.4-mini';
const MAX_COMMENTS = 150;      // limite por pedido, para controlar custos e tempo
const MAX_TEXT = 1000;         // caracteres por comentário enviados à IA

const INSTRUCTIONS = `És um assistente de Product Design de um software de faturação português.
Recebes comentários de clientes que ainda não estão agrupados e a lista de problemas que já existem.
Agrupa os comentários que falam do MESMO problema de utilização.
- Se um grupo encaixa num problema existente, usa o id desse problema em "problemId".
- Se não encaixa, deixa "problemId" vazio ("") e propõe um título curto em português de Portugal,
  que descreva o problema do ponto de vista do utilizador (ex.: "Não é claro se a fatura foi emitida").
- Usa apenas ids de comentários que recebeste. Cada comentário entra no máximo num grupo.
- Deixa de fora comentários que não falam de um problema claro.
- Em "reason", explica numa frase curta porque é que estes comentários estão juntos.`;

// Formato exato da resposta que pedimos ao modelo
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['groups'],
  properties: {
    groups: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'problemId', 'commentIds', 'reason'],
        properties: {
          title: { type: 'string' },
          problemId: { type: 'string' },
          commentIds: { type: 'array', items: { type: 'string' } },
          reason: { type: 'string' }
        }
      }
    }
  }
};

// Resposta JSON com uma mensagem de erro em português que o Radar mostra tal como está
function reply(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body)
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return reply(405, { error: 'Pedido inválido.' });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return reply(500, { error: 'A IA ainda não está configurada: falta a variável OPENAI_API_KEY no Netlify.' });
  }

  // 1. Ler e limpar o que o browser enviou
  let input;
  try {
    input = JSON.parse(event.body || '{}');
  } catch (e) {
    return reply(400, { error: 'Pedido inválido.' });
  }
  const comments = (Array.isArray(input.comments) ? input.comments : [])
    .slice(0, MAX_COMMENTS)
    .map(c => ({ id: String(c.id || ''), text: String(c.text || '').slice(0, MAX_TEXT), channel: String(c.channel || '') }))
    .filter(c => c.id && c.text.trim());
  const problems = (Array.isArray(input.problems) ? input.problems : [])
    .slice(0, 300)
    .map(p => ({ id: String(p.id || ''), title: String(p.title || '').slice(0, 200) }))
    .filter(p => p.id && p.title);

  if (!comments.length) {
    return reply(400, { error: 'Não há comentários por agrupar.' });
  }

  // 2. Perguntar ao modelo (Responses API da OpenAI)
  let res;
  try {
    res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        instructions: INSTRUCTIONS,
        input: JSON.stringify({ comentarios: comments, problemasExistentes: problems }),
        text: { format: { type: 'json_schema', name: 'agrupamento', strict: true, schema: SCHEMA } }
      })
    });
  } catch (e) {
    return reply(502, { error: 'Não foi possível contactar a OpenAI. Tenta outra vez daqui a pouco.' });
  }

  if (!res.ok) {
    // O detalhe técnico fica nos logs do Netlify; a pessoa vê uma mensagem clara
    const detail = await res.text().catch(() => '');
    console.error('OpenAI', res.status, detail.slice(0, 500));
    const msg =
      res.status === 401 ? 'A API key da OpenAI não é válida. Confirma OPENAI_API_KEY no Netlify.' :
      res.status === 429 ? 'A OpenAI recusou o pedido por excesso de uso ou falta de saldo. Tenta mais tarde.' :
      res.status === 404 ? `O modelo ${MODEL} não está disponível nesta conta da OpenAI.` :
      'A OpenAI devolveu um erro. Tenta outra vez daqui a pouco.';
    return reply(502, { error: msg });
  }

  // 3. Tirar o texto da resposta e validar as sugestões
  try {
    const data = await res.json();
    const text = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(part => part.type === 'output_text')
      .map(part => part.text)
      .join('');
    const parsed = JSON.parse(text);

    const validComment = new Set(comments.map(c => c.id));
    const validProblem = new Set(problems.map(p => p.id));
    const used = new Set();
    const groups = (parsed.groups || [])
      .map(g => {
        const ids = (g.commentIds || []).filter(id => validComment.has(id) && !used.has(id));
        ids.forEach(id => used.add(id));
        return {
          title: String(g.title || '').trim(),
          problemId: validProblem.has(g.problemId) ? g.problemId : '',
          commentIds: ids,
          reason: String(g.reason || '').trim()
        };
      })
      .filter(g => g.commentIds.length && (g.problemId || g.title));

    return reply(200, { groups });
  } catch (e) {
    console.error('Resposta inesperada da OpenAI', e);
    return reply(502, { error: 'A resposta da IA veio num formato inesperado. Tenta outra vez.' });
  }
};
