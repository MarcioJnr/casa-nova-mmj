/**
 * Página de conferência: descobre o presente e a quantidade de partes a partir do valor do PIX.
 * Os centavos são o código do presente e o restante dividido pelo valor da parte é a quantidade.
 */
(function () {
  'use strict';

  const CAMINHO_DADOS = 'data/presentes.json';
  const CENTAVOS_POR_REAL = 100;
  const TOLERANCIA = 0.001;

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const $ = function (seletor) { return document.querySelector(seletor); };
  let presentes = [];

  function valorCota(item) { return Math.round((item.valor / item.cotas) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL; }

  /** Converte "1.234,56", "100,01" ou "100.01" em número. */
  function lerValor(texto) {
    let t = String(texto).trim().replace(/[^\d,.]/g, '');
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    return parseFloat(t);
  }

  function mostrar(linhas) {
    const caixa = $('#resultado');
    caixa.hidden = false;
    caixa.replaceChildren();
    linhas.forEach(function (l, i) {
      const el = document.createElement(i === 0 ? 'strong' : 'p');
      el.textContent = l;
      caixa.appendChild(el);
    });
  }

  function conferir(valor) {
    if (!(valor > 0)) { mostrar(['Digite um valor válido.']); return; }
    const totalCentavos = Math.round(valor * CENTAVOS_POR_REAL);
    const codigo = totalCentavos % CENTAVOS_POR_REAL;
    if (codigo === 0) {
      mostrar(['Contribuição livre', 'Valor sem centavos: veio da opção "qualquer valor" (ou de um PIX feito fora do site).']);
      return;
    }
    const item = presentes.find(function (p) { return Number(p.codigo) === codigo; });
    if (!item) { mostrar(['Nenhum presente com o código ' + codigo, 'Talvez a pessoa tenha digitado o valor à mão.']); return; }
    const partes = (totalCentavos - codigo) / CENTAVOS_POR_REAL / valorCota(item);
    const inteiro = Math.round(partes);
    if (Math.abs(partes - inteiro) > TOLERANCIA || inteiro < 1) {
      mostrar([item.nome + ' (provável)', 'O valor não fecha um número exato de partes de ' + moeda.format(valorCota(item)) + '.']);
      return;
    }
    if (inteiro > item.cotas) {
      mostrar([item.nome + ' (confira)', 'O valor equivale a ' + inteiro + ' partes, mas o item só tem ' + item.cotas + '. Pode ter sido um PIX feito à mão.']);
      return;
    }
    mostrar([
      item.nome + ': ' + inteiro + (inteiro === 1 ? ' parte' : ' partes'),
      'No arquivo de dados, some ' + inteiro + ' em "cotasPresenteadas" do item "' + item.id + '" (hoje está em ' + item.cotasPresenteadas + ' de ' + item.cotas + ').'
    ]);
  }

  function renderTabela() {
    const corpo = $('#tabela');
    presentes.slice().sort(function (a, b) { return a.codigo - b.codigo; }).forEach(function (p) {
      const tr = document.createElement('tr');
      [',' + String(p.codigo).padStart(2, '0'), p.nome, moeda.format(valorCota(p))].forEach(function (texto, i) {
        const td = document.createElement('td');
        if (i !== 1) td.className = 'num';
        td.textContent = texto;
        tr.appendChild(td);
      });
      corpo.appendChild(tr);
    });
  }

  $('#form-conferir').addEventListener('submit', function (e) {
    e.preventDefault();
    conferir(lerValor($('#valor').value));
  });

  fetch(CAMINHO_DADOS, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (dados) { presentes = dados.presentes || []; renderTabela(); })
    .catch(function () { mostrar(['Não consegui carregar a lista.']); });
})();
