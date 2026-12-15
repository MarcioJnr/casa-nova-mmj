/**
 * Lista de presentes da casa nova MMJ.
 * Carrega data/presentes.json (catálogo) e o resumo de partes do Supabase,
 * desenha a planta, os cards e o modal de PIX, e registra a reserva do convidado.
 */
(function () {
  'use strict';

  const CAMINHO_DADOS = 'data/presentes.json';
  const CHAVE_RESERVAS = 'mmj-minhas-reservas';
  const STATUS_RESERVADO = 'reservado';
  const STATUS_CONFIRMADO = 'confirmado';
  const STATUS_DESCARTADO = 'descartado';
  const CHAVE_NOME = 'mmj-nome';
  const TAMANHO_MAXIMO_NOME = 60;
  const ERRO_SEM_PARTES = 'sem_partes';
  const ERRO_LIMITE = 'limite_reservas';
  const ERRO_ENCERRADA = 'lista_encerrada';
  const LIMITE_AGUARDANDO_POR_NAVEGADOR = 5;
  const PERCENTUAL_COMPLETO = 100;
  const URL_SITE = 'https://marciojnr.github.io/casa-nova-mmj/';
  const TITULO_EVENTO = 'Almoço de casa nova da Maísa e do Márcio';
  const CHAVE_PENDENTE = 'mmj-pix-pendente';
  const VALIDADE_PENDENTE_MS = 6 * 60 * 60 * 1000;
  const LARGURA_CELULAR = 800;
  const FORMA_PIX = 'pix';
  const FORMA_NO_DIA = 'no_dia';
  const PERCENTUAL_TOTAL = 100;
  const COMODO_INICIAL = 'sala';
  const ID_LIVRE = 'livre';
  const CORRECAO_QR = 'M';
  const TAMANHO_CELULA_QR = 4;
  const MARGEM_QR = 2;
  const DURACAO_CONFETE_MS = 3200;
  const QUANTIDADE_CONFETE = 140;
  const CORES_CONFETE = ['#2b59a6', '#c8643b', '#d49a2a', '#4f8f83', '#b65c6f', '#e8dcc7'];
  const CHANCE_PIZZA = 0.18;
  const ATRASO_ROLAGEM_MS = 1500;
  const CENTAVOS_POR_REAL = 100;
  const PADRAO_LINK = /^https:\/\//i;
  const COR_PADRAO = '#5b6683';
  const PADRAO_COR = /^#[0-9a-f]{3,8}$/i;
  const TEMPO_FEEDBACK_COPIA_MS = 1800;
  const VALORES_SUGERIDOS = [30, 50, 100, 200];
  const VALOR_MINIMO_LIVRE = 1;
  const MENSAGEM_AJUDA_PIX = 'Oi! Estou tentando dar um presente pela lista da casa nova e queria uma ajuda com o PIX.';

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moedaCurta = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  const $ = function (seletor) { return document.querySelector(seletor); };

  const estado = { config: null, dados: null, aberto: null, planta: null, minhas: lerMinhas(), situacao: {}, online: false, catalogoOk: false, pendente: null, modalAtual: null };

  /** Escapa texto vindo do JSON antes de entrar em HTML. */
  function esc(texto) {
    return String(texto).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function formatar(valor) {
    return Number.isInteger(valor) ? moedaCurta.format(valor) : moeda.format(valor);
  }

  /* ---------- Reservas deste navegador (o id é a "chave" para cancelar) ---------- */

  function lerMinhas() {
    try {
      const lista = JSON.parse(localStorage.getItem(CHAVE_RESERVAS));
      return Array.isArray(lista) ? lista : [];
    } catch (e) { return []; }
  }

  function gravarMinhas() {
    try { localStorage.setItem(CHAVE_RESERVAS, JSON.stringify(estado.minhas)); } catch (e) { /* sem storage */ }
  }

  function adicionarMinha(reserva) {
    estado.minhas.push(reserva);
    estado.situacao[reserva.id] = STATUS_RESERVADO;
    gravarMinhas();
  }

  function removerMinha(id) {
    estado.minhas = estado.minhas.filter(function (r) { return r.id !== id; });
    delete estado.situacao[id];
    gravarMinhas();
  }

  /** Reservas deste navegador que ainda valem (aguardando ou confirmadas). */
  function minhasDoItem(itemId) {
    return estado.minhas.filter(function (r) {
      const s = estado.situacao[r.id] || STATUS_RESERVADO;
      return r.itemId === itemId && s !== STATUS_DESCARTADO;
    });
  }

  /** Pergunta ao banco a situação das reservas guardadas e esquece as descartadas. */
  function atualizarSituacao() {
    const ids = estado.minhas.map(function (r) { return r.id; });
    if (!ids.length) return Promise.resolve();
    return Api.situacao(ids).then(function (linhas) {
      if (!Array.isArray(linhas)) return;
      const vistos = {};
      (linhas || []).forEach(function (l) { vistos[l.id] = l.status; });
      estado.minhas = estado.minhas.filter(function (r) { return vistos[r.id] && vistos[r.id] !== STATUS_DESCARTADO; });
      estado.situacao = {};
      estado.minhas.forEach(function (r) { estado.situacao[r.id] = vistos[r.id]; });
      gravarMinhas();
    }, function () { /* sem backend: mantém o que tem */ });
  }

  function descreverReserva(r) {
    return moeda.format(r.valor || 0) + (r.forma === FORMA_NO_DIA ? ' · vai levar no dia' : ' · aguardando o PIX chegar');
  }

  /** Centavos que identificam o presente no extrato do PIX (código 1 = R$ 0,01). */
  function centavosIdentificador(item) {
    const codigo = Number(item.codigo) || 0;
    return codigo > 0 && codigo < CENTAVOS_POR_REAL ? codigo / CENTAVOS_POR_REAL : 0;
  }

  function valorCota(item) { return Math.round((item.valor / item.cotas) * 100) / 100; }
  function reservadas(item) { return Number(item.reservadas) || 0; }
  function ocupadas(item) { return Math.min(item.cotas, item.cotasPresenteadas + reservadas(item)); }
  function restantes(item) { return Math.max(0, item.cotas - ocupadas(item)); }

  function lerNome() {
    try { return localStorage.getItem(CHAVE_NOME) || ''; } catch (e) { return ''; }
  }

  function salvarNome(nome) {
    try { localStorage.setItem(CHAVE_NOME, nome); } catch (e) { /* sem storage */ }
  }

  /** Aplica o resumo do banco: confirmadas viram "presenteadas" e reservadas ficam à parte. */
  function aplicarResumo(linhas) {
    const mapa = {};
    (linhas || []).forEach(function (l) { mapa[l.presente_id] = l; });
    estado.dados.presentes.forEach(function (p) {
      const l = mapa[p.id];
      p.cotasPresenteadas = l ? Number(l.confirmadas) || 0 : 0;
      p.reservadas = l ? Number(l.reservadas) || 0 : 0;
    });
    estado.online = true;
  }

  /** Busca o resumo no Supabase; se falhar, mantém os números do JSON. */
  function atualizarResumo() {
    return Promise.all([Api.resumo(), atualizarSituacao()]).then(function (respostas) {
      const linhas = respostas[0];
      if (!Array.isArray(linhas)) throw new Error('sem_resumo');
      aplicarResumo(linhas);

      renderGrade();
      renderProgresso();
    }).catch(function () {
      estado.online = false;
      renderGrade();
    });
  }
  function corComodo(id) {
    const c = estado.dados.comodos.find(function (x) { return x.id === id; });
    return c && PADRAO_COR.test(c.cor || '') ? c.cor : COR_PADRAO;
  }

  function nomeComodo(id) {
    const c = estado.dados.comodos.find(function (x) { return x.id === id; });
    return c ? c.nome : '';
  }

  /** Percentual presenteado por cômodo e geral, em valor. */
  function calcularProgresso() {
    const porComodo = {};
    const somas = {};
    let total = 0;
    let dado = 0;
    estado.dados.presentes.forEach(function (p) {
      const recebido = valorCota(p) * ocupadas(p);
      somas[p.comodo] = somas[p.comodo] || { total: 0, dado: 0 };
      somas[p.comodo].total += p.valor;
      somas[p.comodo].dado += recebido;
      total += p.valor;
      dado += recebido;
    });
    Object.keys(somas).forEach(function (id) {
      porComodo[id] = somas[id].total ? (somas[id].dado / somas[id].total) * PERCENTUAL_TOTAL : 0;
    });
    return { porComodo: porComodo, geral: total ? (dado / total) * PERCENTUAL_TOTAL : 0 };
  }

  function renderProgresso() {
    const progresso = calcularProgresso();
    const pct = Math.round(progresso.geral);
    $('#pct-geral').textContent = pct ? pct + '% da casa montada' : 'Conheça nosso cantinho';
    $('#barra-geral').style.width = progresso.geral + '%';
    $('#aviso-completa').hidden = !(progresso.geral >= PERCENTUAL_COMPLETO) || listaEncerrada();
    const nomes = {};
    estado.dados.comodos.forEach(function (c) { nomes[c.id] = c.nome; });
    const itens = {};
    estado.dados.presentes.forEach(function (p) { itens[p.id] = { cotas: p.cotas, dadas: ocupadas(p), comodo: p.comodo }; });
    estado.planta.atualizar(progresso.porComodo, nomes, itens);
  }

  /**
   * Quadradinhos da janela do PIX: partes já dadas, aguardando, as que a pessoa está escolhendo e as livres.
   * @param {object} item Presente em partes.
   * @param {number} escolhidas Partes escolhidas agora no + e −.
   * @returns {string} HTML dos quadradinhos.
   */
  function renderCotasModal(item, escolhidas) {
    const dadas = Math.min(item.cotas, item.cotasPresenteadas);
    const ocupadasAgora = ocupadas(item);
    let html = '';
    for (let i = 0; i < item.cotas; i++) {
      const classe = i < dadas ? ' dada' : i < ocupadasAgora ? ' reservada' : i < ocupadasAgora + escolhidas ? ' escolhida' : '';
      html += '<span class="cota' + classe + '"></span>';
    }
    const rotulo = escolhidas + (escolhidas === 1 ? ' parte escolhida' : ' partes escolhidas') + ' de ' + item.cotas;
    return '<div class="cotas" role="img" aria-label="' + rotulo + '">' + html + '</div>';
  }

  /** Progresso em partes, para presentes em partes já começados. */
  function renderFalta(item) {
    const falta = restantes(item);
    if (item.cotas <= 1 || falta === 0 || falta === item.cotas) return '';
    const pct = (ocupadas(item) / item.cotas) * PERCENTUAL_TOTAL;
    return '<div class="falta"><p>' + ocupadas(item) + ' de ' + item.cotas + ' partes escolhidas' + '</p><div class="barrinha"><span style="width:' + pct.toFixed(1) + '%"></span></div></div>';
  }

  /** Cartão de um presente (dentro do cômodo aberto). */
  function renderItem(p) {
    const falta = restantes(p);
    const completo = falta === 0;
    const minhas = minhasDoItem(p.id);
    const entrega = $('#modo').value === 'entrega';
    const parcial = !entrega && $('#base').value !== 'inteiro' && p.cotas > 1 && !completo;
    const ativo = Reservas.disponivel(estado);
    return '<article class="item' + (completo ? ' completo' : '') + '" style="--c:' + corComodo(p.comodo) + '">'
      + '<div class="ilustracao"><svg aria-hidden="true" data-desenho="' + esc(p.id) + '" viewBox="0 0 48 48"><path d="M8 20h32v22H8zM5 13h38v7H5zM24 13v29M24 13Q4 2 14 2Q20 2 24 13Q29 2 34 2Q44 2 24 13" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
      + '<small>' + esc(nomeComodo(p.comodo)) + '</small></div>'
      + '<h3>' + esc(p.nome) + '</h3>'
      + '<p class="item-desc">' + esc(p.descricao || '') + '</p>'
      + (PADRAO_LINK.test(p.link || '')
        ? '<a class="link-loja" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">Ver um modelo na loja</a>'
        : '')
      + minhas.map(function (r) {
        return estado.situacao[r.id] === STATUS_CONFIRMADO
          ? '<p class="selo">Seu presente foi confirmado. Obrigado!</p>'
          : '<div class="minha"><p>Você escolheu ' + esc(descreverReserva(r)) + '</p>'
            + '<button type="button" class="link-botao" data-cancelar="' + esc(r.id) + '">Mudei de ideia</button></div>';
      }).join('')
      + renderFalta(p)
      + '<div class="item-rodape">'
      + '<p class="preco">' + (parcial ? 'A partir de ' + formatar(valorCota(p)) + '<small> · Total ' + formatar(p.valor) + '</small>' : formatar(p.valor)) + '</p>'
      + (completo || !ativo
        ? '<button class="botao" disabled>' + (listaEncerrada() ? 'Lista encerrada' : !ativo ? 'Em consulta' : 'Já escolhido') + '</button>'
        : '<button class="botao" data-presentear="' + esc(p.id) + '">' + (entrega ? 'Levar este presente' : 'Quero presentear') + '</button>')
      + '</div></article>';
  }

  /** Presentes do cômodo, com os que ainda faltam primeiro. */
  function itensDoComodo(id) {
    return estado.filtrados
      .filter(function (p) { return p.comodo === id; })
      .slice()
      .sort(function (a, b) { return (restantes(a) === 0) - (restantes(b) === 0); });
  }

  /** Quanto falta (em reais) para completar os presentes do cômodo. */
  function faltaDoComodo(itens) {
    const total = itens.reduce(function (soma, p) { return soma + valorCota(p) * restantes(p); }, 0);
    return Math.round(total * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL;
  }

  /** Cômodos com presentes: a sala (que abre primeiro) no topo e os completos no fim; a ordem não muda enquanto a pessoa navega. */
  function comodosDaLista() {
    return estado.dados.comodos
      .map(function (c) {
        const itens = itensDoComodo(c.id);
        return { id: c.id, nome: c.nome, itens: itens, falta: faltaDoComodo(itens) };
      })
      .filter(function (c) { return c.itens.length > 0; })
      .sort(function (a, b) {
        return ((a.falta === 0) - (b.falta === 0))
          || ((b.id === COMODO_INICIAL) - (a.id === COMODO_INICIAL));
      });
  }

  /** Lista em sanfona: um cômodo aberto por vez, os outros só com o resumo. */
  function renderGrade() {
    if (!estado.dados) return;
    const entrega = $('#modo').value === 'entrega';
    $('#base').disabled = entrega;
    if (entrega) $('#base').value = 'inteiro';
    const filtro = { entrega, base: $('#base').value, ordem: $('#ordem').value,
      limite: Number($('#limite').value), disponiveis: $('#disponiveis').checked };
    estado.filtrados = Catalogo.filtrar(estado.dados.presentes, filtro, restantes);
    const consulta = !(estado.catalogoOk && estado.online && estado.config);
    $('#aviso-rede').hidden = !consulta;
    document.querySelectorAll('#caminhos [data-caminho]:not([data-caminho="lista"])').forEach(botao => {
      botao.disabled = consulta || listaEncerrada();
    });
    $('#criterio').textContent = entrega ? 'Reserve o produto inteiro antes de comprar. Os preços são referências.'
      : 'Escolha uma parte ou o presente inteiro. No Pix, os centavos identificam o item.';
    MeusPresentes.render($('#minhas'), estado, nomeDaReserva, moeda, esc);
    if (!estado.filtrados.length) {
      $('#grade').innerHTML = '<p class="vazio">Nenhum presente encontrado. Experimente limpar os filtros.</p>';
      return;
    }
    if (filtro.ordem !== 'comodo') {
      $('#grade').innerHTML = '<div class="grade-itens">' + estado.filtrados.map(renderItem).join('') + '</div>';
      Catalogo.ilustrar($('#grade'));
      return;
    }
    const comodos = comodosDaLista();
    if (estado.aberto && !comodos.some(c => c.id === estado.aberto)) {
      estado.aberto = comodos[0]?.id || null;
    }
    $('#grade').innerHTML = comodos.map(function (c) {
      const aberto = estado.aberto === c.id;
      const resumo = c.falta === 0
        ? 'Completo ✓'
        : c.itens.length + (c.itens.length === 1 ? ' presente' : ' presentes');
      return '<section class="comodo-secao' + (aberto ? ' aberto' : '') + (c.falta === 0 ? ' completo' : '') + '" id="secao-' + esc(c.id) + '" style="--c:' + corComodo(c.id) + '">'
        + '<h3 class="comodo-titulo"><button type="button" data-abrir="' + esc(c.id) + '" aria-expanded="' + aberto + '" aria-controls="itens-' + esc(c.id) + '">'
        + '<span class="comodo-nome">' + esc(c.nome) + '<small>' + esc(resumo) + '</small></span>'
        + '<span class="seta" aria-hidden="true">' + (aberto ? '▾' : '▸') + '</span></button></h3>'
        + (aberto ? '<div class="grade-itens" id="itens-' + esc(c.id) + '">' + c.itens.map(renderItem).join('') + '</div>' : '')
        + '</section>';
    }).join('');
    Catalogo.ilustrar($('#grade'));
  }

  /**
   * Abre um cômodo (fechando o anterior) ou fecha o que já estava aberto.
   * @param {string} id Cômodo.
   * @param {boolean} rolar Leva a tela até o cômodo.
   * @param {boolean} doPlanta Veio de um toque na planta (espera os mascotes andarem).
   */
  function abrirComodo(id, rolar, doPlanta) {
    const fechar = estado.aberto === id && !doPlanta;
    estado.aberto = fechar ? null : id;
    estado.planta.destacar(estado.aberto);
    if (!fechar) estado.planta.irPara(id);
    renderGrade();
    if (!rolar || fechar) return;
    const secao = document.getElementById('secao-' + id);
    if (!secao) return;
    if (doPlanta) setTimeout(function () { secao.scrollIntoView({ block: 'start' }); }, ATRASO_ROLAGEM_MS);
    else secao.scrollIntoView({ block: 'start' });
  }

  /** Cômodo que já começa aberto: a sala, ou o primeiro em que ainda falta algo. */
  function comodoInicial() {
    const comodos = comodosDaLista();
    const sala = comodos.find(function (c) { return c.id === COMODO_INICIAL && c.falta > 0; });
    return sala ? sala.id : (comodos[0] ? comodos[0].id : null);
  }

  /* ---------- Modal de PIX ---------- */

  function gerarQr(texto) {
    const qr = qrcode(0, CORRECAO_QR);
    qr.addData(texto);
    qr.make();
    return qr.createSvgTag({ cellSize: TAMANHO_CELULA_QR, margin: MARGEM_QR, scalable: true });
  }

  function abrirModal() {
    const modal = $('#modal');
    modal.scrollTop = 0;
    $('#modal-corpo').scrollTop = 0;
    if (typeof modal.showModal === 'function') {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
  }

  function fecharModal() {
    const modal = $('#modal');
    if (typeof modal.close === 'function') modal.close(); else modal.removeAttribute('open');
  }

  /** Celular ou tablet: o QR Code não ajuda, o "copia e cola" vem primeiro. */
  function ehCelular() {
    const toque = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return toque || window.innerWidth < LARGURA_CELULAR;
  }

  /* ---------- PIX pendente (para lembrar quem volta do app do banco) ---------- */

  function lerPendente() {
    if (estado.pendente) return estado.pendente;
    try {
      const p = JSON.parse(localStorage.getItem(CHAVE_PENDENTE));
      if (p && Date.now() - p.em < VALIDADE_PENDENTE_MS) return p;
    } catch (e) { /* sem storage */ }
    return null;
  }

  function salvarPendente(p) {
    estado.pendente = p;
    try { localStorage.setItem(CHAVE_PENDENTE, JSON.stringify(p)); } catch (e) { /* sem storage */ }
  }

  function limparPendente() {
    estado.pendente = null;
    try { localStorage.removeItem(CHAVE_PENDENTE); } catch (e) { /* sem storage */ }
    esconderLembrete();
  }

  function itemPorId(id) {
    return id ? estado.dados.presentes.find(function (p) { return p.id === id; }) || null : null;
  }

  function nomeDoPendente(p) {
    const item = itemPorId(p.itemId);
    return item ? item.nome : 'sua contribuição';
  }

  function esconderLembrete() { $('#lembrete').hidden = true; }

  /** Faixa fixa perguntando se a pessoa já fez o PIX (quando o modal está fechado). */
  function mostrarLembrete() {
    const p = lerPendente();
    if (!p || !estado.dados || $('#modal').open) return;
    $('#lembrete-texto').textContent = 'Já fez o PIX de ' + nomeDoPendente(p) + ' (' + moeda.format(p.total) + ')?';
    $('#lembrete').hidden = false;
  }

  /** Ao voltar para a página, lembra de avisar o PIX. */
  function aoVoltarParaPagina() {
    if (document.visibilityState === 'hidden') {
      if ($('#modal').open && estado.modalAtual) salvarPendente(estado.modalAtual);
      return;
    }
    if (!lerPendente()) return;
    if ($('#modal').open && $('#modal-corpo [data-feito]')) {
      const voltou = $('#voltou');
      if (voltou) voltou.hidden = false;
      const feito = $('#modal-corpo [data-feito]');
      feito.classList.add('pulsa');
      feito.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    mostrarLembrete();
  }

  /* ---------- Modal ---------- */

  const PASSOS_CELULAR =
    '<ol class="passos-pix">'
    + '<li>Toque em <strong>Copiar código do PIX</strong>.</li>'
    + '<li>No app do seu banco, entre em <strong>Pix</strong>, depois <strong>Pix Copia e Cola</strong>, e cole.</li>'
    + '<li>Confirme e volte aqui para tocar em <strong>Fiz o PIX</strong>. Se esquecer, tudo bem.</li></ol>';

  /** Link de ajuda no WhatsApp dentro do modal (só quando há número no banco). */
  function ajudaModal(mensagem) {
    const url = Ajuda.link(estado.config && estado.config.whatsapp, mensagem || MENSAGEM_AJUDA_PIX);
    return url ? '<a class="link-ajuda centro" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Precisa de ajuda? Fale com o Márcio no WhatsApp</a>' : '';
  }

  const PASSOS_COMPUTADOR =
    '<ol class="passos-pix">'
    + '<li>No app do banco, entre em <strong>Pix</strong> e escolha <strong>Pagar com QR Code</strong>.</li>'
    + '<li>Aponte a câmera para o código ao lado e confirme.</li>'
    + '<li>Volte aqui e toque em <strong>Fiz o PIX</strong>. Se esquecer, tudo bem.</li></ol>';

  /** Abre o modal para um item (com partes) ou para contribuição livre. */
  function presentear(item, valorLivre, quantidadeInicial) {
    if (!Reservas.disponivel(estado) || (item && !restantes(item))) {
      mensagemModal('Não foi possível abrir o Pix', 'Atualize a lista para conferir a disponibilidade.');
      return;
    }
    const livre = !item;
    const cota = livre ? valorLivre : valorCota(item);
    const maximo = livre ? 1 : Math.max(1, restantes(item));
    let quantidade = Math.min(maximo, Math.max(1, quantidadeInicial || 1));
    let nome = lerNome();
    const celular = ehCelular();

    function montar() {
      const centavos = livre ? 0 : centavosIdentificador(item);
      const total = Math.round((cota * quantidade + centavos) * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL;
      const descricao = livre
        ? 'MMJ contribuicao livre'
        : 'MMJ ' + item.nome + (quantidade > 1 ? ' x' + quantidade : '');
      const codigo = Pix.gerar({
        chave: estado.dados.pix.chave,
        nome: estado.dados.pix.nome,
        cidade: estado.dados.pix.cidade,
        valor: total,
        descricao: descricao
      });
      estado.modalAtual = { itemId: livre ? null : item.id, quantidade: quantidade, total: total, valorLivre: livre ? valorLivre : null, em: Date.now() };

      const qr = '<div class="qr" aria-label="QR Code PIX de ' + moeda.format(total) + '">' + gerarQr(codigo) + '</div>';
      const copiarBotao = '<button type="button" class="botao grande" data-copiar>Copiar código do PIX</button>';
      const codigoVisivel = '<details class="detalhe" id="detalhe-codigo"><summary>Ver o código</summary><code id="codigo-pix">' + esc(codigo) + '</code></details>';

      const maisOpcoes = '<details class="detalhe mais-opcoes" id="mais-opcoes"><summary>Mais opções</summary><div class="mais-corpo">'
        + (celular
          ? GuiaPix.html() + '<details class="detalhe"><summary>Vai pagar por outro celular? Mostrar QR Code</summary>' + qr + '</details>'
          : '<button type="button" class="botao fantasma" data-copiar>Copiar código do PIX</button>')
        + codigoVisivel + '</div></details>';

      $('#modal-corpo').innerHTML =
        '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
        + '<h2 id="modal-titulo">' + (livre ? 'PIX de qualquer valor' : esc(item.nome)) + '</h2>'
        + (!livre && item.cotas > 1
          ? '<div class="passo" style="--c:' + corComodo(item.comodo) + '"><div><p>Com quanto quer ajudar?</p><p class="dica">Falta ' + formatar(Math.round(cota * maximo * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL) + '</p></div>'
            + '<div class="passo-ctrl"><button type="button" data-menos aria-label="Diminuir ' + esc(formatar(cota)) + '"' + (quantidade <= 1 ? ' disabled' : '') + '>−</button>'
            + '<output aria-live="polite">' + formatar(Math.round(cota * quantidade * CENTAVOS_POR_REAL) / CENTAVOS_POR_REAL) + '</output>'
            + '<button type="button" data-mais aria-label="Aumentar ' + esc(formatar(cota)) + '"' + (quantidade >= maximo ? ' disabled' : '') + '>+</button></div>'
            + renderCotasModal(item, quantidade) + '</div>'
            + '<div class="atalhos">' + Valores.atalhos(maximo).map(n =>
              '<button class="botao fantasma" data-qtd="' + n + '" aria-pressed="' + (n === quantidade) + '">'
              + (n === maximo ? (n === item.cotas ? 'Inteiro · ' : 'Completar · ') : '') + formatar(n * cota) + '</button>').join('') + '</div>'
          : '')
        + '<p class="total"><small>Total do Pix</small> ' + moeda.format(total) + '</p>'
        + '<p class="miudo">Confira o destinatário no banco · <strong>' + esc(estado.dados.pix.nome) + '</strong></p>'
        + (centavos ? '<p class="miudo">Os centavos identificam o presente. Não há taxa.</p>' : '')
        + (celular
          ? copiarBotao + PASSOS_CELULAR
          : '<div class="pix-computador">' + qr + PASSOS_COMPUTADOR + '</div>')
        + '<p class="voltou" id="voltou" hidden>Voltou do banco? Se o PIX deu certo, é só tocar em <strong>Fiz o PIX</strong> aqui embaixo.</p>'
        + '<label class="campo-nome"><span>Seu nome <small>(pra gente agradecer)</small></span>'
        + '<input id="nome-pix" type="text" maxlength="' + TAMANHO_MAXIMO_NOME + '" autocomplete="name" value="' + esc(nome) + '"></label>'
        + '<button type="button" class="botao grande feito" data-feito>Fiz o PIX</button>'
        + maisOpcoes
        + ajudaModal();

      const menos = $('#modal-corpo [data-menos]');
      const mais = $('#modal-corpo [data-mais]');
      if (menos) menos.addEventListener('click', function () { quantidade = Math.max(1, quantidade - 1); montar(); $('#modal-corpo [data-menos]').focus(); });
      if (mais) mais.addEventListener('click', function () { quantidade = Math.min(maximo, quantidade + 1); montar(); $('#modal-corpo [data-mais]').focus(); });
      $('#modal-corpo').querySelectorAll('[data-copiar]').forEach(function (b) {
        b.addEventListener('click', function (e) {
          salvarPendente(estado.modalAtual);
          copiar(codigo, e.currentTarget);
        });
      });
      $('#nome-pix').addEventListener('input', function (e) { nome = e.target.value; });
      $('#modal-corpo [data-feito]').addEventListener('click', function (e) {
        avisarPix(item, quantidade, total, nome.trim(), e.currentTarget, FORMA_PIX);
      });
      $('#modal-corpo').querySelectorAll('[data-qtd]').forEach(b => {
        b.onclick = () => {
          quantidade = Number(b.dataset.qtd);
          montar();
          $('#modal-corpo [data-qtd][aria-pressed="true"]').focus();
        };
      });
    }

    esconderLembrete();
    montar();
    abrirModal();
  }

  function copiar(texto, botao) {
    const sucesso = 'Código copiado! Agora abra o app do banco';
    function avisar(ok) {
      botao.textContent = ok ? sucesso : 'Não deu para copiar. Copie o código em "Mais opções"';
      botao.classList.toggle('copiado', ok);
      if (!ok) {
        $('#mais-opcoes').open = true;
        $('#detalhe-codigo').open = true;
      }
    }
    function alternativo() {
      const area = document.createElement('textarea');
      area.value = texto;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      botao.parentNode.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      area.remove();
      avisar(ok);
    }
    try {
      navigator.clipboard.writeText(texto).then(function () { avisar(true); }, alternativo);
    } catch (e) {
      alternativo();
    }
  }

  function listaEncerrada() {
    return !!(estado.config && estado.config.lista_encerrada);
  }

  function aguardandoNesteNavegador() {
    return estado.minhas.filter(function (r) { return (estado.situacao[r.id] || STATUS_RESERVADO) === STATUS_RESERVADO; }).length;
  }

  /** Registra o aviso (PIX feito ou entrega no dia) e mostra o agradecimento. */
  function avisarPix(item, quantidade, total, nome, botao, forma) {
    const entrega = forma === FORMA_NO_DIA;
    if (!Reservas.disponivel(estado) && !listaEncerrada()) {
      mensagemModal('Lista em modo de consulta', Reservas.erro(entrega, false));
      return Promise.resolve();
    }
    const jaPago = entrega ? 'Confira com a gente antes de comprar.' : 'Se já pagou, não repita o Pix. Vamos conferir pelo extrato.';
    if (listaEncerrada()) {
      mensagemModal('A lista foi encerrada', 'Muito obrigado pelo carinho! ' + jaPago);
      return Promise.resolve();
    }
    if (aguardandoNesteNavegador() >= LIMITE_AGUARDANDO_POR_NAVEGADOR) {
      mensagemModal('Você já tem várias reservas aguardando', 'Fale com a gente para conferir suas reservas. ' + jaPago);
      return Promise.resolve();
    }
    if (botao) {
      botao.disabled = true;
      botao.textContent = 'Registrando…';
    }
    if (nome) salvarNome(nome);
    if (forma === FORMA_PIX) limparPendente();
    return Api.reservar(item ? item.id : null, quantidade, total, nome, forma)
      .then(function (id) {
        if (typeof id === 'string' && id) {
          adicionarMinha({ id: id, itemId: item ? item.id : null, partes: quantidade, valor: total, forma: forma, em: Date.now() });
        }
        return atualizarResumo().then(function () { concluir(forma, id); });
      }, function (erro) {
        const texto = String(erro && erro.message);
        if (texto.indexOf(ERRO_ENCERRADA) >= 0 || texto.indexOf(ERRO_LIMITE) >= 0) {
          return carregarConfig().then(function () {
            mensagemModal(texto.indexOf(ERRO_ENCERRADA) >= 0 ? 'A lista foi encerrada' : 'Muitas reservas aguardando nesta conexão',
              (texto.indexOf(ERRO_ENCERRADA) >= 0 ? 'Muito obrigado pelo carinho! ' : 'Tente mais tarde ou fale com a gente pelo WhatsApp. ') + jaPago);
          });
        }
        const esgotou = texto.indexOf(ERRO_SEM_PARTES) >= 0;
        return atualizarResumo().then(() => mensagemModal(
          entrega ? 'Reserva não confirmada' : 'Não conseguimos registrar o aviso',
          Reservas.erro(entrega, esgotou)));
      });
  }

  function concluir(forma, idReserva) {
    // Se o PIX já tinha sido lido do e-mail, o aviso foi ligado a ele e já está confirmado.
    const jaConfirmado = typeof idReserva === 'string' && estado.situacao[idReserva] === STATUS_CONFIRMADO;
    const noDia = forma === FORMA_NO_DIA;
    estado.modalAtual = null;
    const titulo = 'Obrigado!';
    const subtitulo = noDia ? 'Entrega reservada' : jaConfirmado ? 'Pix confirmado' : 'Aviso registrado';
    const texto = noDia ? 'É só levar no almoço. Até lá!'
      : jaConfirmado ? 'Seu Pix chegou. Muito obrigado pelo carinho!' : 'Estamos aguardando a confirmação do Pix. Você não precisa fazer mais nada.';
    const detalhes = !noDia && !jaConfirmado
      ? '<details class="detalhe"><summary>Como a gente confirma o PIX?</summary><p class="dica detalhe-texto">Quando o PIX chega na nossa conta, o presente é confirmado sozinho na lista. Se em 24 horas o PIX não chegar, a reserva é liberada para outra pessoa.</p></details>'
      : '';
    $('#modal-corpo').innerHTML =
      '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
      + '<div class="obrigado"><p class="grande">' + titulo + '</p>'
      + '<h2 id="modal-titulo">' + esc(subtitulo) + '</h2>'
      + '<p class="texto-calmo">' + esc(texto) + '</p></div>'
      + detalhes
      + '<button class="link-botao" data-recado>Deixar um recado</button>'
      + '<button type="button" class="botao" data-fechar>Voltar pra lista</button>'
      + (typeof idReserva === 'string' && idReserva && !jaConfirmado
        ? '<button type="button" class="link-botao centro" data-cancelar="' + esc(idReserva) + '">Mudou de ideia? Cancelar</button>'
        : '');
    abrirModal();
    soltarConfete();
    estado.planta.comemorar();
    estado.planta.falar('Valeu demais!');
    renderGrade();
  }

  /* ---------- Cancelar ("Mudei de ideia") ---------- */

  function nomeDaReserva(r) {
    const item = itemPorId(r.itemId);
    if (r.itemId) return item ? item.nome : 'Presente fora do catálogo';
    return r.forma === FORMA_NO_DIA ? 'Dinheiro no almoço' : 'Pix livre';
  }

  function mensagemModal(titulo, texto) {
    estado.modalAtual = null;
    $('#modal-corpo').innerHTML =
      '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
      + '<h2 id="modal-titulo">' + esc(titulo) + '</h2>'
      + '<p class="dica">' + esc(texto) + '</p>'
      + '<button type="button" class="botao" data-fechar>Fechar</button>';
    abrirModal();
  }

  /** Caminho "Mandar um PIX de qualquer valor": botões de valor prontos e um campo para outro valor. */
  function escolherValor(dinheiro = false) {
    const seguir = valor => dinheiro ? confirmarEntrega(null, valor) : presentear(null, valor);
    esconderLembrete();
    $('#modal-corpo').innerHTML =
      '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
      + '<p class="item-comodo">' + (dinheiro ? 'Dinheiro no almoço' : 'Pix livre') + '</p>'
      + '<h2 id="modal-titulo">Com quanto quer contribuir?</h2>'
      + '<p class="dica">Escolha ou digite um valor em reais, sem centavos.</p>'
      + '<div class="valores">' + VALORES_SUGERIDOS.map(function (v) {
        return '<button type="button" class="botao fantasma valor-pronto" data-valor="' + v + '">' + formatar(v) + '</button>';
      }).join('') + '</div>'
      + '<form class="livre-form" id="form-valor" novalidate><label for="valor-modal">Outro valor</label>'
      + '<div class="livre-linha"><span class="moeda">R$</span><input id="valor-modal" type="number" inputmode="decimal" min="' + VALOR_MINIMO_LIVRE + '" step="1" placeholder="Ex.: 80">'
      + '<button type="submit" class="botao">Continuar</button></div>'
      + '<p class="erro" id="erro-valor" role="alert"></p></form>'
      + ajudaModal(dinheiro ? AJUDA_ENTREGA : null);
    abrirModal();
    $('#modal-corpo').querySelectorAll('[data-valor]').forEach(function (b) {
      b.addEventListener('click', function () { seguir(Number(b.dataset.valor)); });
    });
    $('#form-valor').addEventListener('submit', function (e) {
      e.preventDefault();
      const valor = Valores.ler($('#valor-modal').value);
      if (!(valor >= VALOR_MINIMO_LIVRE)) {
        $('#erro-valor').textContent = 'Use reais inteiros entre R$ 1 e R$ 100.000.';
        return;
      }
      seguir(valor);
    });
  }

  const AJUDA_ENTREGA = 'Oi! Posso tirar uma dúvida sobre levar o presente no almoço?';

  function opcoes(titulo, corpo, ajuda) {
    estado.modalAtual = null;
    $('#modal-corpo').innerHTML = '<button class="fechar" data-fechar aria-label="Fechar">×</button>'
      + '<h2 id="modal-titulo">' + esc(titulo) + '</h2>' + corpo + ajudaModal(ajuda);
    abrirModal();
  }

  function escolherEntrega() {
    opcoes('O que você vai levar?',
      '<button class="botao" id="produto">Um presente da lista</button>'
      + '<button class="botao fantasma" id="dinheiro">Dinheiro no almoço</button>'
      + '<p>Se preferir levar outra coisa, não precisa reservar.</p>', AJUDA_ENTREGA);
    $('#produto').onclick = () => { fecharModal(); listar(true); };
    $('#dinheiro').onclick = () => escolherValor(true);
  }

  function confirmarEntrega(item, valor) {
    if (!Reservas.disponivel(estado) || (item && !Reservas.integral(item))) {
      mensagemModal('Reserva indisponível', 'Confira a lista antes de comprar.');
      return;
    }
    opcoes(item ? item.nome : 'Dinheiro no almoço',
      '<p>' + (item ? 'Você vai levar o produto inteiro. Valor de referência' : 'Você vai levar em dinheiro')
      + ' · ' + moeda.format(valor) + '</p><label class="campo-nome">Seu nome<input id="nome-entrega" maxlength="' + TAMANHO_MAXIMO_NOME + '" autocomplete="name" value="' + esc(lerNome()) + '"></label>'
      + '<button class="botao" id="reservar">Confirmar reserva</button>', AJUDA_ENTREGA);
    $('#reservar').onclick = e => avisarPix(item, item ? item.cotas : 1, valor, $('#nome-entrega').value.trim(), e.currentTarget, FORMA_NO_DIA);
  }

  function escolherForma(item) {
    if ($('#modo').value === 'entrega') return confirmarEntrega(item, item.valor);
    if (!Reservas.integral(item)) return presentear(item);
    opcoes(item.nome, '<p>Como você quer presentear?</p><button class="botao" id="por-pix">Contribuir por Pix</button>'
      + '<button class="botao fantasma" id="por-produto">Comprar e levar o produto</button>', 'Oi! Tenho uma dúvida sobre um presente.');
    $('#por-pix').onclick = () => presentear(item, null, $('#base').value === 'inteiro' ? item.cotas : 1);
    $('#por-produto').onclick = () => confirmarEntrega(item, item.valor);
  }

  function listar(entrega) {
    $('#filtros').reset();
    if (entrega) {
      $('#modo').value = 'entrega';
      $('#ordem').value = 'todos';
    }
    renderGrade();
    $('#lista').scrollIntoView();
  }

  /** Pede confirmação e cancela a reserva deste navegador. */
  function pedirCancelamento(id) {
    const r = estado.minhas.find(function (x) { return x.id === id; });
    if (!r) return;
    const aviso = r.forma === FORMA_NO_DIA
      ? (r.itemId ? 'O presente volta a ficar disponível para outras pessoas.' : 'Vamos retirar o aviso de entrega em dinheiro.')
      : 'As partes voltam a ficar livres para outras pessoas. Se você já fez o PIX, não precisa cancelar: a gente confirma assim que ele cair.';
    $('#modal-corpo').innerHTML =
      '<button type="button" class="fechar" data-fechar aria-label="Fechar">×</button>'
      + '<h2 id="modal-titulo">Cancelar a reserva?</h2>'
      + '<p>' + esc(nomeDaReserva(r)) + ': ' + esc(descreverReserva(r)) + '.</p>'
      + '<p class="dica">' + esc(aviso) + '</p>'
      + '<div class="acoes"><button type="button" class="botao fantasma" data-fechar>Manter reserva</button>'
      + '<button type="button" class="botao perigo" data-confirmar-cancelar>Sim, cancelar</button></div>';
    abrirModal();
    $('#modal-corpo [data-confirmar-cancelar]').addEventListener('click', function (e) {
      const b = e.currentTarget;
      b.disabled = true;
      b.textContent = 'Cancelando…';
      Api.cancelar(id).then(function (cancelou) {
        if (cancelou === true) {
          removerMinha(id);
          return atualizarResumo().then(function () {
            mensagemModal('Reserva cancelada', 'Tudo certo! Se quiser, você pode escolher outro presente.');
          });
        }
        return atualizarResumo().then(function () {
          mensagemModal('Essa reserva já foi confirmada', 'A gente já confirmou esse presente por aqui. Se quiser mudar alguma coisa, é só chamar a gente no WhatsApp.');
        });
      }, function () {
        mensagemModal('Não deu para cancelar agora', 'Verifique a internet e tente de novo em instantes, ou chame a gente no WhatsApp.');
      });
    });
  }

  /** Contribuições livres avisadas neste navegador (aparecem no cartão "qualquer valor"). */
  /** Fatia de pizza para o confete. */
  function desenharPizza(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-9, -8);
    ctx.quadraticCurveTo(0, -13, 9, -8);
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e09f3e';
    ctx.beginPath();
    ctx.moveTo(-9, -8);
    ctx.quadraticCurveTo(0, -13, 9, -8);
    ctx.stroke();
    ctx.fillStyle = '#d62828';
    [[-3, -3], [3, -2], [0, 4]].forEach(function (c) {
      ctx.beginPath();
      ctx.arc(c[0], c[1], 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function soltarConfete() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = $('#confete');
    const modal = $('#modal');
    (modal.open ? modal : document.body).appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const largura = window.innerWidth;
    const altura = window.innerHeight;
    canvas.width = largura * dpr;
    canvas.height = altura * dpr;
    ctx.scale(dpr, dpr);

    const pecas = [];
    for (let i = 0; i < QUANTIDADE_CONFETE; i++) {
      pecas.push({
        x: largura / 2 + (Math.random() - 0.5) * largura * 0.3,
        y: altura * 0.55,
        vx: (Math.random() - 0.5) * 14,
        vy: -Math.random() * 16 - 6,
        giro: Math.random() * Math.PI,
        vGiro: (Math.random() - 0.5) * 0.3,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        cor: CORES_CONFETE[i % CORES_CONFETE.length],
        pizza: Math.random() < CHANCE_PIZZA
      });
    }

    const inicio = performance.now();
    function quadro(agora) {
      const decorrido = agora - inicio;
      ctx.clearRect(0, 0, largura, altura);
      pecas.forEach(function (p) {
        p.vy += 0.35;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.giro += p.vGiro;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - decorrido / DURACAO_CONFETE_MS);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.giro);
        if (p.pizza) desenharPizza(ctx); else {
          ctx.fillStyle = p.cor;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.giro)));
        }
        ctx.restore();
      });
      if (decorrido < DURACAO_CONFETE_MS) requestAnimationFrame(quadro);
      else ctx.clearRect(0, 0, largura, altura);
    }
    requestAnimationFrame(quadro);
  }

  /* ---------- Eventos ---------- */

  function ligarEventos() {
    $('#filtros').onchange = e => {
      if (e.target.id === 'modo') $('#base').value = 'parte';
      if (e.target.id !== 'ordem' && $('#ordem').value === 'comodo') $('#ordem').value = 'valor';
      renderGrade();
    };
    $('#limpar').onclick = () => listar(false);
    $('#zoom').onclick = e => {
      const grande = $('#planta').classList.toggle('ampliada');
      e.target.setAttribute('aria-pressed', String(grande));
      e.target.textContent = grande ? 'Reduzir planta' : 'Ampliar planta';
    };
    if (Presenca.respondeu) $('#confirmar').textContent = 'Atualizar presença';
    $('#confirmar').onclick = () => Presenca.abrir(opcoes, mensagemModal, Api);
    $('#escrever').onclick = () => Recados.abrir(opcoes, mensagemModal, Api);
    Recados.listar($('#recados'), Api);
    $('#modal').addEventListener('click', e => {
      if (e.target.closest('[data-recado]')) Recados.abrir(opcoes, mensagemModal, Api);
    });
    $('#recarregar').onclick = () => location.reload();
    $('#grade').addEventListener('click', function (e) {
      const cabeca = e.target.closest('[data-abrir]');
      if (cabeca) { abrirComodo(cabeca.dataset.abrir, true, false); return; }
      const botao = e.target.closest('[data-presentear]');
      if (!botao) return;
      const item = estado.dados.presentes.find(function (p) { return p.id === botao.dataset.presentear; });
      if (item) escolherForma(item);
    });

    $('#modal').addEventListener('click', function (e) {
      if (e.target.closest('[data-fechar]') || e.target === $('#modal')) fecharModal();
    });
    $('#modal').addEventListener('close', function () { estado.modalAtual = null; setTimeout(mostrarLembrete, 0); });

    document.addEventListener('click', function (e) {
      const alvo = e.target.closest('[data-cancelar]');
      if (alvo) pedirCancelamento(alvo.dataset.cancelar);
    });

    document.addEventListener('visibilitychange', aoVoltarParaPagina);
    window.addEventListener('pageshow', aoVoltarParaPagina);

    $('#lembrete-sim').addEventListener('click', function () {
      const p = lerPendente();
      if (!p) { esconderLembrete(); return; }
      esconderLembrete();
      $('#modal-corpo').innerHTML = '<p class="dica" style="padding:24px 0;text-align:center">Registrando…</p>';
      abrirModal();
      if (p.itemId && !itemPorId(p.itemId)) return mensagemModal('Item indisponível', 'Se você pagou, não repita o Pix. Vamos conferir pelo extrato.');
      avisarPix(itemPorId(p.itemId), p.quantidade, p.total, lerNome(), null, FORMA_PIX);
    });
    $('#lembrete-ver').addEventListener('click', function () {
      const p = lerPendente();
      if (!p) { esconderLembrete(); return; }
      const item = itemPorId(p.itemId);
      if (p.itemId && !item) return mensagemModal('Item indisponível', 'Confira sua contribuição com a gente antes de fazer outro Pix.');
      presentear(item, item ? null : p.valorLivre, p.quantidade);
    });
    $('#lembrete-fechar').addEventListener('click', limparPendente);

    $('#caminhos').addEventListener('click', function (e) {
      const b = e.target.closest('[data-caminho]');
      if (!b) return;
      if (b.dataset.caminho === 'lista') return listar(false);
      if (listaEncerrada()) { mensagemModal('A lista foi encerrada', 'Muito obrigado pelo carinho! Se quiser, ainda pode levar um presente no dia.'); return; }
      if (!Reservas.disponivel(estado)) return mensagemModal('Só consulta por enquanto', 'Atualize a página para verificar a disponibilidade.');
      if (b.dataset.caminho === 'valor') escolherValor(); else escolherEntrega();
    });

  }

  /* ---------- Data do almoço, agenda, lista encerrada e mural ---------- */

  function detalhesAgenda() {
    return 'Almoço de casa nova da Maísa e do Márcio. Lista de presentes: ' + URL_SITE;
  }

  function renderEvento() {
    const c = estado.config;
    const temData = !!(c && Evento.partes(c.data_evento));
    $('#data-evento').hidden = !temData;
    $('#agenda').hidden = !temData;
    if (temData) {
      $('#data-evento').textContent = Evento.descrever(c.data_evento, c.horario);
      $('#agenda-salvar').href = Evento.linkGoogle({ data: c.data_evento, horario: c.horario, titulo: TITULO_EVENTO, detalhes: detalhesAgenda() });
    }
    const encerrada = listaEncerrada();
    $('#aviso-encerrada').hidden = !encerrada;
    document.body.classList.toggle('lista-encerrada', encerrada);
  }

  function baixarIcs() {
    const c = estado.config;
    if (!c) return;
    const conteudo = Evento.conteudoIcs({ data: c.data_evento, horario: c.horario, titulo: TITULO_EVENTO, detalhes: detalhesAgenda() });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([conteudo], { type: 'text/calendar;charset=utf-8' }));
    link.download = 'almoco-casa-nova-mmj.ics';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
  }

  /** iPhone, iPad (inclusive o iPad que se apresenta como Mac) ou iPod. */
  function ehAparelhoApple() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  }

  function carregarConfig() {
    return Api.configuracao().then(function (linhas) {
      if (Array.isArray(linhas) && linhas[0]) estado.config = linhas[0];
      Ajuda.ligar(estado.config && estado.config.whatsapp);
      const local = Ajuda.link(estado.config && estado.config.whatsapp, 'Oi! Pode me passar a localização do almoço?');
      if (local) { $('#local').hidden = false; $('#local').href = local; }
      renderEvento();
      if (estado.dados) renderGrade();
    }, function () { estado.config = null; renderGrade(); });
  }

  function carregarMural() {
    return Api.mural().then(function (fotos) {
      const qtd = Mural.render($('#fotos'), fotos, function (id) { const i = itemPorId(id); return i ? i.nome : ''; });
      $('#mural').hidden = qtd === 0;
    }, function () { /* sem fotos */ });
  }

  function iniciar(dados) {
    estado.dados = dados;
    $('#casal').textContent = dados.casal.nomes;
    estado.planta = Planta.criar($('#planta'), {
      aoSelecionar: function (id) { $('#filtros').reset(); abrirComodo(id, true, true); }
    });
    estado.dados.presentes.forEach(function (p) { p.reservadas = 0; });
    estado.filtrados = dados.presentes;
    estado.aberto = comodoInicial();
    estado.planta.destacar(estado.aberto);
    renderGrade();
    setTimeout(function () { estado.planta.falar('Bem-vindos!'); }, 900);
    // Pequeno atraso para a planta "encher" com animação depois de desenhada.
    // O resumo do banco chega em seguida; sem ele, vale o JSON.
    atualizarResumo().then(function () {
      if (!estado.online) requestAnimationFrame(renderProgresso);
      mostrarLembrete();
    });
    carregarMural();
  }

  /** Converte as linhas do banco para o formato que o site usa. */
  function itensDoBanco(linhas) {
    return linhas.map(function (l) {
      return {
        id: l.id,
        codigo: Number(l.codigo),
        comodo: l.comodo,
        nome: l.nome,
        descricao: l.descricao || '',
        valor: Number(l.valor),
        cotas: Number(l.cotas),
        cotasPresenteadas: 0,
        link: l.link || '',
        ordem: Number(l.ordem) || 0
      };
    });
  }

  ligarEventos();
  $('#agenda-salvar').addEventListener('click', function (e) {
    // No iPhone/iPad o arquivo .ics abre direto na agenda; nos outros, vai o link do Google.
    if (!ehAparelhoApple()) return;
    e.preventDefault();
    baixarIcs();
  });
  carregarConfig();
  // O JSON traz cômodos, PIX e "já ganhamos" (e a lista de plano B); o catálogo vem do banco.
  fetch(CAMINHO_DADOS, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (dados) {
      return Api.catalogo().then(function (linhas) {
        if (Array.isArray(linhas)) {
          dados.presentes = itensDoBanco(linhas);
          estado.catalogoOk = true;
        }
        return dados;
      }, function () { return dados; });
    })
    .then(iniciar)
    .catch(function () {
      $('#grade').innerHTML = '<p class="vazio">Não conseguimos carregar a lista agora. Atualize a página em instantes.</p>';
    });
})();
