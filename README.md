# Radar

Protótipo funcional para organizar feedback de clientes em problemas.

## O que faz

- Importa feedback por CSV, texto colado, diretamente de um canal do Slack ou de uma folha do Google Sheets / Google Forms (Email, Zendesk, Trustpilot, Portal da Queixa, Inquérito, Reunião, entre outros canais).
- Revê os comentários antes de guardar: assinala campos em falta e possíveis duplicados.
- Agrupa comentários em problemas, associa-os a ecrãs do produto e permite juntar problemas.
- Lista os problemas com filtros por período e estado (Por analisar, Manutenção, Roadmap, Resolvido).
- No topo de cada ecrã, um bloco de boas-vindas resume o que há para fazer (comentários por agrupar e comentários novos nos últimos 7 dias), com as notificações, o Resumo semanal e o botão Importar feedback.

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

## Importar do Google Sheets (e Google Forms)

No ecrã **Importar**, a opção **Google Sheets** lê uma folha publicada na Web como CSV. Serve também para as respostas de um Google Forms (abre as respostas no Sheets e publica essa folha). Não precisa de token.

1. Na folha: **Ficheiro → Partilhar → Publicar na Web**. Em **Ligação**, escolhe a folha certa e **Valores separados por vírgulas (.csv)**. Carrega em **Publicar** e copia o link.
2. No Radar, cola o link e carrega em **Ler folha**. O Radar sugere a coluna do comentário e a da data (por exemplo «Carimbo de data/hora» do Google Forms); podes trocá-las. Escolhe o canal (por defeito **Inquérito**).
3. **Pré-visualizar** envia as linhas para o ecrã **Rever antes de guardar**. Linhas sem comentário ficam de fora; as que já existem no Radar aparecem como possível duplicado e vêm desmarcadas.

- Também aceita o link normal da folha (`…/edit#gid=0`) se estiver partilhada com «qualquer pessoa com o link».
- Datas: aceita DD/MM/AAAA e AAAA-MM-DD, com ou sem hora. Se a coluna tiver datas como 12/31/2026, percebe que está em formato americano.
- O pedido passa pela Netlify Edge Function `netlify/edge-functions/sheets.js` (endereço `/api/sheets`), porque o Google não deixa o browser ler a folha diretamente. A função só aceita links de `docs.google.com/spreadsheets/`.
- **Ler automaticamente**: o mesmo painel do Slack. Guarda quantas linhas já foram lidas; nas leituras seguintes só entram as linhas acrescentadas depois disso (as respostas novas de um formulário ficam sempre no fim).
- **Leituras programadas**: no fim do ecrã Importar há uma lista com todas as leituras automáticas ligadas (uma por canal do Slack e uma por folha), com Ler agora, Editar, Pausar/Retomar e Remover. Os botões **+ Adicionar canal do Slack** e **+ Adicionar folha do Google Sheets** acrescentam outra fonte. As contas com a regra antiga (uma por tipo) passam para a lista automaticamente.
- Atenção: quem tiver o link publicado consegue ver a folha. Não publiques colunas com dados pessoais de que não precisas.

## Limitações

- Os dados ficam guardados no browser (localStorage), separados por email. Se limpares os dados do browser, perdes tudo.
- O link mágico de entrada é simulado: não é enviado nenhum email.
