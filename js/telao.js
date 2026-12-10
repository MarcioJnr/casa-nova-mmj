/**
 * Modo telão: planta e progresso em tela grande durante o almoço.
 * Atualiza sozinho e comemora quando chega um presente novo.
 */
(function () {
  'use strict';

  const CAMINHO_DADOS = 'data/presentes.json';
  const PERCENTUAL_TOTAL = 100;
  const INTERVALO_ATUALIZACAO_MS = 20000;
  const INTERVALO_PASSEIO_MS = 14000;
  const DURACAO_AVISO_MS = 5000;
  const CORRECAO_QR = 'M';
  const COMODOS_PASSEIO = ['sala', 'cozinha', 'varanda', 'suite', 'quarto', 'servico', 'banheiros'];

  const $ = function (seletor) { return document.querySelector(seletor); };
  const estado = { dados: null, planta: null, ocupadasAntes: null, passeio: 0 };

  function valorCota(p) { return Math.round((p.valor / p.cotas) * 100) / 100; }

  function aplicar(linhas) {
    const mapa = {};
    (linhas || []).forEach(function (l) { mapa[l.presente_id] = l; });
    estado.dados.presentes.forEach(function (p) {
      const l = mapa[p.id];
      if (!l) return;
      p.cotasPresenteadas = Number(l.confirmadas) || 0;
      p.reservadas = Number(l.reservadas) || 0;
    });
  }

  function ocupadas(p) { return Math.min(p.cotas, (p.cotasPresenteadas || 0) + (p.reservadas || 0)); }

  function render(doBanco) {
    const porComodo = {};
    const somas = {};
    const nomes = {};
    const itens = {};
    let total = 0;
    let dado = 0;
    let partes = 0;
    estado.dados.comodos.forEach(function (c) { nomes[c.id] = c.nome; });
    estado.dados.presentes.forEach(function (p) {
      const recebido = valorCota(p) * ocupadas(p);
      somas[p.comodo] = somas[p.comodo] || { total: 0, dado: 0 };
      somas[p.comodo].total += p.valor;
      somas[p.comodo].dado += recebido;
      total += p.valor;
      dado += recebido;
      partes += ocupadas(p);
      itens[p.id] = { cotas: p.cotas, dadas: ocupadas(p), comodo: p.comodo };
    });
    Object.keys(somas).forEach(function (id) {
      porComodo[id] = somas[id].total ? (somas[id].dado / somas[id].total) * PERCENTUAL_TOTAL : 0;
    });
    const geral = total ? (dado / total) * PERCENTUAL_TOTAL : 0;
    const completos = estado.dados.presentes.filter(function (p) { return ocupadas(p) >= p.cotas; }).length;
    $('#pct').textContent = Math.round(geral) + '%';
    $('#barra').style.width = geral + '%';
    $('#legenda').textContent = completos + ' de ' + estado.dados.presentes.length + ' presentes completos';
    estado.planta.atualizar(porComodo, nomes, itens);

    // Só comemora presentes que chegaram depois da primeira leitura do banco.
    if (!doBanco) return;
    if (estado.ocupadasAntes !== null && partes > estado.ocupadasAntes) comemorar();
    estado.ocupadasAntes = partes;
  }

  function comemorar() {
    estado.planta.comemorar();
    estado.planta.falar('Obrigado!');
    const aviso = $('#aviso-novo');
    aviso.hidden = false;
    setTimeout(function () { aviso.hidden = true; }, DURACAO_AVISO_MS);
  }

  function atualizar() {
    // Recarrega o catálogo junto: itens cadastrados ou arquivados no painel aparecem/somem durante o almoço.
    return comCatalogo(estado.dados)
      .then(function () { return Api.resumo(); })
      .then(function (linhas) { aplicar(linhas); render(true); }, function () { /* tenta de novo depois */ });
  }

  function passear() {
    estado.passeio = (estado.passeio + 1) % COMODOS_PASSEIO.length;
    estado.planta.irPara(COMODOS_PASSEIO[estado.passeio]);
  }

  function urlDoSite() {
    return location.href.replace(/telao\.html.*$/, '');
  }

  function desenharQr() {
    const qr = qrcode(0, CORRECAO_QR);
    qr.addData(urlDoSite());
    qr.make();
    $('#qr-site').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
  }

  $('#tela-cheia').addEventListener('click', function () {
    const alvo = document.documentElement;
    if (alvo.requestFullscreen) alvo.requestFullscreen().catch(function () { /* navegador recusou */ });
    $('#tela-cheia').hidden = true;
  });

  /** Catálogo do banco (itens ativos); se falhar, fica a lista do JSON. */
  function comCatalogo(dados) {
    return Api.catalogo().then(function (linhas) {
      if (Array.isArray(linhas) && linhas.length) {
        dados.presentes = linhas.map(function (l) {
          return { id: l.id, comodo: l.comodo, nome: l.nome, valor: Number(l.valor), cotas: Number(l.cotas), cotasPresenteadas: 0 };
        });
      }
      return dados;
    }, function () { return dados; });
  }

  fetch(CAMINHO_DADOS, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(comCatalogo)
    .then(function (dados) {
      estado.dados = dados;
      estado.planta = Planta.criar($('#planta'), { aoSelecionar: function (id) { estado.planta.irPara(id); } });
      desenharQr();
      render(false);
      atualizar();
      setInterval(atualizar, INTERVALO_ATUALIZACAO_MS);
      setInterval(passear, INTERVALO_PASSEIO_MS);
    })
    .catch(function () { $('#legenda').textContent = 'Não consegui carregar a lista.'; });
})();
