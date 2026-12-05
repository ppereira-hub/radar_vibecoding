# Radar

Protótipo funcional para organizar feedback de clientes em problemas.

## O que faz

- Importa feedback por CSV ou texto colado (Email, Zendesk, Trustpilot, Portal da Queixa, Inquérito, Reunião, entre outros canais).
- Revê os comentários antes de guardar: assinala campos em falta e possíveis duplicados.
- Agrupa comentários em problemas, associa-os a ecrãs do produto e permite juntar problemas.
- Lista os problemas com filtros por período e estado (Por analisar, Manutenção, Roadmap, Resolvido).

## Como abrir

Abre o `index.html` no browser. Não precisa de instalação nem de servidor.

## Sugestões com IA (Gemini)

No ecrã **Agrupar**, o botão **Sugerir com IA** pede ao Gemini (um modelo Flash: `gemini-flash-latest` ou, se não existir para a key, outro Flash disponível) propostas de problemas para os comentários por agrupar. Nada é guardado até carregares em **Criar problema** ou **Juntar**.

- O pedido passa pela Netlify Edge Function `netlify/edge-functions/chat.js` (endereço `/api/chat`). É uma Edge Function porque as Functions normais são cortadas aos 10 segundos e o Gemini pode demorar mais. A API key nunca está no código: a função lê-a da variável `GEMINI_API_KEY`, configurada no Netlify (Project configuration → Environment variables). Opcional: `GEMINI_MODEL` para usar outro modelo.
- Só funciona com a app publicada no Netlify ou a correr com `netlify dev`. Com o `index.html` aberto diretamente no browser, aparece uma mensagem a explicar isso; o resto da app funciona como antes.
- Os textos dos comentários e os títulos dos problemas são enviados ao Gemini.

## Limitações

- Os dados ficam guardados no browser (localStorage), separados por email. Se limpares os dados do browser, perdes tudo.
- O link mágico de entrada é simulado: não é enviado nenhum email.
