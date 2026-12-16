/**
 * Guia "Nunca pagou PIX com código?": quatro passos com desenhos simples de celular,
 * sem marca de banco nenhum. Expõe window.GuiaPix.
 */
(function (global) {
  'use strict';

  const AZUL = '#2b59a6';
  const TINTA = '#2b3442';
  const SUAVE = '#efe8dc';
  const VERDE = '#2f7d4f';

  /** Moldura de celular com o conteúdo da tela (coordenadas da tela: 0..80 x 0..130). */
  function celular(tela) {
    return '<svg viewBox="0 0 100 160" aria-hidden="true">'
      + '<rect x="6" y="4" width="88" height="152" rx="14" fill="#fff" stroke="' + TINTA + '" stroke-width="3"/>'
      + '<rect x="40" y="10" width="20" height="4" rx="2" fill="' + TINTA + '"/>'
      + '<g transform="translate(10 20)">' + tela + '</g></svg>';
  }

  function texto(x, y, conteudo, cor, tamanho) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-family="Nunito Sans, sans-serif" font-weight="700" font-size="' + (tamanho || 9) + '" fill="' + (cor || TINTA) + '">' + conteudo + '</text>';
  }

  function dedo(x, y) {
    return '<circle cx="' + x + '" cy="' + y + '" r="9" fill="' + AZUL + '" opacity=".25"/>'
      + '<circle cx="' + x + '" cy="' + y + '" r="4" fill="' + AZUL + '"/>';
  }

  const TELA_COPIAR = texto(40, 20, 'R$ valor', TINTA, 12)
    + '<rect x="6" y="44" width="68" height="22" rx="6" fill="' + AZUL + '"/>'
    + texto(40, 58, 'Copiar código', '#fff', 8)
    + '<rect x="10" y="80" width="60" height="5" rx="2" fill="' + SUAVE + '"/>'
    + '<rect x="10" y="92" width="44" height="5" rx="2" fill="' + SUAVE + '"/>'
    + dedo(56, 60);

  const TELA_BANCO = [[8, 8], [32, 8], [56, 8], [8, 36], [56, 36], [8, 64], [32, 64], [56, 64]].map(function (p) {
    return '<rect x="' + p[0] + '" y="' + p[1] + '" width="18" height="18" rx="5" fill="' + SUAVE + '"/>';
  }).join('')
    + '<rect x="30" y="34" width="22" height="22" rx="6" fill="' + AZUL + '"/>'
    + texto(41, 49, '$', '#fff', 12)
    + texto(40, 104, 'App do banco', TINTA, 8)
    + dedo(46, 52);

  const TELA_MENU = texto(40, 12, 'Pix', TINTA, 11)
    + '<rect x="4" y="22" width="72" height="18" rx="5" fill="' + SUAVE + '"/>' + texto(40, 34, 'Transferir', TINTA, 8)
    + '<rect x="4" y="46" width="72" height="18" rx="5" fill="' + AZUL + '"/>' + texto(40, 58, 'Pix Copia e Cola', '#fff', 8)
    + '<rect x="4" y="70" width="72" height="18" rx="5" fill="' + SUAVE + '"/>' + texto(40, 82, 'Ler QR Code', TINTA, 8)
    + dedo(60, 56);

  const TELA_CONFIRMAR = '<rect x="4" y="8" width="72" height="22" rx="5" fill="' + SUAVE + '"/>' + texto(40, 22, 'Colar', AZUL, 8)
    + texto(40, 50, 'R$ valor', TINTA, 12)
    + '<circle cx="40" cy="78" r="14" fill="' + VERDE + '"/>'
    + '<path d="M33 78l5 5 9-10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
    + texto(40, 108, 'Confirmar', VERDE, 9);

  const PASSOS = [
    { tela: TELA_COPIAR, texto: 'Aqui no site, toque em <strong>Copiar código do PIX</strong>.' },
    { tela: TELA_BANCO, texto: 'Saia do site e abra o <strong>aplicativo do seu banco</strong>.' },
    { tela: TELA_MENU, texto: 'Toque em <strong>Pix</strong> e depois em <strong>Pix Copia e Cola</strong> (às vezes chamado de "Colar código").' },
    { tela: TELA_CONFIRMAR, texto: 'Toque em <strong>Colar</strong>, confira o valor e <strong>confirme</strong>. Pronto!' }
  ];

  /** HTML do guia, dentro de um "details" que começa fechado. */
  function html() {
    return '<details class="detalhe guia-pix"><summary>Nunca pagou PIX com código? Veja como</summary>'
      + '<ol class="guia-passos">' + PASSOS.map(function (p, i) {
        return '<li>' + celular(p.tela) + '<p><b>' + (i + 1) + '.</b> ' + p.texto + '</p></li>';
      }).join('') + '</ol>'
      + '<p class="guia-rodape">Se travar em algum passo, peça ajuda a alguém de casa ou fale com a gente pelo WhatsApp do fim da página.</p>'
      + '</details>';
  }

  global.GuiaPix = { html: html };
})(window);
