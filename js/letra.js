/**
 * Botão "A+ Letra maior": aumenta o tamanho de tudo e lembra a escolha neste aparelho.
 * Carregado no <head> para aplicar a classe antes de a página aparecer.
 */
(function () {
  'use strict';

  const CHAVE_LETRA = 'mmj-letra-grande';
  const CLASSE_LETRA = 'letra-grande';
  const VALOR_LIGADO = '1';
  const TEXTO_AUMENTAR = 'A+ Letra maior';
  const TEXTO_DIMINUIR = 'A− Letra normal';

  function lerEscolha() {
    try { return localStorage.getItem(CHAVE_LETRA) === VALOR_LIGADO; } catch (e) { return false; }
  }

  function gravarEscolha(ligado) {
    try {
      if (ligado) localStorage.setItem(CHAVE_LETRA, VALOR_LIGADO); else localStorage.removeItem(CHAVE_LETRA);
    } catch (e) { /* sem storage */ }
  }

  /** Liga ou desliga a letra grande e atualiza o botão. */
  function aplicar(ligado) {
    document.documentElement.classList.toggle(CLASSE_LETRA, ligado);
    const botao = document.getElementById('letra');
    if (botao) {
      botao.textContent = ligado ? TEXTO_DIMINUIR : TEXTO_AUMENTAR;
      botao.setAttribute('aria-pressed', String(ligado));
    }
  }

  aplicar(lerEscolha());

  document.addEventListener('DOMContentLoaded', function () {
    const botao = document.getElementById('letra');
    if (!botao) return;
    aplicar(lerEscolha());
    botao.addEventListener('click', function () {
      const ligado = !document.documentElement.classList.contains(CLASSE_LETRA);
      gravarEscolha(ligado);
      aplicar(ligado);
    });
  });
})();
