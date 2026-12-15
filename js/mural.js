/**
 * Mural "A casa ficando pronta": fotos que vocês sobem pelo painel.
 * Expõe window.Mural.render(container, fotos, nomePresente).
 */
(function (global) {
  'use strict';

  const PASTA_PUBLICA = '/storage/v1/object/public/fotos/';
  const PADRAO_CAMINHO = /^[a-z0-9-]+\.(jpg|webp)$/;
  const MEIO_DIA_UTC = 'T12:00:00Z';
  const FUSO = 'America/Fortaleza';

  function urlDaFoto(caminho) {
    const cfg = global.CONFIG_SUPABASE || {};
    return PADRAO_CAMINHO.test(caminho || '') ? cfg.url + PASTA_PUBLICA + caminho : '';
  }

  /** Momento da foto: a data em que foi tirada (meio-dia, para não virar o dia no fuso) ou a do envio. */
  function quando(f) {
    return f.tirada_em ? Date.parse(f.tirada_em + MEIO_DIA_UTC) : Date.parse(f.criado_em);
  }

  function render(container, fotos, nomePresente) {
    container.replaceChildren();
    (Array.isArray(fotos) ? fotos.slice() : []).sort((a,b) => quando(a) - quando(b) || Date.parse(a.criado_em) - Date.parse(b.criado_em)).forEach(function (f) {
      const url = urlDaFoto(f.caminho);
      if (!url) return;
      const figura = document.createElement('figure');
      figura.className = 'foto';
      const img = document.createElement('img');
      img.src = url;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = f.legenda || (f.presente_id ? nomePresente(f.presente_id) : 'Foto da casa nova');
      figura.appendChild(img);
      if (Number.isFinite(quando(f))) {
        const data = document.createElement('time');
        data.dateTime = f.tirada_em || f.criado_em;
        data.textContent = new Date(quando(f)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: FUSO });
        figura.appendChild(data);
      }
      const texto = f.legenda || (f.presente_id ? nomePresente(f.presente_id) : '');
      if (texto) {
        const legenda = document.createElement('figcaption');
        legenda.textContent = texto;
        figura.appendChild(legenda);
      }
      container.appendChild(figura);
    });
    return container.children.length;
  }

  global.Mural = { render: render, urlDaFoto: urlDaFoto };
})(window);
