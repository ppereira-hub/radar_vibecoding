# Radar

Protótipo funcional para organizar feedback de clientes em problemas.

## O que faz

- Importa feedback por CSV, texto colado ou diretamente de um canal do Slack (Email, Zendesk, Trustpilot, Portal da Queixa, Inquérito, Reunião, entre outros canais).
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

## Importar do Slack

No ecrã **Importar**, a opção **Slack** lê as mensagens de um canal (últimos 7, 30 ou 90 dias, ou último ano) e envia-as para o ecrã **Rever antes de guardar**, com o canal "Slack", a data e o link de cada mensagem. As respostas dentro de threads não entram.

- O pedido passa pela Netlify Edge Function `netlify/edge-functions/slack.js` (endereço `/api/slack`). O token do bot nunca está no código: a função lê-o da variável `SLACK_BOT_TOKEN` no Netlify.
- A app do Slack precisa das permissões `channels:read` e `channels:history` e tem de ser adicionada ao canal (`/invite @nome-da-app`). Só aparecem canais públicos onde o bot está.
- **Ler automaticamente** (opcional, desligado por defeito): no fim do formulário do Slack há um painel que se abre. Escolhes a repetição (todos os dias, semanas, meses ou anos) e quantas vezes nesse período (ex.: 3 vezes por semana = no máximo uma leitura a cada 56 horas). Como o Radar não tem servidor nem base de dados, a regra e a hora da última leitura ficam guardadas no browser. Quando abres o Radar e a leitura está em atraso, ele vai buscar só as mensagens novas desde a última (`/api/slack?channel=…&since=…`) e mostra-as no ecrã de revisão. A hora da última leitura só avança quando guardas. Com o Radar fechado, nada é lido.
- Atenção: quem souber o endereço do site consegue ler, através de `/api/slack`, os canais onde o bot está. Adiciona o bot só a canais com feedback.

## Limitações

- Os dados ficam guardados no browser (localStorage), separados por email. Se limpares os dados do browser, perdes tudo.
- O link mágico de entrada é simulado: não é enviado nenhum email.
