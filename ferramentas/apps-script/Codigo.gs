/**
 * Casa nova MMJ: confirmação automática do PIX.
 *
 * Lê os e-mails do Nubank "Recebemos sua transferência via Pix", pega o valor e a data
 * e envia para o Supabase, que confere pelos centavos de qual presente é o PIX.
 * Nada do e-mail além do valor, da data e do id da mensagem sai do Gmail.
 *
 * Instalação (uma vez): veja o README, seção "PIX automático".
 *   1. Cole este arquivo num projeto novo em script.google.com.
 *   2. Rode configurar() e autorize o acesso ao Gmail.
 *   3. Copie o SQL que aparece no registro de execução e rode no SQL Editor do Supabase.
 *   4. Rode testarAviso() para autorizar o envio dos e-mails de aviso.
 *
 * Avisos por e-mail: vão para o seu próprio e-mail. Para avisar mais alguém, crie em
 * Configurações do projeto > Propriedades do script a propriedade NOTIFICAR com os
 * e-mails separados por vírgula (eles ficam só aqui, fora do repositório).
 */

const SUPABASE_URL = 'https://snwceqjlngorakrpkqjs.supabase.co';
// Chave pública (anon): a mesma do site. Quem protege é o segredo abaixo, que fica só nas propriedades do script.
const SUPABASE_CHAVE_PUBLICA = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNud2NlcWpsbmdvcmFrcnBrcWpzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MzM4OTYsImV4cCI6MjExMjQwOTg5Nn0.p4PUqepRRY_y7fLxe1HoYbuBc-vR3yYbzRj3XqDzs3k';

const REMETENTE = 'todomundo@nubank.com.br';
const DOMINIO_REMETENTE = 'nubank.com.br';
const ASSUNTO = 'Recebemos sua transferência via Pix';
const ROTULO = 'MMJ processado';
const DIAS_BUSCA = 3;
const INTERVALO_MINUTOS = 5;
const MAXIMO_CONVERSAS = 50;
const MAXIMO_IDS_GUARDADOS = 300;
const HTTP_OK_MAXIMO = 299;
const URL_PAINEL = 'https://marciojnr.github.io/casa-nova-mmj/painel.html';
const PROP_NOTIFICAR = 'NOTIFICAR';

const PROP_SEGREDO = 'SEGREDO_PIX';
const PROP_INICIO = 'INICIO';
const PROP_PROCESSADOS = 'PROCESSADOS';

const PADRAO_VALOR = /Valor recebido:?\s*R\$\s*([\d.]+,\d{2})/i;
const PADRAO_DMARC = /dmarc=pass[^;\n]*header\.from=([a-z0-9.-]+)/i;

/** Rode uma vez: cria o segredo, o rótulo e o gatilho de 5 em 5 minutos, e mostra o SQL do Supabase. */
function configurar() {
  const props = PropertiesService.getScriptProperties();
  let segredo = props.getProperty(PROP_SEGREDO);
  if (!segredo) {
    segredo = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty(PROP_SEGREDO, segredo);
  }
  if (!props.getProperty(PROP_INICIO)) props.setProperty(PROP_INICIO, new Date().toISOString());
  obterRotulo();

  ScriptApp.getProjectTriggers()
    .filter(function (g) { return g.getHandlerFunction() === 'verificarPix'; })
    .forEach(function (g) { ScriptApp.deleteTrigger(g); });
  ScriptApp.newTrigger('verificarPix').timeBased().everyMinutes(INTERVALO_MINUTOS).create();

  const hash = paraHex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, segredo, Utilities.Charset.UTF_8));
  Logger.log('Tudo certo! Só falta rodar este SQL uma única vez no SQL Editor do Supabase:\n\n'
    + "INSERT INTO public.configuracao_privada (chave, valor) VALUES ('hash_segredo_pix', '" + hash + "');\n\n"
    + 'A partir de agora, PIX recebidos depois de ' + props.getProperty(PROP_INICIO) + ' serão conferidos a cada ' + INTERVALO_MINUTOS + ' minutos.');
}

/** Executada pelo gatilho: envia ao Supabase os PIX novos e dá o sinal de vida. */
function verificarPix() {
  const props = PropertiesService.getScriptProperties();
  const segredo = props.getProperty(PROP_SEGREDO);
  if (!segredo) throw new Error('Rode configurar() primeiro.');
  let erro = null;
  try {
    processarPix(props, segredo);
  } catch (e) {
    erro = String(e && e.message ? e.message : e);
    Logger.log('Erro na verificação: ' + erro);
  }
  registrarBatimento(segredo, erro);
}

