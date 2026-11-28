# Radar

Protótipo funcional para organizar feedback de clientes em problemas.

## O que faz

- Importa feedback por CSV ou texto colado (Email, Zendesk, Trustpilot, Portal da Queixa, Inquérito, Reunião, entre outros canais).
- Revê os comentários antes de guardar: assinala campos em falta e possíveis duplicados.
- Agrupa comentários em problemas, associa-os a ecrãs do produto e permite juntar problemas.
- Lista os problemas com filtros por período e estado (Por analisar, Manutenção, Roadmap, Resolvido).

## Como abrir

Abre o `index.html` no browser. Não precisa de instalação nem de servidor.

## Sugestões com IA (OpenAI)

No ecrã **Agrupar**, o botão **Sugerir com IA** pede à OpenAI (modelo `gpt-5.4-mini`) propostas de problemas para os comentários por agrupar. Nada é guardado até carregares em **Criar problema** ou **Juntar**.

- O pedido passa pela Netlify Function `netlify/functions/chat.js`. A API key nunca está no código: a função lê-a da variável `OPENAI_API_KEY`, configurada no Netlify (Site configuration → Environment variables).
- Só funciona com a app publicada no Netlify ou a correr com `netlify dev`. Com o `index.html` aberto diretamente no browser, aparece uma mensagem a explicar isso; o resto da app funciona como antes.
- Os textos dos comentários e os títulos dos problemas são enviados à OpenAI.

## Limitações

- Os dados ficam guardados no browser (localStorage), separados por email. Se limpares os dados do browser, perdes tudo.
- O link mágico de entrada é simulado: não é enviado nenhum email.
