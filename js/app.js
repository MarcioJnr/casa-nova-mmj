/**
 * Lista de presentes da casa nova MMJ.
 * Carrega data/presentes.json, desenha a planta, os cards e o modal de PIX.
 */
(function () {
  'use strict';

  const CAMINHO_DADOS = 'data/presentes.json';
  const CHAVE_STORAGE = 'mmj-meus-presentes';
  const PERCENTUAL_TOTAL = 100;
  const TODOS = 'todos';
  const ID_LIVRE = 'livre';
  const CORRECAO_QR = 'M';
  const TAMANHO_CELULA_QR = 4;
  const MARGEM_QR = 2;
  const DURACAO_CONFETE_MS = 3200;
  const QUANTIDADE_CONFETE = 140;
  const CORES_CONFETE = ['#2b59a6', '#c8643b', '#d49a2a', '#4f8f83', '#b65c6f', '#e8dcc7'];
  const CHANCE_PIZZA = 0.18;
  const ATRASO_ROLAGEM_MS = 1500;
  const CENTAVOS_POR_REAL = 100;
  const PADRAO_LINK = /^https:\/\//i;
  const COR_PADRAO = '#5b6683';
  const PADRAO_COR = /^#[0-9a-f]{3,8}$/i;
  const TEMPO_FEEDBACK_COPIA_MS = 1800;

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moedaCurta = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  const $ = function (seletor) { return document.querySelector(seletor); };

  const estado = { dados: null, filtro: TODOS, planta: null, meus: lerMeus() };

  /** Escapa texto vindo do JSON antes de entrar em HTML. */
  function esc(texto) {
    return String(texto).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function formatar(valor) {
    return Number.isInteger(valor) ? moedaCurta.format(valor) : moeda.format(valor);
  }

  function lerMeus() {
    try { return JSON.parse(localStorage.getItem(CHAVE_STORAGE)) || {}; } catch (e) { return {}; }
  }

  function salvarMeu(id, cotas) {
    estado.meus[id] = (estado.meus[id] || 0) + cotas;
    try { localStorage.setItem(CHAVE_STORAGE, JSON.stringify(estado.meus)); } catch (e) { /* sem storage, segue a vida */ }
  }

  /** Centavos que identificam o presente no extrato do PIX (código 1 = R$ 0,01). */
  function centavosIdentificador(item) {
    const codigo = Number(item.codigo) || 0;
    return codigo > 0 && codigo < CENTAVOS_POR_REAL ? codigo / CENTAVOS_POR_REAL : 0;
  }

  function valorCota(item) { return Math.round((item.valor / item.cotas) * 100) / 100; }
  function restantes(item) { return Math.max(0, item.cotas - item.cotasPresenteadas); }
  function corComodo(id) {
    const c = estado.dados.comodos.find(function (x) { return x.id === id; });
    return c && PADRAO_COR.test(c.cor || '') ? c.cor : COR_PADRAO;
  }

  function nomeComodo(id) {
    const c = estado.dados.comodos.find(function (x) { return x.id === id; });
    return c ? c.nome : '';
  }

  /** Percentual presenteado por cômodo e geral, em valor. */
  function calcularProgresso() {
    const porComodo = {};
    const somas = {};
    let total = 0;
    let dado = 0;
    estado.dados.presentes.forEach(function (p) {
      const recebido = valorCota(p) * Math.min(p.cotas, p.cotasPresenteadas);
      somas[p.comodo] = somas[p.comodo] || { total: 0, dado: 0 };
      somas[p.comodo].total += p.valor;
      somas[p.comodo].dado += recebido;
      total += p.valor;
      dado += recebido;
    });
    Object.keys(somas).forEach(function (id) {
      porComodo[id] = somas[id].total ? (somas[id].dado / somas[id].total) * PERCENTUAL_TOTAL : 0;
    });
    return { porComodo: porComodo, geral: total ? (dado / total) * PERCENTUAL_TOTAL : 0 };
  }

  function renderProgresso() {
    const progresso = calcularProgresso();
    const pct = Math.round(progresso.geral);
    const completos = estado.dados.presentes.filter(function (p) { return restantes(p) === 0; }).length;
    $('#pct-geral').textContent = pct + '%';
    $('#barra-geral').style.width = progresso.geral + '%';
    $('#legenda-geral').textContent = completos === 0
      ? 'Nenhum presente completo ainda. Quem vai ser o primeiro?'
      : completos + ' de ' + estado.dados.presentes.length + ' presentes completos. Obrigado!';
    const nomes = {};
    estado.dados.comodos.forEach(function (c) { nomes[c.id] = c.nome; });
    const itens = {};
    estado.dados.presentes.forEach(function (p) { itens[p.id] = { cotas: p.cotas, dadas: p.cotasPresenteadas }; });
    estado.planta.atualizar(progresso.porComodo, nomes, itens);
  }

  function renderChips() {
    const contagem = {};
    estado.dados.presentes.forEach(function (p) {
      if (restantes(p) > 0) contagem[p.comodo] = (contagem[p.comodo] || 0) + 1;
    });
    const opcoes = [{ id: TODOS, nome: 'Todos' }].concat(estado.dados.comodos);
    $('#chips').innerHTML = opcoes.map(function (c) {
      const n = c.id === TODOS
        ? estado.dados.presentes.filter(function (p) { return restantes(p) > 0; }).length
        : (contagem[c.id] || 0);
      const cor = c.id === TODOS ? 'var(--ink)' : corComodo(c.id);
      return '<button type="button" class="chip" style="--c:' + cor + '" data-filtro="' + esc(c.id) + '" aria-pressed="' + (estado.filtro === c.id) + '">'
        + esc(c.nome) + '<small>' + n + '</small></button>';
    }).join('');
  }

  function renderCotas(item) {
    const minhas = estado.meus[item.id] || 0;
    let html = '';
    for (let i = 0; i < item.cotas; i++) {
      const dada = i < item.cotasPresenteadas;
      const minha = !dada && i < item.cotasPresenteadas + minhas;
      html += '<span class="cota' + (dada ? ' dada' : '') + (minha ? ' minha' : '') + '"></span>';
    }
    return '<div class="cotas" aria-label="' + item.cotasPresenteadas + ' de ' + item.cotas + ' cotas presenteadas">' + html + '</div>';
  }

  function renderGrade() {
    const lista = estado.dados.presentes
      .filter(function (p) { return estado.filtro === TODOS || p.comodo === estado.filtro; })
      .slice()
      .sort(function (a, b) { return (restantes(a) === 0) - (restantes(b) === 0); });

    $('#titulo-lista').textContent = estado.filtro === TODOS ? 'Todos os presentes' : nomeComodo(estado.filtro);

    if (!lista.length) {
      $('#grade').innerHTML = '<p class="vazio">Nada por aqui ainda.</p>';
      return;
    }

    $('#grade').innerHTML = lista.map(function (p) {
      const falta = restantes(p);
      const completo = falta === 0;
      const meu = estado.meus[p.id];
      const detalhe = p.cotas > 1
        ? p.cotas + ' partes de ' + formatar(valorCota(p))
        : 'Presente inteiro';
      return '<article class="item' + (completo ? ' completo' : '') + '" style="--c:' + corComodo(p.comodo) + '">'
        + '<p class="item-comodo">' + esc(nomeComodo(p.comodo)) + '</p>'
        + '<h3>' + esc(p.nome) + '</h3>'
        + '<p class="item-desc">' + esc(p.descricao || '') + '</p>'
        + (PADRAO_LINK.test(p.link || '')
          ? '<a class="link-loja" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">Ver um modelo na loja</a>'
          : '')
        + (meu ? '<p class="selo">Você presenteou</p>' : '')
        + (p.cotas > 1 ? renderCotas(p) : '')
        + '<div class="item-rodape">'
        + '<p class="preco">' + formatar(p.valor) + '<small>' + esc(detalhe) + '</small></p>'
        + (completo
          ? '<button type="button" class="botao" disabled>Já foi!</button>'
          : '<button type="button" class="botao" data-presentear="' + esc(p.id) + '">Presentear</button>')
        + '</div></article>';
    }).join('');
  }

  function renderJaGanhamos() {
    const itens = estado.dados.jaGanhamos || [];
    $('#ja-ganhamos').innerHTML = itens.length
      ? itens.map(function (g) {
        return '<li><strong>' + esc(g.nome) + '</strong><span>' + esc(g.de || '') + '</span></li>';
      }).join('')
      : '<li>Ainda nada por aqui.</li>';
  }

  function filtrar(id, rolar, mover) {
    estado.filtro = id;
    estado.planta.destacar(id === TODOS ? null : id);
    if (mover) estado.planta.irPara(id);
    renderChips();
    renderGrade();
    if (rolar) setTimeout(function () { $('#lista').scrollIntoView({ block: 'start' }); }, ATRASO_ROLAGEM_MS);
  }

  /* ---------- Modal de PIX ---------- */

  function gerarQr(texto) {
    const qr = qrcode(0, CORRECAO_QR);
    qr.addData(texto);
    qr.make();
    return qr.createSvgTag({ cellSize: TAMANHO_CELULA_QR, margin: MARGEM_QR, scalable: true });
  }

  function abrirModal() {
    const modal = $('#modal');
    if (typeof modal.showModal === 'function') {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
  }

  function fecharModal() {
    const modal = $('#modal');
    if (typeof modal.close === 'function') modal.close(); else modal.removeAttribute('open');
  }

  /** Abre o modal para um item (com cotas) ou para contribuição livre. */
  function presentear(item, valorLivre) {
    const livre = !item;
    const cota = livre ? valorLivre : valorCota(item);
    const maximo = livre ? 1 : restantes(item);
    let quantidade = 1;

    function montar() {
      const centavos = livre ? 0 : centavosIdentificador(item);
      const total = Math.round((cota * quantidade + centavos) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL;
      const descricao = livre
        ? 'MMJ contribuicao livre'
        : 'MMJ ' + item.nome + (quantidade > 1 ? ' x' + quantidade : '');
      const codigo = Pix.gerar({
        chave: estado.dados.pix.chave,
        nome: estado.dados.pix.nome,
        cidade: estado.dados.pix.cidade,
        valor: total,
        descricao: descricao
      });

      $('#modal-corpo').innerHTML =
        '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
        + '<p class="item-comodo">' + (livre ? 'Contribuição livre' : esc(nomeComodo(item.comodo))) + '</p>'
        + '<h2 id="modal-titulo">' + (livre ? 'Valor escolhido por você' : esc(item.nome)) + '</h2>'
        + (!livre && item.cotas > 1
          ? '<div class="passo"><div><p>Quantas partes?</p><p class="dica">' + formatar(cota) + ' cada · faltam ' + maximo + '</p></div>'
            + '<div class="passo-ctrl"><button type="button" data-menos aria-label="Menos uma parte"' + (quantidade <= 1 ? ' disabled' : '') + '>−</button>'
            + '<output aria-live="polite">' + quantidade + '</output>'
            + '<button type="button" data-mais aria-label="Mais uma parte"' + (quantidade >= maximo ? ' disabled' : '') + '>+</button></div></div>'
          : '')
        + '<p class="total">' + moeda.format(total) + '</p>'
        + '<div class="qr" aria-label="QR Code PIX de ' + moeda.format(total) + '">' + gerarQr(codigo) + '</div>'
        + '<div class="copia"><p class="dica">Ou use o PIX copia e cola:</p><code id="codigo-pix">' + esc(codigo) + '</code>'
        + '<button type="button" class="botao fantasma" data-copiar>Copiar código PIX</button></div>'
        + '<p class="dica">O valor já vem preenchido.' + (centavos ? ' Os centavos no final ajudam a gente a saber qual foi o presente.' : '')
        + ' Seu nome aparece pra gente no PIX, e se quiser deixar um recadinho na mensagem, a gente vai adorar.</p>'
        + '<div class="acoes"><button type="button" class="botao fantasma" data-fechar>Agora não</button>'
        + '<button type="button" class="botao sol" data-feito>Fiz o PIX!</button></div>';

      const menos = $('#modal-corpo [data-menos]');
      const mais = $('#modal-corpo [data-mais]');
      if (menos) menos.addEventListener('click', function () { quantidade = Math.max(1, quantidade - 1); montar(); $('#modal-corpo [data-menos]').focus(); });
      if (mais) mais.addEventListener('click', function () { quantidade = Math.min(maximo, quantidade + 1); montar(); $('#modal-corpo [data-mais]').focus(); });
      $('#modal-corpo [data-copiar]').addEventListener('click', function (e) { copiar(codigo, e.currentTarget); });
      $('#modal-corpo [data-feito]').addEventListener('click', function () { concluir(item, quantidade); });
    }

    montar();
    abrirModal();
  }

  function copiar(texto, botao) {
    const original = botao.textContent;
    function avisar(msg) {
      botao.textContent = msg;
      setTimeout(function () { botao.textContent = original; }, TEMPO_FEEDBACK_COPIA_MS);
    }
    function alternativo() {
      const area = document.createElement('textarea');
      area.value = texto;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      botao.parentNode.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      area.remove();
      avisar(ok ? 'Copiado!' : 'Selecione o código acima');
    }
    try {
      navigator.clipboard.writeText(texto).then(function () { avisar('Copiado!'); }, alternativo);
    } catch (e) {
      alternativo();
    }
  }

  function concluir(item, quantidade) {
    if (item) salvarMeu(item.id, quantidade);
    $('#modal-corpo').innerHTML =
      '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
      + '<div class="obrigado"><p class="grande">Muito obrigado!</p>'
      + '<h2 id="modal-titulo">A casa ficou um pouquinho mais completa</h2>'
      + '<p class="dica">Assim que o PIX chegar, a gente marca na lista e o presente aparece na planta. Te esperamos no café!</p></div>'
      + '<button type="button" class="botao" data-fechar>Voltar pra lista</button>';
    soltarConfete();
    estado.planta.comemorar();
    estado.planta.falar('Valeu demais!');
    renderGrade();
  }

  /* ---------- Confete ---------- */

  /** Fatia de pizza para o confete. */
  function desenharPizza(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-9, -8);
    ctx.quadraticCurveTo(0, -13, 9, -8);
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e09f3e';
    ctx.beginPath();
    ctx.moveTo(-9, -8);
    ctx.quadraticCurveTo(0, -13, 9, -8);
    ctx.stroke();
    ctx.fillStyle = '#d62828';
    [[-3, -3], [3, -2], [0, 4]].forEach(function (c) {
      ctx.beginPath();
      ctx.arc(c[0], c[1], 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function soltarConfete() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = $('#confete');
    const modal = $('#modal');
    (modal.open ? modal : document.body).appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const largura = window.innerWidth;
    const altura = window.innerHeight;
    canvas.width = largura * dpr;
    canvas.height = altura * dpr;
    ctx.scale(dpr, dpr);

    const pecas = [];
    for (let i = 0; i < QUANTIDADE_CONFETE; i++) {
      pecas.push({
        x: largura / 2 + (Math.random() - 0.5) * largura * 0.3,
        y: altura * 0.55,
        vx: (Math.random() - 0.5) * 14,
        vy: -Math.random() * 16 - 6,
        giro: Math.random() * Math.PI,
        vGiro: (Math.random() - 0.5) * 0.3,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        cor: CORES_CONFETE[i % CORES_CONFETE.length],
        pizza: Math.random() < CHANCE_PIZZA
      });
    }

    const inicio = performance.now();
    function quadro(agora) {
      const decorrido = agora - inicio;
      ctx.clearRect(0, 0, largura, altura);
      pecas.forEach(function (p) {
        p.vy += 0.35;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.giro += p.vGiro;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - decorrido / DURACAO_CONFETE_MS);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.giro);
        if (p.pizza) desenharPizza(ctx); else {
          ctx.fillStyle = p.cor;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.giro)));
        }
        ctx.restore();
      });
      if (decorrido < DURACAO_CONFETE_MS) requestAnimationFrame(quadro);
      else ctx.clearRect(0, 0, largura, altura);
    }
    requestAnimationFrame(quadro);
  }

  /* ---------- Eventos ---------- */

  function ligarEventos() {
    $('#chips').addEventListener('click', function (e) {
      const chip = e.target.closest('[data-filtro]');
      if (chip) filtrar(chip.dataset.filtro, false, true);
    });

    $('#grade').addEventListener('click', function (e) {
      const botao = e.target.closest('[data-presentear]');
      if (!botao) return;
      const item = estado.dados.presentes.find(function (p) { return p.id === botao.dataset.presentear; });
      if (item) presentear(item);
    });

    $('#modal').addEventListener('click', function (e) {
      if (e.target.closest('[data-fechar]') || e.target === $('#modal')) fecharModal();
    });

    $('#form-livre').addEventListener('submit', function (e) {
      e.preventDefault();
      const valor = Math.round(parseFloat(String($('#valor-livre').value).replace(',', '.')));
      if (!(valor >= 1)) {
        $('#erro-livre').textContent = 'Digite um valor a partir de R$ 1.';
        return;
      }
      $('#erro-livre').textContent = '';
      presentear(null, valor);
    });
  }

  function iniciar(dados) {
    estado.dados = dados;
    $('#casal').textContent = dados.casal.nomes;
    estado.planta = Planta.criar($('#planta'), {
      aoSelecionar: function (id) { filtrar(id, true, true); }
    });
    renderJaGanhamos();
    filtrar(TODOS, false, false);
    setTimeout(function () { estado.planta.falar('Bem-vindos!'); }, 900);
    // Pequeno atraso para a planta "encher" com animação depois de desenhada.
    requestAnimationFrame(function () { requestAnimationFrame(renderProgresso); });
  }

  ligarEventos();
  fetch(CAMINHO_DADOS, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(iniciar)
    .catch(function () {
      $('#grade').innerHTML = '<p class="vazio">Não conseguimos carregar a lista agora. Atualize a página em instantes.</p>';
      $('#legenda-geral').textContent = 'Lista indisponível no momento.';
    });
})();