function processarPix(props, segredo) {
  const inicio = new Date(props.getProperty(PROP_INICIO) || 0);
  const processados = JSON.parse(props.getProperty(PROP_PROCESSADOS) || '[]');
  const rotulo = obterRotulo();
  const falhas = [];

  GmailApp.search(consulta(), 0, MAXIMO_CONVERSAS).forEach(function (conversa) {
    let tudoCerto = true;
    conversa.getMessages().forEach(function (msg) {
      const id = msg.getId();
      if (processados.indexOf(id) >= 0 || msg.getDate() < inicio) return;
      const leitura = lerMensagem(msg);
      if (!leitura.ok) {
        Logger.log('Ignorado ' + id + ': ' + leitura.motivo);
        processados.push(id);
        return;
      }
      const resposta = enviar(segredo, id, leitura.valor, msg.getDate());
      if (resposta.ok) {
        const detalhe = typeof resposta.situacao === 'object' && resposta.situacao ? resposta.situacao : { situacao: resposta.situacao };
        Logger.log('PIX ' + id + ' de R$ ' + leitura.valor.toFixed(2) + ': ' + detalhe.situacao);
        processados.push(id);
        if (!detalhe.repetido) avisar(detalhe, leitura.valor);
      } else {
        // Não marca como processado: tenta de novo na próxima rodada.
        tudoCerto = false;
        falhas.push(resposta.erro);
        Logger.log('Falha ao enviar ' + id + ': ' + resposta.erro);
      }
    });
    if (tudoCerto) conversa.addLabel(rotulo);
  });

  props.setProperty(PROP_PROCESSADOS, JSON.stringify(processados.slice(-MAXIMO_IDS_GUARDADOS)));
  if (falhas.length) throw new Error('Falha ao enviar ' + falhas.length + ' PIX: ' + falhas[0]);
}

/** Manda um e-mail de teste (e pede a autorização de envio na primeira vez). */
function testarAviso() {
  avisar({ situacao: 'conciliado', presente: 'Teste do aviso', partes: 1, nome: 'Você' }, 1);
  Logger.log('E-mail de teste enviado para: ' + destinatarios());
}

/** Só lê e mostra os PIX encontrados, sem enviar nada. Bom para conferir antes de ligar. */
function testarLeitura() {
  GmailApp.search(consulta(), 0, MAXIMO_CONVERSAS).forEach(function (conversa) {
    conversa.getMessages().forEach(function (msg) {
      const leitura = lerMensagem(msg);
      Logger.log(msg.getDate() + ' | ' + (leitura.ok ? 'R$ ' + leitura.valor.toFixed(2) : 'NÃO LIDO: ' + leitura.motivo));
    });
  });
}

/** Desliga a verificação automática. */
function desligar() {
  ScriptApp.getProjectTriggers()
    .filter(function (g) { return g.getHandlerFunction() === 'verificarPix'; })
    .forEach(function (g) { ScriptApp.deleteTrigger(g); });
  Logger.log('Verificação automática desligada.');
}

/* ---------- Avisos e sinal de vida ---------- */

function destinatarios() {
  const extras = PropertiesService.getScriptProperties().getProperty(PROP_NOTIFICAR);
  return extras && extras.trim() ? extras.trim() : Session.getEffectiveUser().getEmail();
}

function emReais(valor) {
  return 'R$ ' + Number(valor).toFixed(2).replace('.', ',');
}

/** E-mail curto: presente confirmado ou PIX para revisar. */
function avisar(detalhe, valor) {
  const quantidade = detalhe.partes ? ' (' + detalhe.partes + (detalhe.partes === 1 ? ' parte' : ' partes') + ')' : '';
  let assunto;
  let corpo;
  if (detalhe.situacao === 'conciliado' || detalhe.situacao === 'criado') {
    const quem = detalhe.nome ? detalhe.nome : 'sem nome (a pessoa não avisou pelo site)';
    assunto = 'Presente confirmado: ' + (detalhe.presente || 'contribuição livre') + quantidade;
    corpo = emReais(valor) + ' confirmado automaticamente.\nDe: ' + quem + '\n\nPainel: ' + URL_PAINEL;
  } else if (detalhe.situacao === 'revisar') {
    assunto = 'PIX para revisar: ' + emReais(valor);
    corpo = (detalhe.motivo || 'Precisa de revisão.') + (detalhe.presente ? '\nPresente provável: ' + detalhe.presente : '')
      + '\n\nResolva em "PIX recebidos" no painel: ' + URL_PAINEL;
  } else {
    return;
  }
  try {
    MailApp.sendEmail({ to: destinatarios(), subject: '[MMJ] ' + assunto, body: corpo });
  } catch (e) {
    Logger.log('Não deu para mandar o aviso: ' + e);
  }
}

