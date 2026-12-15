/** Somente recados autorizados e moderados chegam à consulta pública. */
window.Recados = {
  abrir(modal, concluir, api) {
    modal('Deixe um recado',
      `<form class="conv-form">
        <label>Como quer assinar?<input name="nome" required maxlength="80"></label>
        <label>Mensagem<textarea name="mensagem" rows="4" required maxlength="300"></textarea></label>
        <label><input type="checkbox" name="publico"> Autorizo exibir minha assinatura e mensagem no site público.</label>
        <small>Se deixar desmarcado, só o casal poderá ler.</small>
        <button class="botao">Enviar recado</button><span role="status"></span>
      </form>`, 'Oi! Tenho uma dúvida sobre o mural.');
    const form = document.querySelector('.conv-form');
    form.onsubmit = async e => {
      e.preventDefault();
      const botao = form.querySelector('button');
      botao.disabled = true;
      const campos = form.elements;
      try {
        const ok = await api.enviarRecado({ p_nome: campos.nome.value.trim(),
          p_mensagem: campos.mensagem.value.trim(), p_autorizado: campos.publico.checked });
        if (!ok) throw new Error();
        if (form.isConnected) concluir('Recado recebido', 'Obrigado por fazer parte da nossa história!');
      } catch {
        botao.disabled = false;
        form.querySelector('[role=status]').textContent = 'Não conseguimos enviar. Confira os campos e tente novamente.';
      }
    };
  },

  async listar(alvo, api) {
    try {
      const mensagens = await api.recados();
      alvo.replaceChildren(...mensagens.map(r => {
        const texto = document.createElement('blockquote');
        texto.textContent = '“' + r.mensagem + '”';
        const nome = document.createElement('footer');
        nome.textContent = r.nome;
        texto.append(nome);
        return texto;
      }));
    } catch { /* O convite continua acessível sem mural. */ }
  }
};
