# Casa nova MMJ 🏠

Lista de presentes interativa do chá de casa nova da Maísa e do Márcio.
Quem visita toca num cômodo da planta, escolhe um presente (inteiro ou em cotas) e paga com um QR Code PIX que já vem com o valor certo.
Conforme os presentes chegam, o piso de cada cômodo vai sendo pintado e os móveis aparecem na planta, enquanto os mascotes MMJ passeiam pela casa.

Easter egg: toque nos mascotes.

HTML, CSS e JS puros, sem build. Roda direto no GitHub Pages.

## Convite, presentes e painel

Antes da publicação, aplique uma vez **[14_experiencia.sql](supabase/14_experiencia.sql)** após os scripts 01 a 13. A proteção de entregas integrais depende desse script no servidor. Ele preserva reservas anteriores, inclusive as parciais que precisam de conferência no painel.

- **Lista** — filtre pelo valor mínimo antes dos centavos identificadores ou pelo produto completo. Entrega física exige todas as partes disponíveis.
- **Convite por link** — cada grupo recebe o link do seu encontro: `…/?s` (café da tarde de sábado) e `…/?d` (café da tarde de domingo), os dois às 16h. O topo mostra, em duas linhas, a data curta ("Sábado, 13/02 · 12h") e o nome do local com o link "Como chegar" (Google Maps); local e link ficam só no banco. Sem código, o site mostra só a lista. O aviso de data ainda a confirmar vai no convite do WhatsApp; no site, enquanto a data não for marcada como confirmada no painel, só o "Salvar na agenda" fica escondido.
- **Fotos** — as fotos do mural são públicas. Confira legendas e fotos de teste antes do evento.
- **Painel** — use os atalhos para filtrar registros, conferir entregas, ajustar os encontros e marcar agradecimentos. Marcar um agradecimento não envia mensagens.
- **Evento** — defina horário e WhatsApp em Café e lista. Sem horário, a agenda usa o dia inteiro. A localização é pedida por WhatsApp.

### Testes locais

Execute `node --test tests/experiencia.test.js` com Node 22. Para o teste de PostgreSQL, instale `@electric-sql/pglite` em uma pasta temporária, aponte `NODE_PATH` para seu `node_modules` e rode `node tests/banco.cjs`. O teste cria um banco em memória com a função de reserva do script 12 e simula autenticação, limite por origem e leitura da origem. Ele não usa credenciais, e-mail ou banco remoto.

O servidor estático comum usa a configuração real do projeto. Para testes de escrita, use um ambiente isolado.

## Estrutura

```
index.html              página
css/estilo.css          estilos (tema claro e escuro automáticos)
js/app.js               cards, filtros, modal de PIX, confete
js/pix.js               gerador de BR Code (PIX copia e cola, padrão EMV + CRC16)
js/planta.js            planta baixa em SVG, pisos, mascotes e easter eggs
js/moveis.js            desenhos dos móveis (um por presente, chave = id do presente)
js/vendor/qrcode.js     qrcode-generator 1.4.4 (MIT, Kazuhiko Arase)
js/vendor/supabase.js   supabase-js 2.45.4 (MIT), usado só no painel
js/config.js            URL e chave pública do Supabase
js/api.js               chamadas públicas (resumo e reserva)
js/painel.js            painel de administração
img/previa.png          imagem de prévia do link (WhatsApp, redes)
painel.html             painel (sem link no site)
supabase/               scripts do banco
data/presentes.json     casal, Pix, cômodos e catálogo de contingência
```

## Páginas

| Página | Para quê |
|---|---|
| `/` | A lista de presentes |
| `/painel.html` | Painel de vocês (login por link mágico) |
| `/plaquinha.html` | Plaquinha A5 para imprimir e deixar na mesa, com o QR Code do site |

Nenhuma delas tem link no site; só quem sabe o endereço chega lá.

## Como as partes são marcadas (Supabase)

1. O convidado faz o PIX e toca em **"Fiz o PIX"** (pode deixar o nome). As partes aparecem na hora como
   **listradas** (aguardando o PIX cair) para todo mundo, e o móvel já surge na planta.
2. Vocês entram em **`/painel.html`** (sem link no site), com o link mágico enviado por e-mail.
3. Quando o PIX cair, tocam em **Confirmar** (o quadradinho fica cheio) ou **Descartar** (as partes voltam a ficar livres).

Quem escolhe **Levar no dia** pode reservar o produto inteiro ou avisar que levará dinheiro. As entregas aparecem no painel com o botão **Recebi**.

No celular, o modal mostra primeiro o botão **Copiar código do PIX** e o passo a passo; o QR Code fica para quem paga por outro aparelho.
Se a pessoa copiar o código e sair para o app do banco, ao voltar a página lembra de tocar em "Fiz o PIX".

