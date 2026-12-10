/**
 * Painel de administração: login por link mágico, confirmação das reservas,
 * conferência do PIX pelos centavos e lançamento manual.
 */
(function () {
  'use strict';

  const CAMINHO_DADOS = 'data/presentes.json';
  const CENTAVOS_POR_REAL = 100;
  const TOLERANCIA = 0.005;
  const INTERVALO_ATUALIZACAO_MS = 30000;
  const TAMANHO_MAXIMO_NOME = 60;
  const ID_LIVRE = '';
  const STATUS = { RESERVADO: 'reservado', CONFIRMADO: 'confirmado', DESCARTADO: 'descartado' };
  const ORIGEM_PAINEL = 'painel';
  const FORMA_NO_DIA = 'no_dia';

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataHora = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const $ = function (seletor) { return document.querySelector(seletor); };

  const cfg = window.CONFIG_SUPABASE;
  const sb = window.supabase.createClient(cfg.url, cfg.chave, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  const estado = { presentes: [], contribuicoes: [], timer: null, carregado: false };

  /* ---------- Utilidades ---------- */

  function el(tag, classe, texto) {
    const no = document.createElement(tag);
    if (classe) no.className = classe;
    if (texto !== undefined) no.textContent = texto;
    return no;
  }

  function botao(texto, classe, acao) {
    const b = el('button', 'botao' + (classe ? ' ' + classe : ''), texto);
    b.type = 'button';
    b.addEventListener('click', acao);
    return b;
  }

  function mensagem(seletor, texto, erro) {
    const alvo = $(seletor);
    alvo.textContent = texto || '';
    alvo.classList.toggle('erro-msg', !!erro);
  }

  /** Converte "1.234,56", "100,01" ou "100.01" em número. */
  function lerValor(texto) {
    let t = String(texto || '').trim().replace(/[^\d,.]/g, '');
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    return parseFloat(t);
  }

  function valorCota(item) { return Math.round((item.valor / item.cotas) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL; }

  function centavos(item) {
    const codigo = Number(item.codigo) || 0;
    return codigo > 0 && codigo < CENTAVOS_POR_REAL ? codigo / CENTAVOS_POR_REAL : 0;
  }

  /** Valor esperado para N partes de um item (entrega no dia não leva os centavos de identificação). */
  function valorEsperado(item, partes, forma) {
    const extra = forma === FORMA_NO_DIA ? 0 : centavos(item);
    return Math.round((valorCota(item) * partes + extra) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL;
  }

  function presentePorId(id) {
    return estado.presentes.find(function (p) { return p.id === id; });
  }

  function nomePresente(id) {
    if (!id) return 'Contribuição livre';
    const p = presentePorId(id);
    return p ? p.nome : id;
  }

  function partesOcupadas(id, ignorarId) {
    return estado.contribuicoes
      .filter(function (c) { return c.presente_id === id && c.id !== ignorarId && (c.status === STATUS.RESERVADO || c.status === STATUS.CONFIRMADO); })
      .reduce(function (soma, c) { return soma + c.partes; }, 0);
  }

  function partesConfirmadas(id) {
    return estado.contribuicoes
      .filter(function (c) { return c.presente_id === id && c.status === STATUS.CONFIRMADO; })
      .reduce(function (soma, c) { return soma + c.partes; }, 0);
  }

  /* ---------- Sessão ---------- */

  function mostrar(secao) {
    $('#login').hidden = secao !== 'login';
    $('#sem-acesso').hidden = secao !== 'sem-acesso';
    $('#app').hidden = secao !== 'app';
  }

  async function aoMudarSessao(sessao) {
    clearInterval(estado.timer);
    if (!sessao) {
      $('#sessao').hidden = true;
      mostrar('login');
      return;
    }
    $('#sessao').hidden = false;
    $('#email-sessao').textContent = sessao.user.email || '';

    const resposta = await sb.rpc('is_admin');
    if (resposta.error || resposta.data !== true) {
      mostrar('sem-acesso');
      return;
    }
    mostrar('app');
    await carregarTudo();
    estado.timer = setInterval(function () {
      if (document.visibilityState === 'visible') carregarContribuicoes();
    }, INTERVALO_ATUALIZACAO_MS);
  }

  $('#form-login').addEventListener('submit', async function (e) {
    e.preventDefault();
    const email = $('#email').value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) { mensagem('#msg-login', 'Digite um e-mail válido.', true); return; }
    const enviar = e.submitter || $('#form-login .botao');
    enviar.disabled = true;
    const { error } = await sb.auth.signInWithOtp({
      email: email,
      options: { emailRedirectTo: location.origin + location.pathname }
    });
    enviar.disabled = false;
    if (error) mensagem('#msg-login', 'Não deu para enviar o link: ' + error.message, true);
    else mensagem('#msg-login', 'Pronto! Abra o e-mail neste aparelho e toque no link para entrar.');
  });

  $('#sair').addEventListener('click', function () { sb.auth.signOut(); });

  /* ---------- Dados ---------- */

  async function carregarCatalogo() {
    const resposta = await fetch(CAMINHO_DADOS, { cache: 'no-store' });
    if (!resposta.ok) throw new Error('catalogo_' + resposta.status);
    const dados = await resposta.json();
    estado.presentes = dados.presentes || [];
    preencherSelect();
  }

  async function carregarContribuicoes() {
    const { data, error } = await sb.from('contribuicoes').select('*').order('criado_em', { ascending: false });
    if (error) { mensagem('#msg-geral', 'Erro ao carregar: ' + error.message, true); return; }
    estado.contribuicoes = (data || []).map(function (c) { c.valor = Number(c.valor); return c; });
    mensagem('#msg-geral', '');
    renderTudo();
  }

  async function carregarTudo() {
    try {
      if (!estado.carregado) { await carregarCatalogo(); estado.carregado = true; }
      await carregarContribuicoes();
    } catch (erro) {
      mensagem('#msg-geral', 'Não consegui carregar a lista de presentes.', true);
    }
  }

  async function mudarStatus(id, status) {
    const alteracao = { status: status, cancelado_por: status === STATUS.DESCARTADO ? 'painel' : null };
    const { error } = await sb.from('contribuicoes').update(alteracao).eq('id', id);
    if (error) { mensagem('#msg-geral', 'Não deu para salvar: ' + error.message, true); return false; }
    await carregarContribuicoes();
    return true;
  }

  async function lancar(presenteId, partes, valor, nome) {
    const { error } = await sb.from('contribuicoes').insert({
      presente_id: presenteId || null,
      partes: presenteId ? partes : 1,
      valor: valor,
      nome: nome ? nome.slice(0, TAMANHO_MAXIMO_NOME) : null,
      status: STATUS.CONFIRMADO,
      origem: ORIGEM_PAINEL
    });
    if (error) return error.message;
    await carregarContribuicoes();
    return '';
  }

  /* ---------- Render ---------- */

  function cartaoContribuicao(c) {
    const item = c.presente_id ? presentePorId(c.presente_id) : null;
    const caixa = el('article', 'contrib');
    const texto = el('div');
    texto.appendChild(el('h3', '', (c.nome || 'Sem nome') + ' · ' + nomePresente(c.presente_id)));
    const partes = item ? c.partes + (c.partes === 1 ? ' parte' : ' partes') + ' · ' : '';
    texto.appendChild(el('p', '', partes + dataHora.format(new Date(c.criado_em)) + (c.origem === ORIGEM_PAINEL ? ' · lançado no painel' : '')));
    if (c.forma === FORMA_NO_DIA) texto.appendChild(el('p', 'etiqueta-dia', 'Vai entregar no dia do almoço'));
    if (c.status === STATUS.DESCARTADO && c.cancelado_por === 'convidado') texto.appendChild(el('p', 'etiqueta-cancelado', 'Cancelado pelo convidado'));
    if (item && Math.abs(valorEsperado(item, c.partes, c.forma) - c.valor) > TOLERANCIA) {
      texto.appendChild(el('p', 'alerta', 'Valor esperado: ' + moeda.format(valorEsperado(item, c.partes, c.forma))));
    }
    caixa.appendChild(texto);

    const lado = el('div', 'acoes-contrib');
    lado.appendChild(el('span', 'valor', moeda.format(c.valor)));
    if (c.status === STATUS.RESERVADO) {
      lado.appendChild(botao(c.forma === FORMA_NO_DIA ? 'Recebi' : 'Confirmar', '', function () { mudarStatus(c.id, STATUS.CONFIRMADO); }));
      lado.appendChild(botao('Descartar', 'perigo', function () {
        if (window.confirm('Descartar a reserva de ' + (c.nome || 'sem nome') + '? As partes voltam a ficar livres.')) mudarStatus(c.id, STATUS.DESCARTADO);
      }));
    } else if (c.status === STATUS.CONFIRMADO) {
      lado.appendChild(botao('Voltar para aguardando', 'fantasma', function () { mudarStatus(c.id, STATUS.RESERVADO); }));
    } else {
      lado.appendChild(botao('Restaurar', 'fantasma', function () {
        if (item && partesOcupadas(item.id, c.id) + c.partes > item.cotas) {
          if (!window.confirm('Esse presente já está completo. Restaurar mesmo assim?')) return;
        }
        mudarStatus(c.id, STATUS.RESERVADO);
      }));
    }
    caixa.appendChild(lado);
    return caixa;
  }

  function renderLista(seletor, itens, vazio) {
    const alvo = $(seletor);
    alvo.replaceChildren();
    if (!itens.length) { alvo.appendChild(el('p', 'vazio dica', vazio)); return; }
    itens.forEach(function (c) { alvo.appendChild(cartaoContribuicao(c)); });
  }

  function renderTudo() {
    const porStatus = function (s) { return estado.contribuicoes.filter(function (c) { return c.status === s; }); };
    const pendentes = porStatus(STATUS.RESERVADO);
    const confirmados = porStatus(STATUS.CONFIRMADO);
    const descartados = porStatus(STATUS.DESCARTADO);

    $('#n-pendentes').textContent = pendentes.length;
    $('#n-confirmado').textContent = moeda.format(confirmados.reduce(function (s, c) { return s + c.valor; }, 0));
    $('#n-completos').textContent = estado.presentes.filter(function (p) { return partesConfirmadas(p.id) >= p.cotas; }).length + ' de ' + estado.presentes.length;
    $('#n-lista-confirmados').textContent = confirmados.length;
    $('#n-lista-descartados').textContent = descartados.length;

    renderLista('#lista-pendentes', pendentes, 'Nenhum PIX aguardando confirmação.');
    renderLista('#lista-confirmados', confirmados, 'Nada confirmado ainda.');
    renderLista('#lista-descartados', descartados, 'Nada descartado.');
  }

  function preencherSelect() {
    const select = $('#lancar-presente');
    select.replaceChildren();
    const livre = el('option', '', 'Contribuição livre');
    livre.value = ID_LIVRE;
    select.appendChild(livre);
    estado.presentes.forEach(function (p) {
      const opcao = el('option', '', p.nome + ' (' + moeda.format(valorCota(p)) + ' cada)');
      opcao.value = p.id;
      select.appendChild(opcao);
    });
    sugerirValor();
  }

  /* ---------- Conferir pelo valor ---------- */

  function conferir(valor) {
    const caixa = $('#resultado');
    caixa.hidden = false;
    caixa.replaceChildren();
    if (!(valor > 0)) { caixa.appendChild(el('strong', '', 'Digite um valor válido.')); return; }

    const totalCentavos = Math.round(valor * CENTAVOS_POR_REAL);
    const codigo = totalCentavos % CENTAVOS_POR_REAL;
    const pendentes = estado.contribuicoes.filter(function (c) { return c.status === STATUS.RESERVADO && c.forma !== FORMA_NO_DIA; });
    let item = null;
    let partes = 1;

    if (codigo === 0) {
      caixa.appendChild(el('strong', '', 'Contribuição livre de ' + moeda.format(valor)));
    } else {
      item = estado.presentes.find(function (p) { return Number(p.codigo) === codigo; });
      if (!item) {
        caixa.appendChild(el('strong', '', 'Nenhum presente com o código ' + codigo));
        caixa.appendChild(el('p', '', 'Talvez a pessoa tenha digitado o valor à mão. Lance manualmente abaixo.'));
        return;
      }
      const calculo = (totalCentavos - codigo) / CENTAVOS_POR_REAL / valorCota(item);
      partes = Math.round(calculo);
      if (Math.abs(calculo - partes) > TOLERANCIA || partes < 1) {
        caixa.appendChild(el('strong', '', item.nome + ' (provável)'));
        caixa.appendChild(el('p', '', 'O valor não fecha um número exato de partes de ' + moeda.format(valorCota(item)) + '.'));
        return;
      }
      caixa.appendChild(el('strong', '', item.nome + ': ' + partes + (partes === 1 ? ' parte' : ' partes')));
    }

    const mesmoItem = function (c) { return (c.presente_id || ID_LIVRE) === (item ? item.id : ID_LIVRE); };
    const exata = pendentes.find(function (c) { return mesmoItem(c) && Math.abs(c.valor - valor) < TOLERANCIA; });
    const parecidas = pendentes.filter(function (c) { return mesmoItem(c) && c !== exata; });

    if (exata) {
      caixa.appendChild(el('p', '', 'Reserva encontrada: ' + (exata.nome || 'sem nome') + ', ' + dataHora.format(new Date(exata.criado_em)) + '.'));
      caixa.appendChild(botao('Confirmar reserva de ' + (exata.nome || 'sem nome'), '', async function () {
        if (await mudarStatus(exata.id, STATUS.CONFIRMADO)) conferir(valor);
      }));
      return;
    }
    if (parecidas.length) {
      caixa.appendChild(el('p', '', (item ? 'Há reservas desse presente' : 'Há contribuições livres') + ' com outro valor. Confira na lista "Aguardando confirmação".'));
    } else {
      caixa.appendChild(el('p', '', 'Ninguém avisou esse PIX pelo site.'));
    }
    caixa.appendChild(botao('Lançar como confirmado', 'fantasma', function () {
      $('#lancar-presente').value = item ? item.id : ID_LIVRE;
      $('#lancar-partes').value = partes;
      $('#lancar-valor').value = valor.toFixed(2).replace('.', ',');
      $('#lancar-nome').focus();
      $('#form-lancar').scrollIntoView({ block: 'center' });
    }));
  }

  $('#form-conferir').addEventListener('submit', function (e) {
    e.preventDefault();
    conferir(lerValor($('#valor-conferir').value));
  });

  /* ---------- Lançar manualmente ---------- */

  function sugerirValor() {
    const item = presentePorId($('#lancar-presente').value);
    const partes = Math.max(1, parseInt($('#lancar-partes').value, 10) || 1);
    $('#lancar-partes').disabled = !item;
    $('#lancar-valor').value = item ? valorEsperado(item, partes).toFixed(2).replace('.', ',') : '';
  }

  $('#lancar-presente').addEventListener('change', sugerirValor);
  $('#lancar-partes').addEventListener('input', sugerirValor);

  $('#form-lancar').addEventListener('submit', async function (e) {
    e.preventDefault();
    const id = $('#lancar-presente').value;
    const item = presentePorId(id);
    const partes = Math.max(1, parseInt($('#lancar-partes').value, 10) || 1);
    const valor = lerValor($('#lancar-valor').value);
    const nome = $('#lancar-nome').value.trim();
    if (!(valor > 0)) { mensagem('#msg-lancar', 'Digite o valor recebido.', true); return; }
    if (item && partesOcupadas(item.id) + partes > item.cotas) {
      if (!window.confirm('Isso passa do total de partes de "' + item.nome + '". Lançar mesmo assim?')) return;
    }
    const erro = await lancar(id, partes, valor, nome);
    if (erro) { mensagem('#msg-lancar', 'Não deu para lançar: ' + erro, true); return; }
    mensagem('#msg-lancar', 'Lançado: ' + nomePresente(id) + ' · ' + moeda.format(valor));
    $('#lancar-nome').value = '';
  });

  $('#atualizar').addEventListener('click', carregarContribuicoes);

  /* ---------- Início ---------- */

  sb.auth.onAuthStateChange(function (_evento, sessao) {
    // Sai do callback antes de chamar o Supabase de novo (recomendação da biblioteca).
    setTimeout(function () { aoMudarSessao(sessao); }, 0);
  });
})();
