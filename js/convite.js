/**
 * Convite por link: cada grupo recebe um endereço com o código do encontro
 * (…/?s sábado, …/?d domingo, …/?p noite de pizza). Sem código, o site mostra só a lista.
 * Expõe window.Convite.
 */
(function (global) {
  'use strict';

  const PADRAO_CODIGO = /^[a-z]$/;
  const PARAMETRO_CODIGO = 'e';
  const TITULO_SEM_CONVITE = 'Casa nova';
  const AVISO_DATA_PREVISTA = 'A data ainda pode mudar. Avisamos assim que confirmar.';
  // Só links do Google Maps (o mesmo formato que o banco aceita).
  const PADRAO_LINK_MAPA = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.com(\.br)?\/maps)\/\S+$/;

  /**
   * Código do encontro no endereço: aceita "?s" e também "?e=s".
   * @param {string} busca location.search.
   * @returns {string|null}
   */
  function codigo(busca) {
    const parametros = new URLSearchParams(busca || '');
    const explicito = parametros.get(PARAMETRO_CODIGO);
    if (explicito && PADRAO_CODIGO.test(explicito)) return explicito;
    for (const [chave, valor] of parametros) {
      if (!valor && PADRAO_CODIGO.test(chave)) return chave;
    }
    return null;
  }

  /**
   * Texto da data: confirmada ("Sábado, 13 de fevereiro de 2027 · 12h") ou prevista.
   * @param {object} evento Linha de evento_publico.
   * @param {function} descrever Evento.descrever.
   * @returns {{ data: string, aviso: string }}
   */
  function textos(evento, descrever) {
    const data = descrever(evento.data, evento.horario);
    if (evento.data_confirmada) return { data: data, aviso: '' };
    return { data: 'Data prevista: ' + data.charAt(0).toLowerCase() + data.slice(1), aviso: AVISO_DATA_PREVISTA };
  }

  /**
   * Link do Google Maps do encontro, ou texto vazio se não for um link do Maps.
   * @param {string} link Valor do banco.
   * @returns {string}
   */
  function linkMapa(link) {
    return PADRAO_LINK_MAPA.test(String(link || '')) ? link : '';
  }

  global.Convite = { codigo: codigo, textos: textos, linkMapa: linkMapa, TITULO_SEM_CONVITE: TITULO_SEM_CONVITE };
})(window);
