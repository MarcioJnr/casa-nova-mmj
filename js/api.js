/**
 * Chamadas públicas ao Supabase (sem biblioteca): resumo das partes e reserva feita pelo convidado.
 * Expõe window.Api.
 */
(function (global) {
  'use strict';

  const TEMPO_LIMITE_MS = 6000;

  /** Chama uma função RPC do banco e devolve o JSON da resposta. */
  function chamar(funcao, corpo) {
    const cfg = global.CONFIG_SUPABASE;
    if (!cfg || !cfg.url || !cfg.chave) return Promise.reject(new Error('sem_configuracao'));

    const controle = new AbortController();
    const timer = setTimeout(function () { controle.abort(); }, TEMPO_LIMITE_MS);

    return fetch(cfg.url + '/rest/v1/rpc/' + funcao, {
      method: 'POST',
      headers: {
        apikey: cfg.chave,
        Authorization: 'Bearer ' + cfg.chave,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(corpo || {}),
      signal: controle.signal
    }).then(function (resposta) {
      clearTimeout(timer);
      return resposta.json().catch(function () { return null; }).then(function (dados) {
        if (!resposta.ok) throw new Error((dados && dados.message) || ('http_' + resposta.status));
        return dados;
      });
    }, function (erro) {
      clearTimeout(timer);
      throw erro;
    });
  }

  global.Api = {
    /** Registra ou substitui a resposta do grupo neste aparelho. */
    responder: dados => chamar('responder_convite', dados),
    /** Retorna apenas recados autorizados e publicados. */
    recados: () => chamar('recados_publicos'),
    /** Envia uma mensagem ainda sem aprovação. */
    enviarRecado: dados => chamar('enviar_recado', dados),
    /** Consulta os itens ativos da lista. */
    catalogo: function () { return chamar('catalogo'); },
    /** Encontro do link: [{ codigo, titulo, data, horario, data_confirmada, confirmar_presenca }] */
    evento: function (codigo) { return chamar('evento_publico', { p_codigo: codigo }); },
    /** [{ data_evento, horario, lista_encerrada }] */
    configuracao: function () { return chamar('configuracao_publica'); },
    /** Fotos do mural: [{ caminho, legenda, presente_id, criado_em, tirada_em }] */
    mural: function () { return chamar('mural'); },
    /** Lista [{ presente_id, confirmadas, reservadas }]. */
    resumo: function () { return chamar('resumo_partes'); },
    /** Registra o aviso do convidado. presenteId nulo = contribuição livre; forma = 'pix' ou 'no_dia'. */
    reservar: function (presenteId, partes, valor, nome, forma) {
      return chamar('reservar', { p_presente_id: presenteId, p_partes: partes, p_valor: valor, p_nome: nome || null, p_forma: forma || 'pix' })
        .then(id => {
          if (typeof id !== 'string' || !id) throw new Error('reserva_nao_confirmada');
          return id;
        });
    },
    /** Cancela uma reserva do próprio convidado (só se ainda estiver aguardando). Devolve true/false. */
    cancelar: function (id) { return chamar('cancelar_reserva', { p_id: id }); },
    /** Situação das reservas guardadas neste navegador. */
    situacao: function (ids) { return chamar('situacao_reservas', { p_ids: ids }); }
  };
})(window);
