/** Valores livres usam reais inteiros para preservar o identificador do Pix. */
window.Valores = (() => {
  const MAXIMO = 100000;
  function ler(texto) {
    const valor = Number(texto);
    return /^\d+$/.test(String(texto).trim()) && valor > 0 && valor <= MAXIMO ? valor : null;
  }
  function atalhos(limite) {
    return [...new Set([1, 2, 3, limite])].filter(n => n <= limite);
  }
  return { ler, atalhos };
})();
