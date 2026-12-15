/**
 * Confirmação de presença: "Vou" ou "Não vou" e quantas pessoas, já no encontro do link.
 * Uma resposta por aparelho, editável pela mesma chave aleatória. Expõe window.Presenca.
 */
window.Presenca = (() => {
  const CHAVE = 'mmj-resposta';
  const MINIMO_ADULTOS = 1;
  const MAXIMO_PESSOAS = 20;
  const TAMANHO_MAXIMO_NOME = 80;
  let id;
  try { id = localStorage.getItem(CHAVE); } catch { /* Navegação privada. */ }

  /** Linha com − / + para adultos ou crianças. */
  function contador(nome, rotulo, valor, minimo) {
    return `<div class="contador" data-contador="${nome}" data-minimo="${minimo}">
      <span>${rotulo}</span>
      <div class="passo-ctrl">
        <button type="button" data-menos aria-label="Menos ${rotulo.toLowerCase()}">−</button>
        <output aria-live="polite">${valor}</output>
        <button type="button" data-mais aria-label="Mais ${rotulo.toLowerCase()}">+</button>
      </div></div>`;
  }

  /**
   * Abre o formulário de presença.
   * @param {object} evento Encontro do link (codigo, titulo).
   * @param {function} modal Abre a janela (título, corpo, mensagem de ajuda).
   * @param {function} concluir Mostra a mensagem final (título, texto).
   * @param {object} api Api.responder.
   */
  function abrir(evento, modal, concluir, api) {
    let vai = true;
    const valores = { adultos: MINIMO_ADULTOS, criancas: 0 };
    modal(id ? 'Atualizar presença' : 'Confirmar presença',
      `<form class="conv-form" novalidate>
        <label>Seu nome ou o da família<input name="nome" required maxlength="${TAMANHO_MAXIMO_NOME}" autocomplete="name" placeholder="Ex.: Família Silva"></label>
        <div class="escolha" role="group" aria-label="Vai ao encontro?">
          <button type="button" class="botao" data-vai="sim" aria-pressed="true">Vou</button>
          <button type="button" class="botao fantasma" data-vai="nao" aria-pressed="false">Não vou</button>
        </div>
        <div class="pessoas">
          ${contador('adultos', 'Adultos', valores.adultos, MINIMO_ADULTOS)}
          ${contador('criancas', 'Crianças', valores.criancas, 0)}
        </div>
        <small>Dá pra mudar depois, neste mesmo celular.</small>
        <button class="botao grande" type="submit">Enviar resposta</button><p class="erro" role="status"></p>
      </form>`, 'Oi! Tenho uma dúvida sobre o encontro de casa nova.');
    const form = document.querySelector('.conv-form');

    form.querySelectorAll('[data-vai]').forEach(b => {
      b.onclick = () => {
        vai = b.dataset.vai === 'sim';
        form.querySelectorAll('[data-vai]').forEach(o => {
          const ativo = o === b;
          o.setAttribute('aria-pressed', String(ativo));
          o.classList.toggle('fantasma', !ativo);
        });
        form.querySelector('.pessoas').hidden = !vai;
      };
    });
    form.querySelectorAll('[data-contador]').forEach(linha => {
      const nome = linha.dataset.contador;
      const minimo = Number(linha.dataset.minimo);
      const saida = linha.querySelector('output');
      const mudar = passo => {
        valores[nome] = Math.min(MAXIMO_PESSOAS, Math.max(minimo, valores[nome] + passo));
        saida.textContent = valores[nome];
      };
      linha.querySelector('[data-menos]').onclick = () => mudar(-1);
      linha.querySelector('[data-mais]').onclick = () => mudar(1);
    });

    form.onsubmit = async e => {
      e.preventDefault();
      const status = form.querySelector('[role=status]');
      const nome = form.elements.nome.value.trim();
      if (!nome) { status.textContent = 'Escreva seu nome ou o da família.'; form.elements.nome.focus(); return; }
      const botao = form.querySelector('[type=submit]');
      botao.disabled = true;
      try {
        id ||= crypto.randomUUID();
        try { localStorage.setItem(CHAVE, id); } catch { /* Mantém a chave na sessão. */ }
        const ok = await api.responder({ p_id: id, p_evento: evento.codigo, p_nome: nome,
          p_adultos: vai ? valores.adultos : 0, p_criancas: vai ? valores.criancas : 0 });
        if (!ok) throw new Error();
        const botaoTopo = document.querySelector('#confirmar');
        if (botaoTopo) botaoTopo.textContent = 'Atualizar presença';
        if (form.isConnected) concluir('Resposta enviada', vai ? 'Obrigado! Até lá!' : 'Obrigado por avisar. Vamos sentir sua falta!');
      } catch {
        botao.disabled = false;
        status.textContent = 'Não conseguimos enviar. Tente de novo em instantes.';
      }
    };
  }
  return { abrir, respondeu: Boolean(id) };
})();
