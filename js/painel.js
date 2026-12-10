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
  const HORAS_EXPIRACAO = 24;
  const MS_POR_HORA = 3600000;

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataHora = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const $ = function (seletor) { return document.querySelector(seletor); };

  const cfg = window.CONFIG_SUPABASE;
  const sb = window.supabase.createClient(cfg.url, cfg.chave, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  const estado = { presentes: [], comodos: [], contribuicoes: [], pix: [], pixDisponivel: true, timer: null, carregado: false, editando: null };
  const PIX = { CONCILIADO: 'conciliado', CRIADO: 'criado', REVISAR: 'revisar', IGNORADO: 'ignorado' };
  const LIMITE_PIX = 100;
  const TAMANHO_MAXIMO_DESCRICAO = 160;
  const PARTES_MAXIMAS = 99;
  const VALOR_MAXIMO = 100000;
  const PASSO_ORDEM = 10;
  const PADRAO_LINK = /^https:\/\/\S+$/i;
  const ERRO_PARTES_ABAIXO = 'partes_abaixo_do_usado';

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

  /** Cômodos vêm do JSON; itens vêm do banco (inclusive arquivados). */
  async function carregarCatalogo() {
    if (!estado.comodos.length) {
      const resposta = await fetch(CAMINHO_DADOS, { cache: 'no-store' });
      if (!resposta.ok) throw new Error('catalogo_' + resposta.status);
      const dados = await resposta.json();
      estado.comodos = dados.comodos || [];
      estado.presentes = dados.presentes || [];
      preencherComodos();
    }
    let data = null;
    let error = null;
    try {
      const resposta = await sb.from('presentes').select('*').order('ordem', { ascending: true }).order('nome', { ascending: true });
      data = resposta.data;
      error = resposta.error;
    } catch (falha) {
      error = falha;
    }
    // Se os itens do banco falharem, o painel segue com a lista do JSON (reservas continuam funcionando).
    if (error) { mensagem('#msg-itens', 'Não consegui carregar os itens do banco: ' + (error.message || error), true); }
    else {
      estado.presentes = (data || []).map(function (p) {
        p.valor = Number(p.valor);
        p.cotas = Number(p.cotas);
        p.codigo = Number(p.codigo);
        return p;
      });
    }
    preencherSelect();
    renderItens();
  }

  async function carregarContribuicoes() {
    const { data, error } = await sb.from('contribuicoes').select('*').order('criado_em', { ascending: false });
    if (error) { mensagem('#msg-geral', 'Erro ao carregar: ' + error.message, true); return; }
    estado.contribuicoes = (data || []).map(function (c) { c.valor = Number(c.valor); return c; });
    mensagem('#msg-geral', '');
    await carregarPix();
    renderTudo();
    renderItens();
    renderPix();
  }

  async function carregarTudo() {
    try {
      await carregarCatalogo();
      estado.carregado = true;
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
    if (c.origem === 'automatico') texto.appendChild(el('p', 'etiqueta-auto', 'Confirmado automaticamente pelo PIX'));
    if (c.status === STATUS.DESCARTADO && c.cancelado_por === 'convidado') texto.appendChild(el('p', 'etiqueta-cancelado', 'Cancelado pelo convidado'));
    if (c.status === STATUS.DESCARTADO && c.cancelado_por === 'expirado') texto.appendChild(el('p', 'etiqueta-cancelado', 'Expirou: o PIX não chegou em 24 h'));
    if (c.status === STATUS.RESERVADO && c.forma !== FORMA_NO_DIA) {
      const restam = Math.max(0, Math.ceil(HORAS_EXPIRACAO - (Date.now() - new Date(c.criado_em).getTime()) / MS_POR_HORA));
      texto.appendChild(el('p', '', restam > 0 ? 'Expira em ' + restam + ' h se o PIX não chegar' : 'Expirando…'));
    }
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
    const ativos = estado.presentes.filter(function (p) { return p.ativo !== false; });
    $('#n-completos').textContent = ativos.filter(function (p) { return partesConfirmadas(p.id) >= p.cotas; }).length + ' de ' + ativos.length;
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
    estado.presentes.filter(function (p) { return p.ativo !== false; }).forEach(function (p) {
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

  /* ---------- PIX recebidos (lidos do e-mail do Nubank) ---------- */

  async function carregarPix() {
    if (!estado.pixDisponivel) return;
    try {
      const { data, error } = await sb.from('pix_recebidos').select('*').order('recebido_em', { ascending: false }).limit(LIMITE_PIX);
      if (error) throw error;
      estado.pix = (data || []).map(function (x) { x.valor = Number(x.valor); return x; });
    } catch (falha) {
      // Sem a tabela (script ainda não instalado) o resto do painel segue normal.
      estado.pixDisponivel = false;
      estado.pix = [];
    }
  }

  function contribuicaoPorId(id) {
    return estado.contribuicoes.find(function (c) { return c.id === id; });
  }

  async function resolverPix(pix, alteracao) {
    const { error } = await sb.from('pix_recebidos').update(alteracao).eq('id', pix.id);
    if (error) { mensagem('#msg-geral', 'Não deu para salvar: ' + error.message, true); return false; }
    return true;
  }

  /** Liga um PIX em revisão a uma reserva aguardando e confirma a reserva. */
  async function vincularPix(pix, idContribuicao) {
    const { error } = await sb.from('contribuicoes').update({ status: STATUS.CONFIRMADO, cancelado_por: null }).eq('id', idContribuicao);
    if (error) { mensagem('#msg-geral', 'Não deu para confirmar a reserva: ' + error.message, true); return; }
    if (await resolverPix(pix, { situacao: PIX.CONCILIADO, contribuicao_id: idContribuicao })) await carregarContribuicoes();
  }

  /** PIX de valor redondo sem reserva: lança como contribuição livre confirmada. */
  async function lancarPixLivre(pix) {
    const { data, error } = await sb.from('contribuicoes').insert({
      presente_id: null, partes: 1, valor: pix.valor, nome: null, status: STATUS.CONFIRMADO, origem: ORIGEM_PAINEL
    }).select('id').single();
    if (error) { mensagem('#msg-geral', 'Não deu para lançar: ' + error.message, true); return; }
    if (await resolverPix(pix, { situacao: PIX.CONCILIADO, contribuicao_id: data.id })) await carregarContribuicoes();
  }

  function cartaoPix(pix) {
    const caixa = el('article', 'pix');
    const topo = el('div', 'pix-topo');
    topo.appendChild(el('strong', '', moeda.format(pix.valor)));
    topo.appendChild(el('span', 'dica', dataHora.format(new Date(pix.recebido_em))));
    caixa.appendChild(topo);

    const contrib = pix.contribuicao_id ? contribuicaoPorId(pix.contribuicao_id) : null;
    if (pix.situacao === PIX.REVISAR) {
      caixa.appendChild(el('p', 'motivo', pix.motivo || 'Precisa de revisão'));
      if (pix.presente_id) caixa.appendChild(el('p', '', 'Presente provável: ' + nomePresente(pix.presente_id)));
      const acoes = el('div', 'acoes-pix');
      const pendentes = estado.contribuicoes.filter(function (c) { return c.status === STATUS.RESERVADO && c.forma !== FORMA_NO_DIA; });
      if (pendentes.length) {
        const select = el('select');
        select.setAttribute('aria-label', 'Escolher a reserva deste PIX');
        const vazio = el('option', '', 'Escolher reserva…');
        vazio.value = '';
        select.appendChild(vazio);
        pendentes.forEach(function (c) {
          const o = el('option', '', (c.nome || 'Sem nome') + ' · ' + nomePresente(c.presente_id) + ' · ' + moeda.format(c.valor));
          o.value = c.id;
          select.appendChild(o);
        });
        acoes.appendChild(select);
        acoes.appendChild(botao('Vincular', '', function () {
          if (!select.value) { select.focus(); return; }
          vincularPix(pix, select.value);
        }));
      }
      if (!pix.presente_id) acoes.appendChild(botao('Lançar como contribuição livre', 'fantasma', function () { lancarPixLivre(pix); }));
      acoes.appendChild(botao('Já resolvi', 'fantasma', async function () {
        if (await resolverPix(pix, { situacao: PIX.CONCILIADO })) await carregarContribuicoes();
      }));
      acoes.appendChild(botao('Não é presente', 'perigo', async function () {
        if (await resolverPix(pix, { situacao: PIX.IGNORADO })) await carregarContribuicoes();
      }));
      caixa.appendChild(acoes);
      return caixa;
    }

    let texto;
    if (pix.situacao === PIX.IGNORADO) texto = 'Marcado como "não é presente".';
    else if (pix.situacao === PIX.CRIADO) texto = 'PIX sem aviso pelo site: confirmado automaticamente' + (contrib ? ' · ' + nomePresente(contrib.presente_id) + ' · ' + contrib.partes + (contrib.partes === 1 ? ' parte' : ' partes') : '') + '.';
    else texto = contrib ? 'Confirmado: ' + (contrib.nome || 'sem nome') + ' · ' + nomePresente(contrib.presente_id) + '.' : 'Resolvido no painel.';
    caixa.appendChild(el('p', '', texto));
    return caixa;
  }

  function renderPix() {
    const revisar = estado.pix.filter(function (x) { return x.situacao === PIX.REVISAR; });
    const resolvidos = estado.pix.filter(function (x) { return x.situacao !== PIX.REVISAR; });
    $('#n-revisar').textContent = revisar.length;
    $('#n-pix-resolvidos').textContent = resolvidos.length;

    const lista = $('#lista-pix-revisar');
    lista.replaceChildren();
    if (!estado.pixDisponivel) {
      $('#pix-auto-estado').textContent = 'A leitura automática ainda não está instalada no banco.';
    } else if (!estado.pix.length) {
      $('#pix-auto-estado').textContent = 'Nenhum PIX lido ainda. Depois de instalar o script do Gmail (veja o README, "PIX automático"), eles aparecem aqui.';
    } else {
      $('#pix-auto-estado').textContent = 'Os PIX que batem com uma reserva são confirmados sozinhos. Aqui ficam só os que precisam de você.';
    }
    if (estado.pix.length && !revisar.length) lista.appendChild(el('p', 'vazio dica', 'Nada para revisar.'));
    revisar.forEach(function (x) { lista.appendChild(cartaoPix(x)); });

    const alvo = $('#lista-pix-resolvidos');
    alvo.replaceChildren();
    resolvidos.forEach(function (x) { alvo.appendChild(cartaoPix(x)); });
    if (!resolvidos.length) alvo.appendChild(el('p', 'vazio dica', 'Nenhum ainda.'));
  }

  /* ---------- Itens da lista (cadastro) ---------- */

  function nomeComodo(id) {
    const c = estado.comodos.find(function (x) { return x.id === id; });
    return c ? c.nome : id;
  }

  function preencherComodos() {
    const select = $('#item-comodo');
    select.replaceChildren();
    estado.comodos.forEach(function (c) {
      const opcao = el('option', '', c.nome);
      opcao.value = c.id;
      select.appendChild(opcao);
    });
  }

  function linhaItem(p) {
    const linha = el('div', 'linha-item');
    const texto = el('div');
    texto.appendChild(el('strong', '', p.nome));
    const usadas = partesOcupadas(p.id);
    const partes = p.cotas > 1 ? p.cotas + ' partes de ' + moeda.format(valorCota(p)) : 'presente inteiro';
    texto.appendChild(el('p', '', moeda.format(p.valor) + ' · ' + partes + ' · centavos ,' + String(p.codigo).padStart(2, '0') + ' · ' + usadas + '/' + p.cotas + ' dadas'));
    if (p.link) {
      const a = el('a', '', p.link);
      a.href = p.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      texto.appendChild(a);
    } else if (p.comodo !== 'extras') {
      texto.appendChild(el('p', 'sem-link', 'Sem link do modelo'));
    }
    linha.appendChild(texto);
    const acoes = el('div', 'acoes-contrib');
    if (p.ativo === false) {
      acoes.appendChild(botao('Restaurar', 'fantasma', function () { arquivar(p, false); }));
    } else {
      acoes.appendChild(botao('Editar', '', function () { abrirItem(p); }));
      acoes.appendChild(botao('Arquivar', 'perigo', function () { arquivar(p, true); }));
    }
    linha.appendChild(acoes);
    return linha;
  }

  function renderItens() {
    const busca = ($('#busca-itens').value || '').trim().toLowerCase();
    const casa = function (p) {
      return !busca || (p.nome + ' ' + (p.descricao || '') + ' ' + nomeComodo(p.comodo)).toLowerCase().indexOf(busca) >= 0;
    };
    const ativos = estado.presentes.filter(function (p) { return p.ativo !== false && casa(p); });
    const arquivados = estado.presentes.filter(function (p) { return p.ativo === false && casa(p); });

    const lista = $('#lista-itens');
    lista.replaceChildren();
    estado.comodos.forEach(function (c) {
      const doComodo = ativos.filter(function (p) { return p.comodo === c.id; });
      if (!doComodo.length) return;
      lista.appendChild(el('h3', '', c.nome + ' (' + doComodo.length + ')'));
      doComodo.forEach(function (p) { lista.appendChild(linhaItem(p)); });
    });
    if (!ativos.length) lista.appendChild(el('p', 'vazio dica', busca ? 'Nenhum item encontrado.' : 'Nenhum item cadastrado.'));

    const arq = $('#lista-arquivados');
    arq.replaceChildren();
    arquivados.forEach(function (p) { arq.appendChild(linhaItem(p)); });
    if (!arquivados.length) arq.appendChild(el('p', 'vazio dica', 'Nenhum item arquivado.'));
    $('#n-arquivados').textContent = estado.presentes.filter(function (p) { return p.ativo === false; }).length;
  }

  function atualizarCalculo() {
    const valor = lerValor($('#item-valor').value);
    const partes = parseInt($('#item-partes').value, 10);
    const alvo = $('#item-calculo');
    const codigo = estado.editando ? ' Centavos de identificação: ,' + String(estado.editando.codigo).padStart(2, '0') + '.' : ' Os centavos de identificação são gerados ao salvar.';
    if (!(valor > 0) || !(partes >= 1)) { alvo.textContent = codigo.trim(); return; }
    const cota = Math.round((valor / partes) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL;
    const exato = Math.abs(cota * partes - valor) < TOLERANCIA;
    alvo.textContent = (partes > 1 ? 'Cada parte: ' + moeda.format(cota) + '.' : 'Presente inteiro.')
      + (exato ? '' : ' Dica: um valor que divida certinho pelas partes evita centavos quebrados.') + codigo;
    const link = $('#item-link').value.trim();
    $('#item-testar').hidden = !PADRAO_LINK.test(link);
    if (PADRAO_LINK.test(link)) $('#item-testar').href = link;
  }

  function abrirItem(p) {
    estado.editando = p || null;
    $('#t-dialogo-item').textContent = p ? 'Editar item' : 'Novo item';
    $('#item-nome').value = p ? p.nome : '';
    $('#item-comodo').value = p ? p.comodo : (estado.comodos[0] ? estado.comodos[0].id : '');
    $('#item-descricao').value = p ? (p.descricao || '') : '';
    $('#item-valor').value = p ? String(p.valor).replace('.', ',') : '';
    $('#item-partes').value = p ? p.cotas : 1;
    $('#item-link').value = p ? (p.link || '') : '';
    $('#item-ordem').value = p ? p.ordem : proximaOrdem($('#item-comodo').value);
    mensagem('#msg-item', '');
    $('#salvar-item').disabled = false;
    atualizarCalculo();
    $('#dialogo-item').showModal();
    $('#item-nome').focus();
  }

  function proximaOrdem(comodo) {
    const doComodo = estado.presentes.filter(function (p) { return p.comodo === comodo; });
    const maior = doComodo.reduce(function (m, p) { return Math.max(m, Number(p.ordem) || 0); }, 0);
    return maior + PASSO_ORDEM;
  }

  /** Valida o formulário; devolve o objeto para o banco ou uma mensagem de erro. */
  function lerFormularioItem() {
    const nome = $('#item-nome').value.trim();
    const comodo = $('#item-comodo').value;
    const descricao = $('#item-descricao').value.trim();
    const valor = Math.round(lerValor($('#item-valor').value) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL;
    const cotas = Number($('#item-partes').value);
    const link = $('#item-link').value.trim();
    const ordem = parseInt($('#item-ordem').value, 10) || 0;

    if (!nome) return { erro: 'Dê um nome para o item.' };
    if (nome.length > 60) return { erro: 'O nome pode ter até 60 letras.' };
    if (!estado.comodos.some(function (c) { return c.id === comodo; })) return { erro: 'Escolha o cômodo.' };
    if (descricao.length > TAMANHO_MAXIMO_DESCRICAO) return { erro: 'A descrição pode ter até 160 letras.' };
    if (!(valor >= 1) || valor > VALOR_MAXIMO) return { erro: 'Digite um valor total a partir de R$ 1.' };
    if (!Number.isInteger(cotas) || cotas < 1 || cotas > PARTES_MAXIMAS) return { erro: 'As partes devem ser um número inteiro de 1 a 99.' };
    if (link && !PADRAO_LINK.test(link)) return { erro: 'O link precisa começar com https:// (copie o endereço direto da loja).' };
    if (estado.editando) {
      const usadas = partesOcupadas(estado.editando.id);
      if (cotas < usadas) return { erro: 'Esse item já tem ' + usadas + ' partes reservadas ou confirmadas. Use pelo menos ' + usadas + ' partes.' };
    }
    return { dados: { nome: nome, comodo: comodo, descricao: descricao, valor: valor, cotas: cotas, link: link || null, ordem: ordem } };
  }

  function traduzirErro(msg) {
    const texto = String(msg || '');
    if (texto.indexOf(ERRO_PARTES_ABAIXO) >= 0) {
      const usadas = texto.split(':').pop();
      return 'Esse item já tem ' + usadas + ' partes reservadas ou confirmadas. Use pelo menos ' + usadas + ' partes.';
    }
    if (texto.indexOf('sem_codigo_livre') >= 0) return 'Chegou ao limite de 99 itens cadastrados (os códigos de centavos não são reaproveitados, para não confundir PIX antigos).';
    if (texto.indexOf('presentes_link_valido') >= 0) return 'O link precisa começar com https://.';
    return 'Não deu para salvar: ' + texto;
  }

  $('#form-item').addEventListener('submit', async function (e) {
    e.preventDefault();
    const lido = lerFormularioItem();
    if (lido.erro) { mensagem('#msg-item', lido.erro, true); return; }
    $('#salvar-item').disabled = true;
    const resposta = estado.editando
      ? await sb.from('presentes').update(lido.dados).eq('id', estado.editando.id)
      : await sb.from('presentes').insert(lido.dados);
    $('#salvar-item').disabled = false;
    if (resposta.error) { mensagem('#msg-item', traduzirErro(resposta.error.message), true); return; }
    $('#dialogo-item').close();
    mensagem('#msg-itens', (estado.editando ? 'Item atualizado: ' : 'Item cadastrado: ') + lido.dados.nome);
    await carregarCatalogo();
  });

  async function arquivar(p, arquivarItem) {
    if (arquivarItem) {
      const pendentes = estado.contribuicoes.filter(function (c) { return c.presente_id === p.id && c.status === STATUS.RESERVADO; }).length;
      const aviso = 'Arquivar "' + p.nome + '"? Ele sai do site, mas o histórico de quem já deu continua aqui.'
        + (pendentes ? '\n\nAtenção: há ' + pendentes + ' reserva(s) aguardando confirmação para esse item.' : '');
      if (!window.confirm(aviso)) return;
    }
    const { error } = await sb.from('presentes').update({ ativo: !arquivarItem }).eq('id', p.id);
    if (error) { mensagem('#msg-itens', traduzirErro(error.message), true); return; }
    mensagem('#msg-itens', (arquivarItem ? 'Arquivado: ' : 'Restaurado: ') + p.nome);
    await carregarCatalogo();
  }

  $('#novo-item').addEventListener('click', function () { abrirItem(null); });
  $('#form-item').addEventListener('input', function () { mensagem('#msg-item', ''); });
  $('#busca-itens').addEventListener('input', renderItens);
  ['#item-valor', '#item-partes', '#item-link'].forEach(function (s) { $(s).addEventListener('input', atualizarCalculo); });
  $('#item-comodo').addEventListener('change', function () {
    if (!estado.editando) $('#item-ordem').value = proximaOrdem($('#item-comodo').value);
  });
  document.querySelectorAll('[data-fechar-item]').forEach(function (b) {
    b.addEventListener('click', function () { $('#dialogo-item').close(); });
  });

  /* ---------- Início ---------- */

  sb.auth.onAuthStateChange(function (_evento, sessao) {
    // Sai do callback antes de chamar o Supabase de novo (recomendação da biblioteca).
    setTimeout(function () { aoMudarSessao(sessao); }, 0);
  });
})();
