/**
 * Botão "Precisa de ajuda?": monta o link do WhatsApp com uma mensagem pronta.
 * O número vem do banco (configuracao_publica), nunca do código. Expõe window.Ajuda.
 */
(function (global) {
  'use strict';

  const PADRAO_NUMERO = /^[0-9]{12,13}$/;
  const URL_WHATSAPP = 'https://wa.me/';
  const MENSAGEM_PADRAO = 'Oi! Estou na lista de presentes da casa nova e queria uma ajuda.';

  /**
   * Link do WhatsApp para o número informado, ou texto vazio se o número for inválido.
   * @param {string} numero Só dígitos, com DDI e DDD (ex.: 55 + DDD + número).
   * @param {string} [mensagem] Texto que já vem escrito na conversa.
   * @returns {string}
   */
  function link(numero, mensagem) {
    const limpo = String(numero || '');
    if (!PADRAO_NUMERO.test(limpo)) return '';
    return URL_WHATSAPP + limpo + '?text=' + encodeURIComponent(mensagem || MENSAGEM_PADRAO);
  }

  /**
   * Mostra os links de ajuda (elementos com data-ajuda) quando há número; esconde quando não há.
   * @param {string} numero Número do banco.
   * @returns {boolean} true quando os links ficaram visíveis.
   */
  function ligar(numero) {
    const url = link(numero);
    document.querySelectorAll('[data-ajuda]').forEach(function (el) {
      el.hidden = !url;
      const a = el.tagName === 'A' ? el : el.querySelector('a');
      if (a && url) a.href = link(numero, a.dataset.mensagem || MENSAGEM_PADRAO);
    });
    return !!url;
  }

  global.Ajuda = { link: link, ligar: ligar };
})(window);