**Mudou de ideia?** Enquanto a reserva estiver aguardando, o convidado vê no card "Você reservou…" e pode tocar em
**Mudei de ideia** para cancelar (as partes voltam a ficar livres). Depois que vocês confirmam, só o painel desfaz.
O id da reserva fica salvo só no navegador de quem reservou e funciona como chave; se a pessoa trocar de celular,
vocês descartam pelo painel. No painel, essas aparecem em "Descartados" como "Cancelado pelo convidado".

### Descobrindo de qual presente é cada PIX

Cada presente tem um `codigo` (1 a 99) que vira os **centavos** do valor do PIX:

- 2 partes do Aparelho de jantar (código 1) → **R$ 100,01**
- 1 parte do Jogo de facas (código 2) → **R$ 50,02**
- Valor redondo (sem centavos) → contribuição livre

No painel, em **Conferir um PIX**, digitem o valor que caiu: ele mostra o presente, as partes e a reserva correspondente,
com um botão para confirmar. PIX sem aviso pelo site é lançado em **Lançar um PIX que não foi avisado**.

> Não mudem o `codigo` de um item depois que a lista for divulgada, senão PIX antigos passam a apontar para outro presente.

### Banco de dados

| Arquivo | O que faz |
|---|---|
| `supabase/01_estrutura.sql` | Tabelas `presentes`, `contribuicoes` e `admins`, funções `reservar` e `resumo_partes`, regras de acesso (RLS) |
| `supabase/02_presentes.sql` | Catálogo mínimo (id e partes de cada presente), um `INSERT` por linha |
| `supabase/03_admins.sql` | Modelo para cadastrar e-mails do painel (os reais ficam só no banco) |
| `supabase/04_entrega_no_dia.sql` | Coluna `forma` (`pix` ou `no_dia`) e parâmetro `p_forma` em `reservar` |
| `supabase/05_cancelar_reserva.sql` | Funções `cancelar_reserva` e `situacao_reservas` e coluna `cancelado_por` |
| `supabase/06_catalogo.sql` | Catálogo completo no banco: campos do item, gatilho (código automático e travado, partes ≥ já dadas), `catalogo()` pública, cadastro/edição só para admins |
| `supabase/07_itens_iniciais.sql` | Carga dos 40 itens iniciais (um `UPDATE` por item, com `SELECT` de conferência antes) |
| `supabase/08_catalogo_restricoes.sql` | Regras dos campos (nome, cômodo, valor, código único, link `https://`) |
| `supabase/09_pix_automatico.sql` | Tabela `pix_recebidos`, configuração privada e `registrar_pix_recebido` (conciliação pelos centavos) |
| `supabase/10_aviso_depois_do_pix.sql` | "Fiz o PIX" tocado depois que o PIX já foi lido é ligado a ele (coluna `avisado_em`) |
| `supabase/11_expirar_reservas.sql` | Reservas de PIX sem pagamento expiram em 24 h (pg_cron a cada 15 min); PIX tardio reaproveita a reserva expirada |
| `supabase/12_melhorias.sql` | Data/horário e "encerrar lista" editáveis no painel, sinal de vida do script, detalhes do PIX para o aviso por e-mail, limite de 10 reservas aguardando por conexão, mural de fotos (tabela + Storage) |
| `supabase/13_whatsapp_ajuda.sql` | Número do botão "Precisa de ajuda?" (WhatsApp), guardado só no banco e editável no painel em "Lista e ajuda" |
| `supabase/14_experiencia.sql` | Entregas integrais, presenças e agradecimentos (as tabelas de presença e de recados ficaram no banco, mas o site não usa mais) |
| `supabase/15_encontros.sql` | Encontros por link (`?s` sábado, `?d` domingo; a noite de pizza `?p` saiu no script 19), presença ligada ao encontro (hoje desligada) e data das fotos do mural |
| `supabase/19_cafe_da_tarde.sql` | Troca os almoços por café da tarde às 16h e remove a noite de pizza |
| `supabase/16_contato_por_encontro.sql` | Quem atende o WhatsApp de ajuda em cada encontro (no sábado, a Maísa); o número fica só no banco e é editável no painel |
| `supabase/17_itens_cozinha_escritorio.sql` | Micro-ondas, liquidificador, cafeteira e sanduicheira na cozinha; luminária e decoração no escritório (códigos 41 a 46) |
| `supabase/18_local_do_encontro.sql` | Nome do local e link do Google Maps de cada encontro (botão "Como chegar"); ficam só no banco e são editáveis no painel |

Para montar o banco do zero, rode os scripts em ordem: 01 → 02 → … → 14.

`ferramentas/limpar_testes.sql` apaga reservas e PIX de teste antes de divulgar (confere com SELECT antes).

