/**
 * Mural "A casa ficando pronta": fotos que vocês sobem pelo painel, em ordem cronológica.
 * Cada foto aparece inteira; ao tocar, abre grande, com setas para a anterior e a próxima.
 * Expõe window.Mural.render(container, fotos, nomePresente).
 */
(function (global) {
  'use strict';

  const PASTA_PUBLICA = '/storage/v1/object/public/fotos/';
  const PADRAO_CAMINHO = /^[a-z0-9-]+\.(jpg|webp)$/;
  const MEIO_DIA_UTC = 'T12:00:00Z';
  const FUSO = 'America/Fortaleza';
  const TECLA_ANTERIOR = 'ArrowLeft';
  const TECLA_PROXIMA = 'ArrowRight';

  let fotosVisiveis = [];
  let atual = 0;
  let janela = null;

  function urlDaFoto(caminho) {
    const cfg = global.CONFIG_SUPABASE || {};
    return PADRAO_CAMINHO.test(caminho || '') ? cfg.url + PASTA_PUBLICA + caminho : '';
  }

  /** Momento da foto: a data em que foi tirada (meio-dia, para não virar o dia no fuso) ou a do envio. */
  function quando(f) {
    return f.tirada_em ? Date.parse(f.tirada_em + MEIO_DIA_UTC) : Date.parse(f.criado_em);
  }

  /** "agosto de 2026", ou texto vazio sem data válida. */
  function mesDaFoto(f) {
    return Number.isFinite(quando(f))
      ? new Date(quando(f)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: FUSO })
      : '';
  }

  /** Janela de foto grande, criada uma vez e reaproveitada. */
  function criarJanela() {
    const d = document.createElement('dialog');
    d.className = 'foto-grande';
    d.setAttribute('aria-label', 'Foto do mural');
    d.innerHTML = '<button type="button" class="fechar" data-fechar-foto aria-label="Fechar">×</button>'
      + '<img alt="">'
      + '<div class="foto-grande-rodape">'
      + '<button type="button" class="seta-foto" data-anterior aria-label="Foto anterior">‹</button>'
      + '<p><time></time><span></span></p>'
      + '<button type="button" class="seta-foto" data-proxima aria-label="Próxima foto">›</button>'
      + '</div>';
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-fechar-foto]')) d.close();
      else if (e.target.closest('[data-anterior]')) mostrar(atual - 1);
      else if (e.target.closest('[data-proxima]')) mostrar(atual + 1);
    });
    d.addEventListener('keydown', function (e) {
      if (e.key === TECLA_ANTERIOR) mostrar(atual - 1);
      if (e.key === TECLA_PROXIMA) mostrar(atual + 1);
    });
    document.body.appendChild(d);
    return d;
  }

  /** Mostra a foto de índice i na janela grande (dá a volta no fim e no começo). */
  function mostrar(i) {
    const total = fotosVisiveis.length;
    if (!total) return;
    atual = (i + total) % total;
    const f = fotosVisiveis[atual];
    const img = janela.querySelector('img');
    img.src = f.url;
    img.alt = f.texto || 'Foto da casa nova';
    janela.querySelector('time').textContent = f.mes;
    janela.querySelector('span').textContent = f.texto;
    janela.querySelectorAll('.seta-foto').forEach(function (b) { b.hidden = total < 2; });
  }

  function abrir(i) {
    if (!janela) janela = criarJanela();
    mostrar(i);
    if (!janela.open) janela.showModal();
  }

  function render(container, fotos, nomePresente) {
    container.replaceChildren();
    fotosVisiveis = (Array.isArray(fotos) ? fotos.slice() : [])
      .sort(function (a, b) { return quando(a) - quando(b) || Date.parse(a.criado_em) - Date.parse(b.criado_em); })
      .map(function (f) {
        return { url: urlDaFoto(f.caminho), mes: mesDaFoto(f), texto: f.legenda || (f.presente_id ? nomePresente(f.presente_id) : '') };
      })
      .filter(function (f) { return f.url; });

    fotosVisiveis.forEach(function (f, i) {
      const figura = document.createElement('figure');
      figura.className = 'foto';
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'foto-abrir';
      botao.setAttribute('aria-label', 'Ver a foto inteira' + (f.texto ? ': ' + f.texto : ''));
      const img = document.createElement('img');
      img.src = f.url;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = f.texto || 'Foto da casa nova';
      botao.appendChild(img);
      botao.addEventListener('click', function () { abrir(i); });
      figura.appendChild(botao);
      if (f.mes || f.texto) {
        const legenda = document.createElement('figcaption');
        if (f.mes) {
          const data = document.createElement('time');
          data.textContent = f.mes;
          legenda.appendChild(data);
        }
        if (f.texto) legenda.appendChild(document.createTextNode(f.texto));
        figura.appendChild(legenda);
      }
      container.appendChild(figura);
    });
    return fotosVisiveis.length;
  }

  global.Mural = { render: render, urlDaFoto: urlDaFoto };
})(window);
