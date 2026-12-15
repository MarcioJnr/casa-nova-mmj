/** Histórico restrito às reservas salvas neste navegador. */
window.MeusPresentes = {
  render(alvo, estado, nome, moeda, esc) {
    alvo.hidden = !estado.minhas.length;
    alvo.querySelector('div').innerHTML = estado.minhas.map(r => {
      const confirmado = estado.situacao[r.id] === 'confirmado';
      const situacao = confirmado ? 'Confirmado' : r.forma === 'no_dia' ? 'Levar no almoço' : 'Aguardando confirmação';
      const cancelar = confirmado ? '' : '<button class="link-botao" data-cancelar="' + esc(r.id) + '">Cancelar reserva</button>';
      return '<p><strong>' + esc(nome(r)) + '</strong> · ' + moeda.format(r.valor) + '<br>' + situacao + ' ' + cancelar + '</p>';
    }).join('');
  }
};