- A consulta da lista não expõe os nomes dos contribuintes.
- Só e-mails da tabela `admins` leem, confirmam, descartam e lançam.
- `js/config.js` tem a URL e a chave **anon**, que é pública por definição; quem protege os dados são as regras do banco.
- Se falhar o catálogo, a configuração ou o resumo, a lista fica em modo de consulta. Os itens de contingência podem estar desatualizados.
- No plano gratuito o projeto **pausa após ~7 dias sem acesso**. Se acontecer, entrem no dashboard do Supabase e cliquem em *Restore*.

### Configuração de login (uma vez, no dashboard do Supabase)

**Authentication → URL Configuration**

- Site URL: `https://marciojnr.github.io/casa-nova-mmj/`
- Redirect URLs: `https://marciojnr.github.io/casa-nova-mmj/painel.html`

O e-mail padrão do Supabase envia poucos links por hora; para dois admins é suficiente.

## Painel: o que dá para fazer

- **Leitura do e-mail:** faixa no topo diz se o script do Gmail está vivo ("ok, há 3 min"), com erro, ou parado há mais de 30 min.
- **Café e lista:** data e horário do café (aparecem no topo do site com "Adicionar à agenda") e **Encerrar a lista**, que para as reservas e mostra um agradecimento no site.
- **Agradecimentos:** quem deu o quê, agrupado por pessoa, com **Copiar mensagem** pronta para o WhatsApp, e **Exportar planilha (CSV)** com tudo (abre no Excel/Google Planilhas).
- **Mural de fotos:** suba a foto com a **data em que foi tirada**; o mural mostra as fotos inteiras, em ordem cronológica, com o mês (ao tocar, a foto abre grande), no fim do site em "A casa ficando pronta". A foto é reduzida no próprio celular antes de enviar.
- Reservas, PIX recebidos, itens da lista e lançamentos manuais (seções descritas abaixo).

Proteção contra brincadeira: cada navegador pode ter até 5 reservas aguardando, e cada conexão até 10;
reservas de PIX sem pagamento expiram em 24 h.

## PIX automático (e-mail do Nubank)

Um script gratuito no Gmail (Google Apps Script) lê, a cada 5 minutos, os e-mails do Nubank
**"Recebemos sua transferência via Pix"** e envia **só o valor e a data** para o Supabase.
O banco confere pelos centavos:

| Situação | Resultado |
|---|---|
| Uma reserva aguardando com o mesmo valor | Confirmada sozinha |
| Centavos de um presente, sem reserva (a pessoa não tocou em "Fiz o PIX") | Criada já confirmada, se houver partes livres |
| Valor redondo, valor que não fecha, presente sem partes livres, arquivado ou duas reservas iguais | Vai para **PIX recebidos → revisar** no painel |

**Ordem não importa:** se a pessoa só toca em "Fiz o PIX" depois que o script já leu o PIX (até 24 h depois),
o aviso é ligado ao PIX que já entrou (mesmo presente, mesmas partes, mesmo valor): o nome aparece no painel
e não nasce uma reserva duplicada. Contribuição livre avisada depois também tira o PIX de "revisar".
Quem paga e nunca toca em "Fiz o PIX" não fica pendente: o PIX vira contribuição confirmada (sem nome).

**Reserva sem pagamento expira em 24 h:** a cada 15 minutos o banco libera reservas de PIX aguardando há mais de 24 h
(aparecem em "Descartados" como "Expirou"). "Entregar no dia" nunca expira. Se o PIX chegar depois (até 7 dias),
a reserva expirada é reaproveitada e confirmada com o nome de quem avisou, desde que ainda haja partes livres.

Segurança:
- O script só aceita e-mails de `todomundo@nubank.com.br` que **passaram no DMARC** (autenticação verificada pelo próprio Gmail), então e-mail falso não confirma nada.
- A função do banco exige um **segredo** que fica só nas propriedades do script; no banco fica apenas o hash (SHA-256). O segredo nunca aparece no repositório.
- Valores redondos nunca viram presente sozinhos (a conta é pessoal; pode ser um PIX qualquer).

### Instalação (uns 5 minutos, uma vez)

1. Entre em **script.google.com** com a conta do Gmail que recebe os e-mails do Nubank → **Novo projeto**.
2. Apague o conteúdo e cole o arquivo `ferramentas/apps-script/Codigo.gs`. Salve (nome sugerido: "MMJ PIX").
3. No menu de funções, escolha **testarLeitura** → **Executar** → autorize o acesso ao Gmail.
   No **Registro de execução** devem aparecer os PIX recentes com valor (ex.: `R$ 1.00`). Se aparecer
   "NÃO LIDO", me mande a mensagem.
