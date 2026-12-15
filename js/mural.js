/**
 * Mural "A casa ficando pronta": fotos que vocês sobem pelo painel.
 * Expõe window.Mural.render(container, fotos, nomePresente).
 */
(function (global) {
  'use strict';

  const PASTA_PUBLICA = '/storage/v1/object/public/fotos/';
  const PADRAO_CAMINHO = /^[a-z0-9-]+\.(jpg|webp)$/;

  function urlDaFoto(caminho) {
    const cfg = global.CONFIG_SUPABASE || {};
    return PADRAO_CAMINHO.test(caminho || '') ? cfg.url + PASTA_PUBLICA + caminho : '';
  }

  function render(container, fotos, nomePresente) {
    container.replaceChildren();
    (Array.isArray(fotos) ? fotos.slice() : []).sort((a,b) => Date.parse(a.criado_em) - Date.parse(b.criado_em)).forEach(function (f) {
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
      if (Number.isFinite(Date.parse(f.criado_em))) {
        const data = document.createElement('time');
        data.dateTime = f.criado_em;
        data.textContent = new Date(f.criado_em).toLocaleDateString('pt-BR', { month:'long', year:'numeric' });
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
