/** Orçamento por contribuição ou por produto inteiro, conforme a modalidade. */
window.Catalogo = (() => {
  function filtrar(itens, filtro, restantes) {
    const preco = p => filtro.entrega || filtro.base === 'inteiro' ? p.valor : p.valor / p.cotas;
    const resultado = itens.filter(p => {
      if ((filtro.entrega || filtro.base === 'inteiro') && !Reservas.integral(p)) return false;
      if (filtro.disponiveis && !restantes(p)) return false;
      if (!filtro.limite) return true;
      const valor = preco(p);
      return filtro.limite < 0 ? valor > -filtro.limite : valor <= filtro.limite;
    });
    if (filtro.ordem === 'valor') resultado.sort((a,b) => preco(a) - preco(b));
    return resultado;
  }

  /** Enquadra o desenho original do móvel, sem clonar identificadores da planta. */
  function ilustrar(grade) {
    for (const svg of grade.querySelectorAll('[data-desenho]')) {
      const id = svg.dataset.desenho;
      if (!Object.hasOwn(Moveis.ITENS, id)) continue;
      svg.innerHTML = Moveis.ITENS[id];
      const { x, y, width, height } = svg.getBBox();
      const margem = 4;
      svg.setAttribute('viewBox', [x-margem,y-margem,width+margem*2,height+margem*2].join(' '));
    }
  }
  return { filtrar, ilustrar };
})();