4. Escolha **configurar** → **Executar**. O registro mostra um `INSERT INTO public.configuracao_privada ...`.
5. Copie esse SQL e rode **uma vez** no **SQL Editor do Supabase**.
6. Escolha **testarAviso** → **Executar** e autorize o envio de e-mails. Chega um e-mail "[MMJ] Presente confirmado: Teste do aviso".
7. Pronto. Só PIX recebidos **depois** do passo 4 são considerados. Para desligar, rode **desligar**.

**Avisos por e-mail:** a cada PIX confirmado ("[MMJ] Presente confirmado: Quadros (1 parte)") ou que precise de
revisão ("[MMJ] PIX para revisar"). Por padrão vão para o seu e-mail; para avisar também outra pessoa, em
**Configurações do projeto → Propriedades do script** crie `NOTIFICAR` com os e-mails separados por vírgula
(ficam só lá, fora do repositório).

**Atualizando o script:** quando houver versão nova de `Codigo.gs`, apague o conteúdo no Apps Script, cole a nova
e salve. Não precisa rodar `configurar` de novo nem o SQL (o segredo continua o mesmo).

O que já foi lido fica com o rótulo **MMJ processado** no Gmail.

## Itens da lista (pelo painel)

Os itens agora ficam no banco e são cuidados em **Itens da lista**, no painel:

- **Novo item / Editar:** nome, cômodo, descrição, valor total, em quantas partes, link do modelo e ordem.
  O painel mostra o valor de cada parte e avisa se o valor não divide certinho.
- **Código dos centavos:** gerado sozinho no cadastro (próximo número livre) e travado depois, para um PIX antigo nunca apontar para outro item.
- **Partes:** não dá para ficar abaixo do que já foi reservado ou confirmado.
- **Arquivar:** tira o item do site (e o desenho da planta), mas mantém o histórico; dá para restaurar.
- Itens novos aparecem na planta como um presentinho genérico no cômodo (os 40 originais têm desenho próprio em `js/moveis.js`).

O `presentes.json` continua guardando cômodos, dados do PIX e "Já ganhamos", e a lista de itens dele vira só o **plano B**
(usada se o Supabase estiver fora do ar; pode ficar desatualizada).

## Adicionando ou mudando itens (modo antigo, plano B)

Item novo: adicione no `presentes.json` **e** rode no SQL Editor uma linha como
`INSERT INTO public.presentes (id, cotas) VALUES ('novo-id', 3);`


Cada presente tem:

| Campo | O que é |
|---|---|
| `id` | identificador único, sem espaço nem acento (ex.: `sl-tapete`) |
| `comodo` | um dos ids em `comodos`: `cozinha`, `sala`, `varanda`, `suite`, `quarto`, `banheiros`, `servico`, `extras` |
| `nome`, `descricao` | texto do card |
| `valor` | valor total em reais |
| `cotas` | em quantas partes dividir (use `1` para item inteiro). Valor da cota = `valor / cotas` |
| `cotasPresenteadas` | plano B: só é usado se o Supabase estiver fora do ar (o normal é marcar pelo painel) |
| `codigo` | número único de 1 a 99, vira os centavos do PIX (não mude depois de divulgar) |
| `link` | opcional: link do modelo na loja (botão "Ver um modelo na loja"). Hoje são buscas no Mercado Livre; troquem pelo link do produto escolhido |

Para o presente aparecer na planta, ele precisa de um desenho em `js/moveis.js` com o mesmo `id`.
Item sem desenho funciona normalmente, só não aparece na planta.

Cada cômodo em `comodos` tem uma `cor` (hex) usada nos chips e cards.

`jaGanhamos` é a lista de presentes que já chegaram por fora (panelas, cortinas).

## Antes de cada commit

Rode `python ferramentas/versionar.py`. Ele atualiza o `?v=...` dos CSS/JS nos HTML com um hash do conteúdo,
para ninguém ficar preso numa versão antiga guardada pelo navegador (o GitHub Pages manda guardar por até 10 minutos).

## Rodando localmente

O `fetch` do JSON não funciona abrindo o arquivo direto (`file://`). Suba um servidor:

```bash
python -m http.server 8080
# ou
npx serve .
```

## Publicando no GitHub Pages

```bash
git init
git add .
git commit -m "Lista de presentes da casa nova"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/casa-nova-mmj.git
git push -u origin main
```

No repositório: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
O site fica em `https://SEU_USUARIO.github.io/casa-nova-mmj/`.

## Sobre o PIX

- Use sempre uma **chave aleatória**: ela fica visível para qualquer pessoa com o link.
- O QR Code é estático e traz valor, nome do recebedor, cidade e uma descrição curta do item (ex.: `MMJ Jogo de facas x2`).
- O nome de quem pagou aparece automaticamente no extrato de vocês.
- Antes de divulgar, façam um PIX de teste de R$ 1 pela opção "qualquer valor" para conferir se o banco lê tudo certinho.
