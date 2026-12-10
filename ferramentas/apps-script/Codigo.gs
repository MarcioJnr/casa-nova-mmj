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

/** Executada pelo gatilho: envia ao Supabase os PIX novos. */
function verificarPix() {
  const props = PropertiesService.getScriptProperties();
  const segredo = props.getProperty(PROP_SEGREDO);
  if (!segredo) throw new Error('Rode configurar() primeiro.');
  const inicio = new Date(props.getProperty(PROP_INICIO) || 0);
  const processados = JSON.parse(props.getProperty(PROP_PROCESSADOS) || '[]');
  const rotulo = obterRotulo();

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
        Logger.log('PIX ' + id + ' de R$ ' + leitura.valor.toFixed(2) + ': ' + resposta.situacao);
        processados.push(id);
      } else {
        // Não marca como processado: tenta de novo na próxima rodada.
        tudoCerto = false;
        Logger.log('Falha ao enviar ' + id + ': ' + resposta.erro);
      }
    });
    if (tudoCerto) conversa.addLabel(rotulo);
  });

  props.setProperty(PROP_PROCESSADOS, JSON.stringify(processados.slice(-MAXIMO_IDS_GUARDADOS)));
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
