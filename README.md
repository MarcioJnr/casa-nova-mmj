# Casa nova MMJ 🏠

Lista de presentes interativa do chá de casa nova da Maísa e do Márcio.
Quem visita toca num cômodo da planta, escolhe um presente (inteiro ou em cotas) e paga com um QR Code PIX que já vem com o valor certo.
Conforme os presentes chegam, o piso de cada cômodo vai sendo pintado e os móveis aparecem na planta, enquanto os mascotes MMJ passeiam pela casa.

Easter eggs: toque nos mascotes (chapéus azuis 🇲🇽) e no guarda-chuva amarelo esquecido no corredor.

HTML, CSS e JS puros, sem build. Roda direto no GitHub Pages.

## Estrutura

```
index.html              página
css/estilo.css          estilos (tema claro e escuro automáticos)
js/app.js               cards, filtros, modal de PIX, confete
js/pix.js               gerador de BR Code (PIX copia e cola, padrão EMV + CRC16)
js/planta.js            planta baixa em SVG, pisos, mascotes e easter eggs
js/moveis.js            desenhos dos móveis (um por presente, chave = id do presente)
js/vendor/qrcode.js     qrcode-generator 1.4.4 (MIT, Kazuhiko Arase)
data/presentes.json     ✏️ tudo que vocês editam fica aqui
```

## Marcando um presente como dado

Quando chegar um PIX, abram `data/presentes.json`, achem o item e aumentem `cotasPresenteadas`:

```json
{ "id": "cz-jantar", "nome": "Aparelho de jantar", "valor": 300, "cotas": 6, "cotasPresenteadas": 2 }
```

Depois é só commitar e dar push. O GitHub Pages atualiza em cerca de 1 minuto.
Dá pra fazer pelo celular, editando o arquivo direto no site do GitHub (ícone de lápis).

Dica: entre sábado e domingo, atualizem a lista para a família dela ver o que já foi dado.

## Adicionando ou mudando itens

Cada presente tem:

| Campo | O que é |
|---|---|
| `id` | identificador único, sem espaço nem acento (ex.: `sl-tapete`) |
| `comodo` | um dos ids em `comodos`: `cozinha`, `sala`, `varanda`, `suite`, `quarto`, `banheiros`, `servico`, `extras` |
| `nome`, `descricao` | texto do card |
| `valor` | valor total em reais |
| `cotas` | em quantas partes dividir (use `1` para item inteiro). Valor da cota = `valor / cotas` |
| `cotasPresenteadas` | quantas cotas já foram pagas |

Para o presente aparecer na planta, ele precisa de um desenho em `js/moveis.js` com o mesmo `id`.
Item sem desenho funciona normalmente, só não aparece na planta.

Cada cômodo em `comodos` tem uma `cor` (hex) usada nos chips e cards.

`jaGanhamos` é a lista de presentes que já chegaram por fora (panelas, cortinas).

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
