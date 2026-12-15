/** Regras de disponibilidade comuns à lista e à confirmação. */
window.Reservas = {
  integral(item) {
    return item.cotas > 0 && !item.cotasPresenteadas && !item.reservadas;
  },
  disponivel(estado) {
    return Boolean(estado.online && estado.catalogoOk && estado.config && !estado.config.lista_encerrada);
  },
  erro(entrega, esgotou) {
    if (entrega) return esgotou
      ? 'Outra pessoa já escolheu este presente. Escolha outro item antes de comprar.'
      : 'Não conseguimos confirmar sua reserva. Confira com a gente antes de comprar.';
    return 'Se você já pagou, não repita o Pix. Vamos conferir pelo extrato. Se tiver dúvidas, fale conosco.';
  }
};
