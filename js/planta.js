/**
 * Planta baixa interativa em SVG, desenhada a partir da planta real da casa.
 * Cada cômodo "enche" de cor conforme os presentes dele são dados.
 * Expõe window.Planta.criar(container, { aoSelecionar }).
 */
(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PERCENTUAL_MAXIMO = 100;

  // Coordenadas em unidades da planta (viewBox), aproximadas do desenho original.
  const COMODOS = [
    { id: 'varanda', nome: 'Varanda', d: 'M0 0H105V245H0Z', caixa: [0, 0, 105, 245], rotulo: [52, 122], vertical: true },
    { id: 'sala', nome: 'Sala', d: 'M105 0H500V245H505V360H245V245H105Z', caixa: [105, 0, 400, 360], rotulo: [302, 112] },
    { id: 'cozinha', nome: 'Cozinha', d: 'M500 0H750V245H500Z', caixa: [500, 0, 250, 245], rotulo: [625, 112] },
    { id: 'servico', nome: 'Serviço', d: 'M750 0H940V130H750Z', caixa: [750, 0, 190, 130], rotulo: [845, 56] },
    { id: 'banheiros', nome: 'Banho', d: 'M0 245H245V360H0Z', caixa: [0, 245, 245, 115], rotulo: [122, 296], parte: 1 },
    { id: 'banheiros', nome: 'Banho', d: 'M505 245H750V360H505Z', caixa: [505, 245, 245, 115], rotulo: [627, 296], parte: 2 },
    { id: 'suite', nome: 'Suíte', d: 'M0 360H370V620H0Z', caixa: [0, 360, 370, 260], rotulo: [185, 482] },
    { id: 'quarto', nome: 'Quarto', d: 'M370 360H750V620H370Z', caixa: [370, 360, 380, 260], rotulo: [560, 482] }
  ];

  function el(nome, atributos) {
    const no = document.createElementNS(SVG_NS, nome);
    Object.keys(atributos || {}).forEach(function (chave) { no.setAttribute(chave, atributos[chave]); });
    return no;
  }

  function criar(container, opcoes) {
    const svg = el('svg', { viewBox: '-12 -12 964 644', role: 'group', 'aria-label': 'Planta da casa. Toque num cômodo para ver os presentes dele.' });
    const defs = el('defs');
    const hachura = el('pattern', { id: 'hachura', width: '14', height: '14', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    hachura.appendChild(el('line', { x1: '0', y1: '0', x2: '0', y2: '14', class: 'planta-hachura' }));
    defs.appendChild(hachura);
    svg.appendChild(defs);

    // Faixa externa (corredor lateral), apenas decorativa.
    svg.appendChild(el('path', { d: 'M750 130H800V620H750Z', class: 'planta-externo', fill: 'url(#hachura)' }));

    const grupos = [];
    COMODOS.forEach(function (c, indice) {
      const idClip = 'clip-' + c.id + (c.parte || '');
      const clip = el('clipPath', { id: idClip });
      clip.appendChild(el('path', { d: c.d }));
      defs.appendChild(clip);

      const g = el('g', { class: 'comodo', tabindex: '0', role: 'button', 'data-comodo': c.id });
      g.appendChild(el('path', { d: c.d, class: 'comodo-piso' }));

      const area = el('g', { 'clip-path': 'url(#' + idClip + ')' });
      const enche = el('rect', { x: c.caixa[0], y: c.caixa[1], width: c.caixa[2], height: c.caixa[3], class: 'comodo-enche' });
      area.appendChild(enche);
      g.appendChild(area);
      g.appendChild(el('path', { d: c.d, class: 'comodo-parede' }));

      const texto = el('text', { x: c.rotulo[0], y: c.rotulo[1], class: 'comodo-nome', 'text-anchor': 'middle' });
      if (c.vertical) texto.setAttribute('transform', 'rotate(-90 ' + c.rotulo[0] + ' ' + c.rotulo[1] + ')');
      texto.textContent = c.nome;
      g.appendChild(texto);

      const pct = el('text', { x: c.rotulo[0], y: c.rotulo[1] + 36, class: 'comodo-pct', 'text-anchor': 'middle' });
      if (c.vertical) {
        pct.setAttribute('x', c.rotulo[0] + 30);
        pct.setAttribute('y', c.rotulo[1]);
        pct.setAttribute('transform', 'rotate(-90 ' + (c.rotulo[0] + 30) + ' ' + c.rotulo[1] + ')');
      }
      g.appendChild(pct);

      function selecionar() { opcoes.aoSelecionar(c.id); }
      g.addEventListener('click', selecionar);
      g.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selecionar(); }
      });

      svg.appendChild(g);
      grupos.push({ dados: c, g: g, enche: enche, pct: pct, indice: indice });
    });

    container.appendChild(svg);

    return {
      /** Atualiza o preenchimento de cada cômodo (0 a 100). */
      atualizar: function (progresso, nomes) {
        grupos.forEach(function (item) {
          const p = Math.min(PERCENTUAL_MAXIMO, Math.max(0, progresso[item.dados.id] || 0));
          item.enche.style.transform = 'scaleY(' + (p / PERCENTUAL_MAXIMO) + ')';
          item.pct.textContent = Math.round(p) + '%';
          item.g.setAttribute('aria-label', (nomes[item.dados.id] || item.dados.nome) + ', ' + Math.round(p) + '% presenteado');
        });
      },
      /** Destaca o cômodo selecionado (ou nenhum). */
      destacar: function (idComodo) {
        grupos.forEach(function (item) {
          item.g.classList.toggle('ativo', item.dados.id === idComodo);
          item.g.setAttribute('aria-pressed', String(item.dados.id === idComodo));
        });
      }
    };
  }

  global.Planta = { criar: criar };
})(window);
