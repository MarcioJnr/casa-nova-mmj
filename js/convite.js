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
   * Texto curto da data para o topo ("Sábado, 13/02 · 12h"). O aviso de data ainda a confirmar
   * vai no convite do WhatsApp; no site, a data prevista só esconde o "Salvar na agenda".
   * @param {object} evento Linha de evento_publico.
   * @param {function} descreverCurto Evento.descreverCurto.
   * @returns {{ data: string }}
   */
  function textos(evento, descreverCurto) {
    return { data: descreverCurto(evento.data, evento.horario) };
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
