# Radar

Protótipo funcional para organizar feedback de clientes em problemas.

## O que faz

- Importa feedback por CSV ou texto colado (Email, Zendesk, Trustpilot, Portal da Queixa, Inquérito, Reunião, entre outros canais).
- Revê os comentários antes de guardar: assinala campos em falta e possíveis duplicados.
- Agrupa comentários em problemas, associa-os a ecrãs do produto e permite juntar problemas.
- Lista os problemas com filtros por período e estado (Por analisar, Manutenção, Roadmap, Resolvido).

## Como abrir

Abre o `index.html` no browser. Não precisa de instalação nem de servidor.

## Limitações

- Os dados ficam guardados no browser (localStorage), separados por email. Se limpares os dados do browser, perdes tudo.
- O link mágico de entrada é simulado: não é enviado nenhum email.
