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
  const DDI_BRASIL = '55';
  const TAMANHO_MAXIMO_SEM_DDI = 11;
  const TAMANHO_MAXIMO_CONTATO = 40;
  const PADRAO_WHATSAPP = /^[0-9]{12,13}$/;
  const SEM_ENCONTRO = 'sem';
  const TEMPO_AVISO_COPIA_MS = 1800;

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
      if (document.visibilityState === 'visible') { carregarContribuicoes(); carregarStatusLeitura(); }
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
    preencherPresentesFoto();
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
    renderAgradecimentos();
  }

  async function carregarTudo() {
    try {
      await carregarCatalogo();
      estado.carregado = true;
      carregarEvento(); // carrega os encontros e, em seguida, as presenças agrupadas
      carregarFotos();
      carregarStatusLeitura();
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
    if (c.forma === FORMA_NO_DIA) texto.appendChild(el('p', 'etiqueta-dia', c.presente_id ? (item && item.cotas === c.partes ? 'Entrega de presente no almoço' : 'Reserva antiga · conferir entrega') : 'Dinheiro no almoço'));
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

    const entregas = pendentes.filter(c => c.forma === FORMA_NO_DIA);
    $('#n-entregas').textContent = entregas.length;
    renderLista('#entregas', entregas, 'Nenhuma entrega pendente.');
    renderLista('#lista-pendentes', pendentes.filter(c => c.forma !== FORMA_NO_DIA), 'Nenhum Pix aguardando confirmação.');
    pesquisar();
    renderLista('#lista-confirmados', confirmados, 'Nada confirmado ainda.');
    renderLista('#lista-descartados', descartados, 'Nada descartado.');
  }

  function pesquisar() {
    const busca = $('#buscar').value.trim().toLowerCase();
    const forma = $('#forma').value;
    const situacao = $('#situacao').value;
    const filtrando = Boolean(busca || forma || situacao);
    $('#resultados').hidden = !filtrando;
    $('#lista-pendentes').hidden = filtrando;
    if (!filtrando) return;
    const registros = estado.contribuicoes.filter(c =>
      (!forma || forma === c.forma) && (!situacao || situacao === c.status)
      && [c.nome, nomePresente(c.presente_id)].join(' ').toLowerCase().includes(busca));
    renderLista('#resultados', registros, 'Nenhum registro encontrado.');
    Array.from($('#resultados').children).forEach((linha, indice) => {
      if (registros[indice]) linha.prepend(el('strong', '', registros[indice].status));
    });
  }

  let encontros = [];

  /** Rótulo curto do encontro: "Almoço de casa nova · sábado, 13/02". */
  function nomeEncontro(e) {
    const [ano, mes, dia] = String(e.data).split('-');
    const semana = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia))).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' });
    return e.titulo + ' · ' + semana + ', ' + dia + '/' + mes;
  }

  /** Apenas administradores podem ler as respostas de presença. */
  async function carregarConvite() {
    const respostas = await sb.from('presencas').select('nome,adultos,criancas,evento').order('nome');
    const lista = $('#convidados');
    lista.textContent = respostas.error ? 'Não foi possível consultar as presenças.' : '';
    if (respostas.data) {
      const contar = (n, tipo) => n + ' ' + tipo + (n === 1 ? '' : 's');
      const pessoas = (adultos, criancas) => contar(adultos, 'adulto') + ' · ' + contar(criancas, 'criança');
      const grupos = encontros.filter(e => e.confirmar_presenca).map(e => ({ chave: e.codigo, titulo: nomeEncontro(e), limite: e.limite_pessoas }));
      if (respostas.data.some(r => !r.evento || !grupos.some(g => g.chave === r.evento))) {
        grupos.push({ chave: SEM_ENCONTRO, titulo: 'Respostas sem encontro (de antes dos links)', limite: null });
      }
      if (!respostas.data.length) lista.append(el('p', 'dica', 'Nenhuma resposta ainda.'));
      grupos.forEach(g => {
        const doGrupo = respostas.data.filter(r => g.chave === SEM_ENCONTRO
          ? !r.evento || !grupos.some(o => o.chave === r.evento)
          : r.evento === g.chave);
        const adultos = doGrupo.reduce((soma, r) => soma + r.adultos, 0);
        const criancas = doGrupo.reduce((soma, r) => soma + r.criancas, 0);
        const total = adultos + criancas;
        const caixa = el('article', 'presenca-grupo' + (g.limite && total > g.limite ? ' lotado' : ''));
        caixa.append(el('h3', '', g.titulo));
        caixa.append(el('strong', '', total + (g.limite ? ' de ' + g.limite : '') + (total === 1 && !g.limite ? ' pessoa' : ' pessoas') + ' · ' + pessoas(adultos, criancas)));
        if (g.limite && total > g.limite) caixa.append(el('p', 'alerta', 'Passou do limite de ' + g.limite + ' pessoas.'));
        doGrupo.forEach(r => caixa.append(el('p', '', r.nome + ' · ' + (r.adultos ? pessoas(r.adultos, r.criancas) : 'Não vai'))));
        if (!doGrupo.length) caixa.append(el('p', 'dica', 'Nenhuma resposta ainda.'));
        lista.append(caixa);
      });
    }
  }

  $('#reler').onclick = carregarConvite;
  for (const seletor of ['#buscar','#forma','#situacao']) $(seletor).oninput = pesquisar;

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

  /* ---------- Status da leitura automática do e-mail ---------- */

  const MINUTOS_ALERTA_LEITURA = 30;
  const MS_POR_MINUTO = 60000;

  async function carregarStatusLeitura() {
    const alvo = $('#status-leitura');
    const { data, error } = await sb.rpc('status_leitura_pix');
    const s = !error && Array.isArray(data) ? data[0] : null;
    alvo.className = 'status-leitura';
    if (!s) { alvo.textContent = 'Não consegui verificar a leitura automática do e-mail.'; return; }
    if (!s.configurado) {
      alvo.classList.add('atencao');
      alvo.textContent = 'Leitura automática do e-mail ainda não configurada (veja o README, "PIX automático").';
      return;
    }
    if (!s.ultimo_batimento) {
      alvo.classList.add('atencao');
      alvo.textContent = 'Aguardando o primeiro sinal do script do Gmail. Cole a versão nova do script no Apps Script.';
      return;
    }
    const minutos = Math.max(0, Math.round((Date.now() - new Date(s.ultimo_batimento).getTime()) / MS_POR_MINUTO));
    const quando = minutos === 0 ? 'agora há pouco' : 'há ' + minutos + ' min';
    if (minutos > MINUTOS_ALERTA_LEITURA) {
      alvo.classList.add('alerta');
      alvo.textContent = 'Leitura do e-mail parada: último sinal ' + quando + '. Abra o Apps Script e confira "Execuções" (pode precisar autorizar de novo).';
    } else if (s.ultimo_erro) {
      alvo.classList.add('atencao');
      alvo.textContent = 'Leitura do e-mail rodando (' + quando + '), mas com erro: ' + s.ultimo_erro;
    } else {
      alvo.classList.add('ok');
      alvo.textContent = 'Leitura do e-mail: ok, ' + quando + '.';
    }
  }

  /* ---------- Encontros (links por grupo) ---------- */

  /** Link do convite de um encontro: endereço do site + "?código". */
  function linkEncontro(codigo) {
    return new URL('./', location.href).href + '?' + codigo;
  }

  function campo(rotulo, entrada, ajuda) {
    const label = el('label', '', rotulo);
    if (ajuda) label.append(' ', el('span', '', ajuda));
    label.append(entrada);
    return label;
  }

  async function carregarEncontros() {
    const { data, error } = await sb.from('eventos').select('*').order('ordem');
    const alvo = $('#encontros');
    alvo.replaceChildren();
    if (error) { alvo.append(el('p', 'mensagem erro-msg', 'Não consegui carregar os encontros: ' + error.message)); return; }
    encontros = data || [];
    encontros.forEach(e => {
      const form = el('form', 'encontro grade-form');
      form.noValidate = true;
      form.append(el('h3', '', nomeEncontro(e)));
      const data = el('input'); data.type = 'date'; data.value = e.data; data.required = true;
      const hora = el('input'); hora.type = 'time'; hora.value = e.horario || '';
      const confirmada = el('input'); confirmada.type = 'checkbox'; confirmada.checked = e.data_confirmada;
      form.append(campo('Data', data), campo('Horário', hora, '(opcional)'));
      let limite = null;
      if (e.confirmar_presenca) {
        limite = el('input'); limite.type = 'number'; limite.min = '1'; limite.step = '1'; limite.value = e.limite_pessoas || '';
        form.append(campo('Limite de pessoas', limite, '(opcional)'));
      } else {
        form.append(el('p', 'dica', 'Sem confirmação de presença neste encontro.'));
      }
      const caixa = el('label', 'caixa');
      caixa.append(confirmada, ' Data confirmada (mostra "Salvar na agenda")');
      form.append(caixa);
      const contato = el('input'); contato.type = 'text'; contato.maxLength = TAMANHO_MAXIMO_CONTATO; contato.value = e.contato_nome || ''; contato.placeholder = 'Márcio';
      const zap = el('input'); zap.type = 'tel'; zap.inputMode = 'numeric'; zap.placeholder = 'Vazio = WhatsApp geral';
      zap.value = e.contato_whatsapp ? String(e.contato_whatsapp).slice(DDI_BRASIL.length) : '';
      form.append(campo('Quem atende no WhatsApp', contato), campo('WhatsApp deste encontro', zap, '(com DDD)'));
      const link = linkEncontro(e.codigo);
      const linha = el('p', 'link-encontro');
      linha.append(el('code', '', link), botao('Copiar link', 'fantasma', async ev => {
        const alvoBotao = ev.currentTarget;
        try { await navigator.clipboard.writeText(link); alvoBotao.textContent = 'Copiado!'; }
        catch { alvoBotao.textContent = 'Copie o link ao lado'; }
        setTimeout(() => { alvoBotao.textContent = 'Copiar link'; }, TEMPO_AVISO_COPIA_MS);
      }));
      form.append(linha);
      const salvar = el('button', 'botao', 'Salvar'); salvar.type = 'submit';
      const status = el('p', 'mensagem'); status.setAttribute('role', 'status');
      form.append(salvar, status);
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        if (!data.value) { status.textContent = 'Escolha a data.'; status.classList.add('erro-msg'); return; }
        const valorLimite = limite && limite.value ? Number(limite.value) : null;
        if (limite && limite.value && !(Number.isInteger(valorLimite) && valorLimite >= 1)) {
          status.textContent = 'O limite precisa ser um número inteiro.'; status.classList.add('erro-msg'); return;
        }
        const numero = normalizarWhatsapp(zap.value);
        if (numero === '') { status.textContent = 'Confira o WhatsApp: DDD e número, só com dígitos.'; status.classList.add('erro-msg'); return; }
        const mudancas = { data: data.value, horario: hora.value ? hora.value.slice(0, 5) : null, data_confirmada: confirmada.checked,
          contato_nome: contato.value.trim() || null, contato_whatsapp: numero };
        if (limite) mudancas.limite_pessoas = valorLimite;
        const { error: erro } = await sb.from('eventos').update(mudancas).eq('codigo', e.codigo);
        status.classList.toggle('erro-msg', !!erro);
        status.textContent = erro ? 'Não deu para salvar: ' + erro.message : 'Salvo! O link já mostra a nova informação.';
        if (!erro) { Object.assign(e, mudancas); carregarConvite(); }
      });
      alvo.append(form);
    });
  }

  /* ---------- Lista e ajuda (encerrar a lista, WhatsApp) ---------- */

  async function carregarEvento() {
    carregarEncontros().then(carregarConvite);
    const { data, error } = await sb.from('configuracao_site').select('*').eq('id', 1).single();
    if (error || !data) { mensagem('#msg-evento', 'Não consegui carregar as configurações.', true); return; }
    $('#evento-encerrada').checked = !!data.lista_encerrada;
    $('#evento-whatsapp').value = data.whatsapp ? String(data.whatsapp).slice(DDI_BRASIL.length) : '';
  }

  /**
   * Normaliza o WhatsApp digitado: só dígitos e com o DDI do Brasil na frente.
   * @param {string} texto Ex.: "(85) 99999-9999".
   * @returns {string|null} Número normalizado, null se vazio, ou "" se inválido.
   */
  function normalizarWhatsapp(texto) {
    const digitos = String(texto || '').replace(/[^0-9]/g, '');
    if (!digitos) return null;
    const numero = digitos.length <= TAMANHO_MAXIMO_SEM_DDI ? DDI_BRASIL + digitos : digitos;
    return PADRAO_WHATSAPP.test(numero) ? numero : '';
  }

  $('#form-evento').addEventListener('submit', async function (e) {
    e.preventDefault();
    const encerrar = $('#evento-encerrada').checked;
    const whatsapp = normalizarWhatsapp($('#evento-whatsapp').value);
    if (whatsapp === '') { mensagem('#msg-evento', 'Confira o WhatsApp: DDD e número, só com dígitos.', true); return; }
    if (encerrar && !window.confirm('Encerrar a lista? Ninguém mais consegue reservar (dá para reabrir depois).')) return;
    const { error } = await sb.from('configuracao_site').update({
      lista_encerrada: encerrar,
      whatsapp: whatsapp
    }).eq('id', 1);
    if (error) { mensagem('#msg-evento', 'Não deu para salvar: ' + error.message, true); return; }
    mensagem('#msg-evento', 'Salvo! O site já mostra a nova informação.');
  });

  /* ---------- Agradecimentos e planilha ---------- */

  function descreverPresente(c) {
    if (!c.presente_id) return 'a contribuição de ' + moeda.format(c.valor);
    const item = presentePorId(c.presente_id);
    const nome = item ? item.nome : c.presente_id;
    if (item && c.partes >= item.cotas) return nome;
    return (c.partes === 1 ? '1 parte' : c.partes + ' partes') + ' de ' + nome;
  }

  function juntar(lista) {
    if (lista.length <= 1) return lista.join('');
    return lista.slice(0, -1).join(', ') + ' e ' + lista[lista.length - 1];
  }

  function mensagemAgradecimento(nome, contribs) {
    return 'Oi, ' + nome + '! Muito obrigado pelo presente: ' + juntar(contribs.map(descreverPresente))
      + '. Ficamos muito felizes com o carinho 💛 Beijos, Maísa e Márcio';
  }

  function renderAgradecimentos() {
    const alvo = $('#lista-agradecimentos');
    alvo.replaceChildren();
    const grupos = Object.create(null);
    estado.contribuicoes
      .filter(function (c) { return c.status === STATUS.CONFIRMADO; })
      .forEach(function (c) {
        const chave = (c.nome || '').trim() || 'Sem nome';
        (grupos[chave] = grupos[chave] || []).push(c);
      });
    const nomes = Object.keys(grupos).sort(function (a, b) {
      if (a === 'Sem nome') return 1;
      if (b === 'Sem nome') return -1;
      return a.localeCompare(b, 'pt-BR');
    });
    if (!nomes.length) { alvo.appendChild(el('p', 'vazio dica', 'Nenhum presente confirmado ainda.')); return; }
    nomes.forEach(function (nome) {
      const lista = grupos[nome];
      const total = lista.reduce(function (s, c) { return s + c.valor; }, 0);
      const caixa = el('article', 'agradecimento');
      caixa.appendChild(el('strong', '', nome + ' · ' + moeda.format(total)));
      const ul = el('ul');
      lista.forEach(function (c) { ul.appendChild(el('li', '', descreverPresente(c) + (c.forma === FORMA_NO_DIA ? ' (entregou no dia)' : ''))); });
      caixa.appendChild(ul);
      if (nome === 'Sem nome') {
        caixa.appendChild(el('p', 'dica', 'PIX que chegaram sem aviso pelo site: confira o nome de quem pagou no app do banco.'));
      } else {
        caixa.appendChild(botao('Copiar mensagem', 'fantasma', function (e) {
          const b = e.currentTarget;
          const texto = mensagemAgradecimento(nome, lista);
          const ok = function () { b.textContent = 'Copiado!'; setTimeout(function () { b.textContent = 'Copiar mensagem'; }, 1800); };
          try { navigator.clipboard.writeText(texto).then(ok, function () { window.prompt('Copie a mensagem:', texto); }); }
          catch (falha) { window.prompt('Copie a mensagem:', texto); }
        }));
      }
      const enviado = lista.every(c => c.agradecido);
      caixa.append(botao(enviado ? 'Agradecido ✓ · Desfazer' : 'Marcar agradecimento enviado', 'fantasma', async e => {
        const alvoBotao = e.currentTarget;
        alvoBotao.disabled = true;
        const { error } = await sb.from('contribuicoes').update({ agradecido: !enviado }).in('id', lista.map(c => c.id));
        if (error) { alvoBotao.disabled = false; caixa.append(el('p', '', 'Não foi possível atualizar.')); return; }
        await carregarContribuicoes();
      }));
      alvo.appendChild(caixa);
    });
  }

  function campoCsv(valor) {
    const texto = String(valor === null || valor === undefined ? '' : valor);
    return /[";\n]/.test(texto) ? '"' + texto.replace(/"/g, '""') + '"' : texto;
  }

  function exportarCsv() {
    const cabecalho = ['Data', 'Nome', 'Presente', 'Partes', 'Valor', 'Forma', 'Situação', 'Origem'];
    const formaTexto = { pix: 'PIX', no_dia: 'Entrega no dia' };
    const linhas = estado.contribuicoes.slice().reverse().map(function (c) {
      return [
        dataHora.format(new Date(c.criado_em)),
        c.nome || '',
        nomePresente(c.presente_id),
        c.presente_id ? c.partes : '',
        c.valor.toFixed(2).replace('.', ','),
        formaTexto[c.forma] || c.forma,
        c.status,
        c.origem
      ].map(campoCsv).join(';');
    });
    const conteudo = '﻿' + [cabecalho.join(';')].concat(linhas).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
    link.download = 'presentes-casa-nova-mmj.csv';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
  }

  $('#exportar-csv').addEventListener('click', exportarCsv);

  /* ---------- Mural de fotos ---------- */

  const LADO_MAXIMO_FOTO = 1600;
  const QUALIDADE_JPEG = 0.82;
  const PASTA_FOTOS = 'fotos';
  const TAMANHO_MAXIMO_LEGENDA = 120;

  function urlFoto(caminho) { return cfg.url + '/storage/v1/object/public/' + PASTA_FOTOS + '/' + caminho; }

  function preencherPresentesFoto() {
    const select = $('#foto-presente');
    const atual = select.value;
    select.replaceChildren();
    const vazio = el('option', '', 'Nenhum');
    vazio.value = '';
    select.appendChild(vazio);
    estado.presentes.filter(function (p) { return p.ativo !== false; }).forEach(function (p) {
      const o = el('option', '', p.nome);
      o.value = p.id;
      select.appendChild(o);
    });
    select.value = atual;
  }

  /** Reduz a foto no próprio aparelho (máx. 1600 px, JPEG) antes de enviar. */
  function reduzirFoto(arquivo) {
    return new Promise(function (resolver, rejeitar) {
      const img = new Image();
      const url = URL.createObjectURL(arquivo);
      img.onload = function () {
        const escala = Math.min(1, LADO_MAXIMO_FOTO / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * escala);
        canvas.height = Math.round(img.naturalHeight * escala);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) { blob ? resolver(blob) : rejeitar(new Error('nao_converteu')); }, 'image/jpeg', QUALIDADE_JPEG);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rejeitar(new Error('imagem_invalida')); };
      img.src = url;
    });
  }

  /**
   * Formulário recolhido para corrigir a data e a legenda de uma foto já publicada.
   * @param {object} f Linha da tabela fotos.
   * @returns {HTMLElement}
   */
  function formEdicaoFoto(f) {
    const detalhes = el('details', 'editar-foto');
    detalhes.appendChild(el('summary', '', 'Editar data e legenda'));
    const form = el('form', 'grade-form');
    form.noValidate = true;
    const data = el('input'); data.type = 'date'; data.value = f.tirada_em || '';
    const legenda = el('input'); legenda.type = 'text'; legenda.maxLength = TAMANHO_MAXIMO_LEGENDA; legenda.value = f.legenda || '';
    form.append(campo('Data da foto', data), campo('Legenda', legenda));
    const salvar = el('button', 'botao', 'Salvar'); salvar.type = 'submit';
    const status = el('p', 'mensagem'); status.setAttribute('role', 'status');
    form.append(salvar, status);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      salvar.disabled = true;
      const { error } = await sb.from('fotos').update({ tirada_em: data.value || null, legenda: legenda.value.trim() || null }).eq('id', f.id);
      salvar.disabled = false;
      if (error) { status.classList.add('erro-msg'); status.textContent = 'Não deu para salvar: ' + error.message; return; }
      mensagem('#msg-foto', 'Foto atualizada! O mural já mostra a correção.');
      carregarFotos();
    });
    detalhes.appendChild(form);
    return detalhes;
  }

  async function carregarFotos() {
    const { data, error } = await sb.from('fotos').select('*').order('tirada_em', { ascending: true, nullsFirst: false }).order('criado_em');
    const alvo = $('#lista-fotos');
    alvo.replaceChildren();
    if (error) { mensagem('#msg-foto', 'Não consegui carregar as fotos: ' + error.message, true); return; }
    (data || []).forEach(function (f) {
      const caixa = el('figure', 'miniatura');
      const img = el('img');
      img.src = urlFoto(f.caminho);
      img.alt = f.legenda || 'Foto do mural';
      img.loading = 'lazy';
      caixa.appendChild(img);
      caixa.appendChild(el('p', '', (f.tirada_em ? f.tirada_em.split('-').reverse().join('/') + ' · ' : '') + (f.legenda || (f.presente_id ? nomePresente(f.presente_id) : 'Sem legenda'))));
      caixa.appendChild(formEdicaoFoto(f));
      caixa.appendChild(botao('Apagar', 'perigo', async function () {
        if (!window.confirm('Apagar esta foto do mural?')) return;
        await sb.storage.from(PASTA_FOTOS).remove([f.caminho]);
        const { error: erro } = await sb.from('fotos').delete().eq('id', f.id);
        if (erro) { mensagem('#msg-foto', 'Não deu para apagar: ' + erro.message, true); return; }
        mensagem('#msg-foto', 'Foto apagada.');
        carregarFotos();
      }));
      alvo.appendChild(caixa);
    });
    if (!(data || []).length) alvo.appendChild(el('p', 'vazio dica', 'Nenhuma foto ainda.'));
  }

  $('#form-foto').addEventListener('submit', async function (e) {
    e.preventDefault();
    const arquivo = $('#foto-arquivo').files[0];
    if (!arquivo) { mensagem('#msg-foto', 'Escolha uma foto.', true); return; }
    $('#enviar-foto').disabled = true;
    mensagem('#msg-foto', 'Enviando…');
    try {
      const blob = await reduzirFoto(arquivo);
      const caminho = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
      const envio = await sb.storage.from(PASTA_FOTOS).upload(caminho, blob, { contentType: 'image/jpeg', upsert: false });
      if (envio.error) throw envio.error;
      const { error } = await sb.from('fotos').insert({
        caminho: caminho,
        legenda: $('#foto-legenda').value.trim() || null,
        tirada_em: $('#foto-data').value || null,
        presente_id: $('#foto-presente').value || null
      });
      if (error) { await sb.storage.from(PASTA_FOTOS).remove([caminho]); throw error; }
      mensagem('#msg-foto', 'Foto publicada no mural!');
      $('#form-foto').reset();
      carregarFotos();
    } catch (falha) {
      mensagem('#msg-foto', 'Não deu para enviar: ' + (falha.message || falha), true);
    } finally {
      $('#enviar-foto').disabled = false;
    }
  });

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
