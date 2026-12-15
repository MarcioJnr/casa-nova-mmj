/** Uma resposta por navegador, editável pela mesma chave aleatória. */
window.Presenca = (() => {
  const CHAVE = 'mmj-resposta';
  let id;
  try { id = localStorage.getItem(CHAVE); } catch { /* Navegação privada. */ }

  function abrir(modal, concluir, api) {
    modal(id ? 'Atualizar presença' : 'Confirmar presença',
      `<form class="conv-form">
        <label>Nome da família ou do grupo<input name="nome" required maxlength="80" autocomplete="name"></label>
        <label>Vai ao almoço?<select name="vai"><option value="sim">Sim</option><option value="nao">Não vou conseguir</option></select></label>
        <fieldset><legend>Inclua você na contagem</legend>
          <label>Adultos<input name="adultos" type="number" min="1" max="20" value="1" required></label>
          <label>Crianças<input name="criancas" type="number" min="0" max="20" value="0" required></label>
          <label>Restrições alimentares (opcional)<textarea maxlength="200" name="obs"></textarea></label>
        </fieldset>
        <small>Só o casal vê a resposta. Ao enviar de novo neste navegador, você substitui a resposta anterior do grupo.</small>
        <button class="botao">Salvar resposta</button><span role="status"></span>
      </form>`, 'Oi! Tenho uma dúvida sobre o almoço.');
    const form = document.querySelector('.conv-form');
    const campos = form.elements;
    campos.vai.onchange = () => {
      const grupo = form.querySelector('fieldset');
      grupo.disabled = grupo.hidden = campos.vai.value !== 'sim';
    };
    form.onsubmit = async e => {
      e.preventDefault();
      const botao = form.querySelector('button');
      botao.disabled = true;
      const vai = campos.vai.value === 'sim';
      try {
        id ||= crypto.randomUUID();
        try { localStorage.setItem(CHAVE, id); } catch { /* Mantém a chave na sessão. */ }
        const ok = await api.responder({ p_id: id, p_nome: campos.nome.value.trim(),
          p_adultos: vai ? campos.adultos.valueAsNumber : 0, p_criancas: vai ? campos.criancas.valueAsNumber : 0,
          p_observacao: vai ? campos.obs.value.trim() : '' });
        if (!ok) throw new Error();
        document.querySelector('#confirmar').textContent = 'Atualizar presença';
        if (form.isConnected) concluir('Resposta registrada', vai ? 'Até o almoço!' : 'Obrigado por avisar. Vamos sentir sua falta!');
      } catch {
        botao.disabled = false;
        form.querySelector('[role=status]').textContent = 'Não conseguimos salvar. Confira os dados e tente novamente.';
      }
    };
  }
  return { abrir, respondeu: Boolean(id) };
})();