/** Avisa o banco que o script está vivo (e o último erro, se houve). */
function registrarBatimento(segredo, erro) {
  try {
    UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/registrar_batimento', {
      method: 'post',
      contentType: 'application/json',
      headers: { apikey: SUPABASE_CHAVE_PUBLICA, Authorization: 'Bearer ' + SUPABASE_CHAVE_PUBLICA },
      payload: JSON.stringify({ p_segredo: segredo, p_erro: erro }),
      muteHttpExceptions: true
    });
  } catch (e) {
    Logger.log('Sem sinal de vida: ' + e);
  }
}

/* ---------- Funções de apoio ---------- */

function consulta() {
  return 'from:' + REMETENTE + ' subject:"' + ASSUNTO + '" newer_than:' + DIAS_BUSCA + 'd';
}

function obterRotulo() {
  return GmailApp.getUserLabelByName(ROTULO) || GmailApp.createLabel(ROTULO);
}

/** Confere remetente, autenticação (DMARC) e extrai o valor. */
function lerMensagem(msg) {
  if (msg.getFrom().toLowerCase().indexOf(REMETENTE) < 0) return { ok: false, motivo: 'remetente diferente' };
  if (!emailAutentico(msg.getRawContent())) return { ok: false, motivo: 'e-mail sem autenticação DMARC do Nubank' };
  if (msg.getSubject().indexOf(ASSUNTO) < 0) return { ok: false, motivo: 'assunto diferente' };
  const valor = lerValor(msg.getPlainBody());
  if (valor === null) return { ok: false, motivo: 'valor não encontrado no texto' };
  return { ok: true, valor: valor };
}

/** "Valor recebido: R$ 1.234,56" -> 1234.56 (ou null). */
function lerValor(texto) {
  const achado = PADRAO_VALOR.exec(String(texto || ''));
  if (!achado) return null;
  const valor = Number(achado[1].replace(/\./g, '').replace(',', '.'));
  return valor > 0 ? valor : null;
}

/**
 * O Gmail grava no topo do e-mail se ele passou no DMARC. Só vale o PRIMEIRO cabeçalho
 * Authentication-Results, o do próprio Gmail (mx.google.com): um remetente falso poderia
 * incluir cabeçalhos forjados mais abaixo.
 */
function emailAutentico(bruto) {
  const cabecalho = String(bruto || '').split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const primeira = cabecalho.split(/\r?\n/).find(function (l) { return /^Authentication-Results:/i.test(l); });
  if (!primeira || !/^Authentication-Results:\s*mx\.google\.com/i.test(primeira)) return false;
  const achado = PADRAO_DMARC.exec(primeira);
  if (!achado) return false;
  const dominio = achado[1].toLowerCase();
  return dominio === DOMINIO_REMETENTE || dominio.slice(-(DOMINIO_REMETENTE.length + 1)) === '.' + DOMINIO_REMETENTE;
}

function enviar(segredo, id, valor, data) {
  try {
    const resposta = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/registrar_pix_recebido', {
      method: 'post',
      contentType: 'application/json',
      headers: { apikey: SUPABASE_CHAVE_PUBLICA, Authorization: 'Bearer ' + SUPABASE_CHAVE_PUBLICA },
      payload: JSON.stringify({ p_segredo: segredo, p_id_externo: id, p_valor: valor, p_recebido_em: data.toISOString() }),
      muteHttpExceptions: true
    });
    const codigo = resposta.getResponseCode();
    const corpo = resposta.getContentText();
    if (codigo > HTTP_OK_MAXIMO) return { ok: false, erro: codigo + ' ' + corpo };
    return { ok: true, situacao: JSON.parse(corpo) };
  } catch (e) {
    return { ok: false, erro: String(e) };
  }
}

function paraHex(bytes) {
  return bytes.map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, '0'); }).join('');
}
