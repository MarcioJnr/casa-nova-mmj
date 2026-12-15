/**
 * Planta baixa interativa em SVG, desenhada a partir da planta real da casa.
 * O piso de cada cômodo vai sendo "pintado" conforme os presentes chegam,
 * os móveis aparecem quando o presente é completado e os mascotes MMJ passeiam pela casa.
 * Expõe window.Planta.criar(container, opcoes).
 */
(function (global) {
  'use strict';

  const PERCENTUAL_MAXIMO = 100;
  const DURACAO_PISO_MS = 1400;
  const DURACAO_FALA_MS = 2600;
  const DURACAO_PULO_MS = 1400;
  const ATRASO_MOVEL_MS = 90;
  const ALTURA_ROTULO = 32;
  const LARGURA_CARACTERE = 10.5;
  const PADDING_ROTULO = 26;
  const LARGURA_CARACTERE_FALA = 10;
  const PADDING_FALA = 28;
  const DESTINO_PADRAO = [400, 205];

  // Coordenadas em unidades da planta (viewBox), aproximadas do desenho original.
  const COMODOS = [
    { id: 'varanda', nome: 'Varanda', d: 'M0 0H105V245H0Z', caixa: [0, 0, 105, 245], piso: 'deck', rotulo: [78, 236], vertical: true, destino: [52, 175], fala: 'Hora da rede!' },
    { id: 'sala', nome: 'Sala', d: 'M105 0H500V245H505V360H245V245H105Z', caixa: [105, 0, 400, 360], piso: 'madeira', rotulo: [342, 10], destino: DESTINO_PADRAO, fala: 'Sofá, chegamos!' },
    { id: 'cozinha', nome: 'Cozinha', d: 'M500 0H750V245H500Z', caixa: [500, 0, 250, 245], piso: 'azulejo', rotulo: [508, 206], destino: [698, 238], fala: 'Cheirinho de almoço!' },
    { id: 'servico', nome: 'Serviço', d: 'M750 0H940V130H750Z', caixa: [750, 0, 190, 130], piso: 'terracota', rotulo: [758, 96], destino: [845, 126], fala: 'Partiu lavar roupa?' },
    { id: 'banheiros', nome: 'Banho', d: 'M0 245H245V360H0Z', caixa: [0, 245, 245, 115], piso: 'azulejo', rotulo: [8, 324], destino: [210, 352], fala: 'Toalha limpa, por favor!' },
    { id: 'banheiros', nome: 'Banho', d: 'M505 245H750V360H505Z', caixa: [505, 245, 245, 115], piso: 'azulejo', rotulo: [513, 324] },
    { id: 'suite', nome: 'Suíte', d: 'M0 360H370V620H0Z', caixa: [0, 360, 370, 260], piso: 'madeira', rotulo: [8, 368], destino: [300, 565], fala: 'Nosso cantinho!' },
    { id: 'quarto', nome: 'Escritório', d: 'M370 360H750V620H370Z', caixa: [370, 360, 380, 260], piso: 'madeira', rotulo: [600, 368], destino: [455, 530], fala: 'Escritório do dev!' }
  ];

  // Lugares livres em cada cômodo para itens cadastrados pelo painel (sem desenho próprio).
  const VAGAS_GENERICAS = {
    sala: [[300, 300], [360, 300], [420, 300], [470, 300], [300, 335], [360, 335]],
    cozinha: [[725, 215], [690, 95], [545, 80], [725, 175]],
    varanda: [[22, 172]],
    suite: [[285, 420], [285, 470], [30, 440], [30, 500]],
    quarto: [[485, 440], [485, 500], [620, 425], [735, 435]],
    banheiros: [[150, 292], [655, 300]],
    servico: [[775, 240], [775, 300], [775, 360], [775, 420]]
  };
  const NS_SVG = 'http://www.w3.org/2000/svg';
  const PRESENTE_GENERICO =
    '<rect x="-11" y="-7" width="22" height="16" rx="2" fill="#d9774f" stroke="#a5532f" stroke-width="1.5"/>'
    + '<rect x="-13" y="-11" width="26" height="6" rx="2" fill="#c0504d" stroke="#8e3533" stroke-width="1.5"/>'
    + '<line x1="0" y1="-11" x2="0" y2="9" stroke="#fff" stroke-width="3"/>'
    + '<path d="M0 -11C-4 -18 -11 -16 -7 -12ZM0 -11C4 -18 11 -16 7 -12Z" fill="#8e3533"/>';

  const FALAS_EXTRAS = { todos: 'Bem-vindos!', extras: 'Obrigado pelo carinho!' };

  const PADROES =
    '<pattern id="piso-azulejo" width="40" height="40" patternUnits="userSpaceOnUse">'
    + '<rect width="40" height="40" fill="#e8f1ff"/><rect width="40" height="40" fill="none" stroke="#fff" stroke-width="2"/>'
    + '<circle cx="20" cy="20" r="5" fill="#2a5db0"/><circle cx="20" cy="9" r="4" fill="#6d8fc9"/><circle cx="31" cy="20" r="4" fill="#6d8fc9"/>'
    + '<circle cx="20" cy="31" r="4" fill="#6d8fc9"/><circle cx="9" cy="20" r="4" fill="#6d8fc9"/>'
    + '<circle cx="0" cy="0" r="6" fill="#d9a23c"/><circle cx="40" cy="0" r="6" fill="#d9a23c"/><circle cx="0" cy="40" r="6" fill="#d9a23c"/><circle cx="40" cy="40" r="6" fill="#d9a23c"/></pattern>'
    + '<pattern id="piso-madeira" width="80" height="20" patternUnits="userSpaceOnUse">'
    + '<rect width="80" height="20" fill="#f6cf98"/><line x1="0" y1="19.5" x2="80" y2="19.5" stroke="#e0ad6c" stroke-width="1.5"/>'
    + '<line x1="52" y1="0" x2="52" y2="20" stroke="#e0ad6c" stroke-width="1.5"/><path d="M8 7Q20 5 30 8" stroke="#ebbd80" fill="none"/></pattern>'
    + '<pattern id="piso-deck" width="100" height="16" patternUnits="userSpaceOnUse">'
    + '<rect width="100" height="16" fill="#e3a66b"/><line x1="0" y1="15" x2="100" y2="15" stroke="#b97a40" stroke-width="2"/></pattern>'
    + '<pattern id="piso-terracota" width="30" height="30" patternUnits="userSpaceOnUse">'
    + '<rect width="30" height="30" fill="#f7a072"/><rect width="30" height="30" fill="none" stroke="#fff4e6" stroke-width="2"/></pattern>'
    + '<pattern id="hachura" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
    + '<line x1="0" y1="0" x2="0" y2="12" stroke="#d8cfc0" stroke-width="2"/></pattern>';

  const SOMBRERO =
    '<g class="sombrero"><ellipse cx="0" cy="-70" rx="31" ry="7" fill="#3fa7d6" stroke="#d4a017" stroke-width="2"/>'
    + '<path d="M-12 -72Q-11 -93 0 -93Q11 -93 12 -72Z" fill="#3fa7d6" stroke="#d4a017" stroke-width="2"/>'
    + '<circle cx="-20" cy="-70" r="1.8" fill="#d4a017"/><circle cx="-8" cy="-68" r="1.8" fill="#d4a017"/><circle cx="8" cy="-68" r="1.8" fill="#d4a017"/><circle cx="20" cy="-70" r="1.8" fill="#d4a017"/></g>';

  // Mascotes desenhados a partir das fotos do casal (pés na origem).
  const MARCIO =
    '<g class="mascote" transform="translate(24 0)"><g class="corpo">'
    + '<ellipse cx="0" cy="0" rx="18" ry="5" fill="rgba(0,0,0,.18)"/>'
    + '<rect x="-10" y="-15" width="8" height="15" rx="3" fill="#3d405b"/><rect x="2" y="-15" width="8" height="15" rx="3" fill="#3d405b"/>'
    + '<rect x="-23" y="-39" width="8" height="21" rx="4" fill="#a8714f"/><rect x="15" y="-39" width="8" height="21" rx="4" fill="#a8714f"/>'
    + '<rect x="-17" y="-43" width="34" height="32" rx="12" fill="#22304a"/>'
    + '<circle cx="0" cy="-57" r="17" fill="#a8714f"/>'
    + '<circle cx="-14" cy="-64" r="6" fill="#2b1d16"/><circle cx="-8" cy="-71" r="6.5" fill="#2b1d16"/><circle cx="1" cy="-73" r="6.5" fill="#2b1d16"/>'
    + '<circle cx="10" cy="-71" r="6.5" fill="#2b1d16"/><circle cx="15" cy="-64" r="6" fill="#2b1d16"/>'
    + '<rect x="-13" y="-61" width="11" height="8" rx="1.5" fill="rgba(255,255,255,.25)" stroke="#111" stroke-width="1.8"/>'
    + '<rect x="2" y="-61" width="11" height="8" rx="1.5" fill="rgba(255,255,255,.25)" stroke="#111" stroke-width="1.8"/>'
    + '<line x1="-2" y1="-58" x2="2" y2="-58" stroke="#111" stroke-width="1.8"/>'
    + '<path d="M-5 -49Q0 -45 5 -49" fill="none" stroke="#5a2e1f" stroke-width="1.8" stroke-linecap="round"/>'
    + '<path d="M-5 -45Q0 -37 5 -45Q0 -42 -5 -45Z" fill="#2b1d16"/>'
    + SOMBRERO + '</g></g>';

  const MAISA =
    '<g class="mascote" transform="translate(-24 0)"><g class="corpo">'
    + '<ellipse cx="0" cy="0" rx="18" ry="5" fill="rgba(0,0,0,.18)"/>'
    + '<path d="M-20 -60Q-26 -32 -18 -20H18Q26 -32 20 -60Z" fill="#6b1f33"/>'
    + '<rect x="-9" y="-15" width="7" height="15" rx="3" fill="#d8a07c"/><rect x="2" y="-15" width="7" height="15" rx="3" fill="#d8a07c"/>'
    + '<rect x="-22" y="-38" width="7" height="20" rx="3.5" fill="#d8a07c"/><rect x="15" y="-38" width="7" height="20" rx="3.5" fill="#d8a07c"/>'
    + '<path d="M-16 -42H16L19 -12H-19Z" fill="#1d1d2c"/>'
    + '<circle cx="0" cy="-56" r="16" fill="#d8a07c"/>'
    + '<path d="M-18 -54Q-18 -76 0 -75Q18 -76 18 -54Q12 -67 -1 -66Q-11 -65 -18 -54Z" fill="#6b1f33"/>'
    + '<path d="M-13 -60L-2 -59L-3 -53L-11 -53Z" fill="rgba(233,216,255,.4)" stroke="#c9a227" stroke-width="1.6"/>'
    + '<path d="M13 -60L2 -59L3 -53L11 -53Z" fill="rgba(233,216,255,.4)" stroke="#c9a227" stroke-width="1.6"/>'
    + '<path d="M-13 -60L-15 -63M13 -60L15 -63" stroke="#c9a227" stroke-width="1.6" stroke-linecap="round"/>'
    + '<path d="M-4 -47Q0 -43.5 4 -47Q0 -45.5 -4 -47Z" fill="#c1121f" stroke="#c1121f" stroke-width="1.6" stroke-linejoin="round"/>'
    + '<circle cx="-16" cy="-50" r="2.2" fill="#4f9fb5"/><circle cx="16" cy="-50" r="2.2" fill="#4f9fb5"/>'
    + SOMBRERO + '</g></g>';

  function svgRotulo(c, indice) {
    const rot = c.vertical ? ' transform="rotate(-90 ' + c.rotulo[0] + ' ' + c.rotulo[1] + ')"' : '';
    return '<g class="rotulo" data-i="' + indice + '"' + rot + '>'
      + '<rect x="' + c.rotulo[0] + '" y="' + c.rotulo[1] + '" height="' + ALTURA_ROTULO + '" rx="16"/>'
      + '<text x="' + (c.rotulo[0] + PADDING_ROTULO / 2) + '" y="' + (c.rotulo[1] + 22) + '"></text></g>';
  }

  function animarPiso(rect, caixa, alvo) {
    const inicioAltura = parseFloat(rect.getAttribute('height')) || 0;
    const fimAltura = caixa[3] * alvo;
    const reduzido = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const inicio = performance.now();
    function passo(agora) {
      // O primeiro quadro pode chegar com horário anterior ao início; sem o limite, a altura fica negativa.
      const t = reduzido ? 1 : Math.min(1, Math.max(0, (agora - inicio) / DURACAO_PISO_MS));
      const suave = 1 - Math.pow(1 - t, 3);
      const h = inicioAltura + (fimAltura - inicioAltura) * suave;
      rect.setAttribute('height', h);
      rect.setAttribute('y', caixa[1] + caixa[3] - h);
      if (t < 1) requestAnimationFrame(passo);
    }
    requestAnimationFrame(passo);
  }

  function criar(container, opcoes) {
    let html = '<svg viewBox="-14 -14 968 648" role="group" aria-label="Planta da casa. Toque num cômodo para ver os presentes dele."><defs>' + PADROES;
    COMODOS.forEach(function (c, i) {
      html += '<clipPath id="clip-' + i + '"><path d="' + c.d + '"/></clipPath>'
        + '<clipPath id="prog-' + i + '"><rect x="' + c.caixa[0] + '" y="' + (c.caixa[1] + c.caixa[3]) + '" width="' + c.caixa[2] + '" height="0"/></clipPath>';
    });
    html += '</defs><path d="M750 130H800V620H750Z" fill="url(#hachura)" class="externo"/>';

    COMODOS.forEach(function (c, i) {
      html += '<g class="comodo" tabindex="0" role="button" data-comodo="' + c.id + '" data-i="' + i + '">'
        + '<path d="' + c.d + '" class="comodo-piso"/>'
        + '<g clip-path="url(#clip-' + i + ')"><rect x="' + c.caixa[0] + '" y="' + c.caixa[1] + '" width="' + c.caixa[2] + '" height="' + c.caixa[3]
        + '" fill="url(#piso-' + c.piso + ')" clip-path="url(#prog-' + i + ')"/></g>'
        + '<path d="' + c.d + '" class="comodo-realce"/></g>';
    });

    html += '<g class="fixos">' + global.Moveis.FIXOS + '</g><g class="moveis">';
    Object.keys(global.Moveis.ITENS).forEach(function (id) {
      html += '<g class="movel pendente" data-movel="' + id + '">' + global.Moveis.ITENS[id] + '</g>';
    });
    html += '</g><g class="paredes">';
    COMODOS.forEach(function (c) { html += '<path d="' + c.d + '"/>'; });
    html += '</g><g class="rotulos">';
    COMODOS.forEach(function (c, i) { html += svgRotulo(c, i); });
    html += '</g>'
      + '<g class="mascotes-pos" style="transform:translate(' + DESTINO_PADRAO[0] + 'px,' + DESTINO_PADRAO[1] + 'px)">'
      + '<g class="escala"><g class="mascotes" role="button" tabindex="0" aria-label="Maísa e Márcio. Toque para uma surpresa">'
      + '<rect x="-52" y="-96" width="104" height="100" fill="transparent"/>' + MAISA + MARCIO
      + '<path class="coracao" d="M0 -100C-6 -110 -20 -106 -16 -94L0 -80L16 -94C20 -106 6 -110 0 -100Z" fill="#c0504d"/>'
      + '</g><g class="fala" aria-live="polite"><rect y="-142" height="34" rx="17"/><path d="M-7 -109L0 -100L7 -109Z"/><text x="0" y="-119" text-anchor="middle"></text></g></g></g></svg>';

    container.insertAdjacentHTML('afterbegin', html);
    const svg = container.querySelector('svg');
    const pos = svg.querySelector('.mascotes-pos');
    const mascotes = svg.querySelector('.mascotes');
    const fala = svg.querySelector('.fala');
    let timerFala = null;
    let timerAndar = null;
    let destinoAtual = DESTINO_PADRAO;

    function falar(texto) {
      const t = fala.querySelector('text');
      t.textContent = texto;
      fala.classList.add('visivel');
      let medida = 0;
      try { medida = t.getComputedTextLength(); } catch (e) { medida = 0; }
      const largura = (medida || texto.length * LARGURA_CARACTERE_FALA) + PADDING_FALA;
      const r = fala.querySelector('rect');
      r.setAttribute('x', -largura / 2);
      r.setAttribute('width', largura);
      fala.classList.add('visivel');
      clearTimeout(timerFala);
      timerFala = setTimeout(function () { fala.classList.remove('visivel'); }, DURACAO_FALA_MS);
    }

    // Falas trocadas por encontro (ex.: na noite de pizza, a cozinha fala de pizza).
    let falasTrocadas = {};

    function irPara(idComodo) {
      const c = COMODOS.find(function (x) { return x.id === idComodo && x.destino; });
      const destino = c ? c.destino : DESTINO_PADRAO;
      const distancia = Math.hypot(destino[0] - destinoAtual[0], destino[1] - destinoAtual[1]);
      destinoAtual = destino;
      pos.style.transform = 'translate(' + destino[0] + 'px,' + destino[1] + 'px)';
      if (distancia > 0) {
        mascotes.classList.add('andando');
        clearTimeout(timerAndar);
        timerAndar = setTimeout(function () { mascotes.classList.remove('andando'); }, 1200);
      }
      falar(falasTrocadas[idComodo] || (c ? c.fala : (FALAS_EXTRAS[idComodo] || FALAS_EXTRAS.todos)));
    }

    function ligarBotao(elemento, acao) {
      elemento.addEventListener('click', acao);
      elemento.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acao(e); }
      });
    }

    svg.querySelectorAll('.comodo').forEach(function (g) {
      ligarBotao(g, function () { opcoes.aoSelecionar(g.dataset.comodo); });
    });

    ligarBotao(mascotes, function (e) {
      e.stopPropagation();
      mascotes.classList.toggle('chapeu');
      falar(mascotes.classList.contains('chapeu') ? '¡Olé!' : 'Hasta luego, chapéu!');
    });


    function medirRotulos() {
      svg.querySelectorAll('.rotulo').forEach(function (g) {
        const texto = g.querySelector('text');
        let largura;
        try { largura = texto.getComputedTextLength(); } catch (e) { largura = 0; }
        if (!largura) largura = texto.textContent.length * LARGURA_CARACTERE;
        const rect = g.querySelector('rect');
        const fonte = parseFloat(getComputedStyle(texto).fontSize) || ALTURA_ROTULO / 1.6;
        const altura = Math.max(ALTURA_ROTULO, fonte * 1.6);
        rect.setAttribute('width', largura + PADDING_ROTULO);
        rect.setAttribute('height', altura);
        rect.setAttribute('rx', altura / 2);
        texto.setAttribute('y', parseFloat(rect.getAttribute('y')) + altura / 2 + fonte * 0.36);
      });
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(medirRotulos);
    let larguraAnterior = 0;
    const observador = new ResizeObserver(function () {
      const largura = svg.clientWidth;
      if (largura !== larguraAnterior) { larguraAnterior = largura; medirRotulos(); }
    });
    observador.observe(svg);

    return {
      /** Troca a fala de alguns cômodos: { cozinha: 'Forno ligado!' }. */
      definirFalas: function (falas) { falasTrocadas = Object.assign({}, falas); },
      /** Pinta os pisos (0 a 100), atualiza rótulos e mostra os móveis já presenteados. */
      atualizar: function (progresso, nomes, estadoItens) {
        COMODOS.forEach(function (c, i) {
          const p = Math.min(PERCENTUAL_MAXIMO, Math.max(0, progresso[c.id] || 0));
          animarPiso(svg.querySelector('#prog-' + i + ' rect'), c.caixa, p / PERCENTUAL_MAXIMO);
          svg.querySelector('.rotulo[data-i="' + i + '"] text').textContent = c.nome + (p >= PERCENTUAL_MAXIMO ? ' ✓' : '');
          svg.querySelector('.comodo[data-i="' + i + '"]').setAttribute('aria-label', (nomes[c.id] || c.nome) + ', ' + Math.round(p) + '% presenteado');
        });
        medirRotulos();

        // Itens sem desenho próprio (cadastrados pelo painel) ganham um presente genérico numa vaga do cômodo.
        const grupoMoveis = svg.querySelector('.moveis');
        const existentes = {};
        const manter = {};
        grupoMoveis.querySelectorAll('.vaga-generica').forEach(function (v) {
          existentes[v.firstChild.getAttribute('data-movel')] = v;
        });
        const usadas = {};
        Object.keys(estadoItens).forEach(function (id) {
          if (global.Moveis.ITENS[id]) return;
          const vagas = VAGAS_GENERICAS[estadoItens[id].comodo];
          const indice = usadas[estadoItens[id].comodo] || 0;
          if (!vagas || indice >= vagas.length) return;
          usadas[estadoItens[id].comodo] = indice + 1;
          let vaga = existentes[id];
          if (!vaga) {
            vaga = document.createElementNS(NS_SVG, 'g');
            vaga.setAttribute('class', 'vaga-generica');
            const movel = document.createElementNS(NS_SVG, 'g');
            movel.setAttribute('class', 'movel pendente');
            movel.setAttribute('data-movel', id);
            movel.innerHTML = PRESENTE_GENERICO;
            vaga.appendChild(movel);
            grupoMoveis.appendChild(vaga);
          }
          vaga.setAttribute('transform', 'translate(' + vagas[indice][0] + ' ' + vagas[indice][1] + ')');
          manter[id] = true;
        });
        Object.keys(existentes).forEach(function (id) { if (!manter[id]) existentes[id].remove(); });

        let ordem = 0;
        svg.querySelectorAll('.movel').forEach(function (g) {
          const item = estadoItens[g.dataset.movel];
          // Item arquivado ou fora do catálogo: o desenho some da planta.
          g.style.display = item ? '' : 'none';
          if (!item) return;
          const estado = item.dadas <= 0 ? 'pendente' : (item.dadas >= item.cotas ? 'completo' : 'parcial');
          g.setAttribute('class', 'movel ' + estado);
          if (estado === 'completo') g.style.animationDelay = (ordem++ * ATRASO_MOVEL_MS) + 'ms';
        });
      },
      /** Destaca o cômodo selecionado (ou nenhum). */
      destacar: function (idComodo) {
        svg.querySelectorAll('.comodo').forEach(function (g) {
          const ativo = g.dataset.comodo === idComodo;
          g.classList.toggle('ativo', ativo);
          g.setAttribute('aria-pressed', String(ativo));
        });
      },
      irPara: irPara,
      falar: falar,
      /** Mascotes pulam de alegria. */
      comemorar: function () {
        mascotes.classList.remove('pulo');
        void mascotes.getBoundingClientRect();
        mascotes.classList.add('pulo');
        setTimeout(function () { mascotes.classList.remove('pulo'); }, DURACAO_PULO_MS);
      }
    };
  }

  global.Planta = { criar: criar };
})(window);
