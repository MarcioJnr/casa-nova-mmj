/**
 * Botão "Precisa de ajuda?": monta o link do WhatsApp com uma mensagem pronta.
 * O número vem do banco (configuracao_publica), nunca do código. Expõe window.Ajuda.
 */
(function (global) {
  'use strict';

  const PADRAO_NUMERO = /^[0-9]{12,13}$/;
  const URL_WHATSAPP = 'https://wa.me/';
  const MENSAGEM_PADRAO = 'Oi! Estou na lista de presentes da casa nova e queria uma ajuda.';
  const NOME_PADRAO = 'Márcio';
  const PADRAO_NOME_FEMININO = /a$/i;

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
   * Texto do link: "Fale com a Maísa no WhatsApp" / "Fale com o Márcio no WhatsApp".
   * O artigo segue a última letra do nome (nomes terminados em "a" usam "a").
   * @param {string} [nome] Quem atende; sem nome, vale o padrão.
   * @returns {string}
   */
  function rotulo(nome) {
    const quem = String(nome || NOME_PADRAO).trim() || NOME_PADRAO;
    return 'Fale com ' + (PADRAO_NOME_FEMININO.test(quem) ? 'a ' : 'o ') + quem + ' no WhatsApp';
  }

  /**
   * Mostra os links de ajuda (elementos com data-ajuda) quando há número; esconde quando não há.
   * @param {string} numero Número do banco.
   * @param {string} [nome] Quem atende esse número.
   * @returns {boolean} true quando os links ficaram visíveis.
   */
  function ligar(numero, nome) {
    const url = link(numero);
    document.querySelectorAll('[data-ajuda]').forEach(function (el) {
      el.hidden = !url;
      const a = el.tagName === 'A' ? el : el.querySelector('a');
      if (a && url) {
        a.href = link(numero, a.dataset.mensagem || MENSAGEM_PADRAO);
        a.textContent = rotulo(nome);
      }
    });
    return !!url;
  }

  global.Ajuda = { link: link, ligar: ligar, rotulo: rotulo };
})(window);
