# RadarReviews

Protótipo funcional para juntar o feedback dos clientes, vindo de vários canais, e organizá-lo em problemas do produto.

- **Site:** https://radar-vibecoding.netlify.app
- **Código:** um único `index.html` (HTML, CSS e JavaScript, sem frameworks), três Netlify Edge Functions em `netlify/edge-functions/` e um `.gitignore` que mantém as chaves fora do git.
- **Dados:** guardados no browser (localStorage), separados por email. Não há servidor nem base de dados.
- **Pitch e motion da app:** [pasta no Google Drive](https://drive.google.com/drive/folders/1EIPMpPtbUljiTLxMqfxlKvu1IOh_7g_n?usp=drive_link) com o pitch e o vídeo em motion do RadarReviews.

## Ecrãs

### Dashboard
- Bloco no topo com o título, o período, o **Resumo semanal** (abre numa janela lateral) e o botão **Importar feedback**.
- Seis cartões: comentários recebidos, problemas ativos, problemas por analisar, problemas novos esta semana, resolvidos no período e ecrãs/fluxos com problemas.
- Gráficos e listas: comentários ao longo do tempo por canal, problemas por estado, top 5 problemas, ecrãs com mais problemas, problemas em crescimento (últimos 7 dias face aos 7 anteriores) e leituras programadas.
- Botão flutuante **Feedback** (só no Dashboard): abre um formulário com email e mensagem. O envio é simulado: a mensagem fica guardada no browser e aparece uma confirmação.

### Problemas
- Lista de problemas com filtros por período e estado (Por analisar, Manutenção, Roadmap, Resolvido) e pesquisa.
- Painel de detalhe com os comentários originais, o ecrã ou fluxo do produto associado e a mudança de estado.
- Juntar problemas, apagar com confirmação e **Desfazer**.

### Comentários
- Comentários por agrupar (o número aparece no menu).
- Agrupar em problemas novos ou existentes, à mão ou com **Sugerir com IA**.

### Importar
- **Colar texto**, **Carregar CSV** (com modelo para descarregar), **Slack** e **Google Sheets / Google Forms**.
- Tudo passa pelo ecrã **Rever antes de guardar**, que assinala campos em falta e possíveis duplicados.
- **Canais desconhecidos:** se o ficheiro trouxer um canal que o Radar não conhece, é associado a um canal semelhante (ex.: «Google Reviews» = Google My Business, «Instagram Meta» = Instagram) ou criado como canal novo ao guardar.
- **Leituras programadas:** lista de todas as leituras automáticas (uma por canal do Slack ou folha), com Ler agora, Editar, Pausar/Retomar e Remover.

### Outros
- **Notificações** no sino ao lado do logo (importações, leituras que falharam, resumo semanal pronto), com lido/não lido.
- **Exportar CSV** com todos os comentários, o problema, o estado e o ecrã (separador `;` e UTF-8, para abrir bem no Excel).
- **Dados fictícios** para experimentar, com um aviso e o botão Remover.
- **Modo escuro** e versão para **telemóvel** (menu em baixo com Dashboard, Problemas, Comentários, Importar e Mais).

## Como abrir

- **Publicado:** https://radar-vibecoding.netlify.app (tudo funciona, incluindo IA, Slack e Google Sheets).
- **Local:** abre o `index.html` no browser. Funciona sem instalação, mas a IA, o Slack e o Google Sheets só funcionam no Netlify ou com `netlify dev`. Nesses casos aparece uma mensagem a explicar.
- A entrada é por email com um link mágico **simulado**: não é enviado nenhum email.

## Integrações (Netlify Edge Functions)

São Edge Functions porque as Functions normais do Netlify são cortadas aos 10 segundos. Nenhuma chave está no código: ficam em **Project configuration → Environment variables** no Netlify.

**Segurança das chaves:** as chaves (`GEMINI_API_KEY`, `SLACK_BOT_TOKEN`) ficam só nas variáveis do Netlify, nunca no git. O `.gitignore` deixa de fora ficheiros `.env` e `.env.*` (exceto `.env.example`), `*.pem` e `*.key`, além de ficheiros locais (`.DS_Store`, `.netlify/`, `node_modules/`). Para testar com `netlify dev`, usa um `.env` local: não entra no repositório.

| Endereço | Ficheiro | Para quê | Variável no Netlify |
|---|---|---|---|
| `/api/chat` | `chat.js` | Sugestões com IA (Gemini) | `GEMINI_API_KEY` (opcional: `GEMINI_MODEL`) |
| `/api/slack` | `slack.js` | Ler mensagens de um canal do Slack | `SLACK_BOT_TOKEN` |
| `/api/sheets` | `sheets.js` | Ler uma folha do Google Sheets publicada como CSV | nenhuma |

### Sugestões com IA (Gemini)
No ecrã **Comentários**, **Sugerir com IA** pede ao Gemini propostas de problemas para os comentários por agrupar. Usa `gemini-flash-latest` ou, se não existir para a chave, outro modelo Flash disponível. Nada é guardado até carregares em **Criar problema** ou **Juntar**. Os textos dos comentários e os títulos dos problemas são enviados ao Gemini.

### Slack
- Lê as mensagens de um canal (últimos 7, 30 ou 90 dias, ou último ano), com data e link. As respostas dentro de threads não entram.
- A app do Slack precisa das permissões `channels:read` e `channels:history` e tem de ser convidada para o canal (`/invite @nome-da-app`). Só aparecem canais públicos onde o bot está.
- Atenção: quem souber o endereço do site consegue ler, através de `/api/slack`, os canais onde o bot está. Adiciona o bot só a canais com feedback.

### Google Sheets e Google Forms
1. Na folha: **Ficheiro → Partilhar → Publicar na Web**, escolhe a folha e **Valores separados por vírgulas (.csv)**, publica e copia o link. Para um Google Forms, abre as respostas no Sheets e publica essa folha.
2. No Radar, cola o link e carrega em **Ler folha**. O Radar sugere a coluna do comentário e a da data; podes trocá-las. O canal por defeito é **Inquérito**.
3. **Pré-visualizar** envia as linhas para o ecrã de revisão.

- Também aceita o link normal da folha se estiver partilhada com «qualquer pessoa com o link». A função só aceita links de `docs.google.com/spreadsheets/`.
- Datas em DD/MM/AAAA ou AAAA-MM-DD, com ou sem hora; percebe quando estão em formato americano.
- Atenção: quem tiver o link publicado consegue ver a folha. Não publiques colunas com dados pessoais de que não precisas.

### Ler automaticamente
No Slack e no Google Sheets há um painel **Ler automaticamente** (desligado por defeito). Escolhes a repetição (dia, semana, mês ou ano) e quantas vezes. Como não há servidor, a regra fica no browser: quando abres o Radar e uma leitura está em atraso, ele vai buscar só o que é novo (mensagens desde a última leitura, ou linhas acrescentadas à folha) e mostra-o no ecrã de revisão. Com o Radar fechado, nada é lido.

## Limitações

- Se limpares os dados do browser, perdes tudo. Usa **Exportar CSV** para guardar uma cópia.
- Os dados não são partilhados entre browsers nem entre pessoas.
- O link mágico e o envio de feedback são simulados.
- As leituras automáticas só acontecem com o Radar aberto.

## Publicar

O Netlify publica automaticamente cada alteração no ramo `main`. Cada pull request tem uma pré-visualização em `deploy-preview-N--radar-vibecoding.netlify.app`.
