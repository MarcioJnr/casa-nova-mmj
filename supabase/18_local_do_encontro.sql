-- =============================================================
-- Casa nova MMJ: local de cada encontro (nome e link do Google Maps).
-- O site mostra o nome no topo do convite e um botão "Como chegar".
-- Nome e link ficam só no banco (editáveis no painel), nunca no repositório.
-- Aplicar uma vez, depois do 17.
-- =============================================================
begin;

alter table public.eventos
  add column local_nome text check (local_nome is null or length(btrim(local_nome)) between 1 and 80),
  add column local_link text check (local_link is null or local_link ~ '^https://(maps\.app\.goo\.gl|goo\.gl/maps|(www\.)?google\.com(\.br)?/maps)/[^\s]+$');
grant update (local_nome, local_link) on public.eventos to authenticated;

-- O retorno muda, então a função é recriada.
drop function public.evento_publico(text);
create function public.evento_publico(p_codigo text)
returns table (codigo text, titulo text, data date, horario text, data_confirmada boolean, confirmar_presenca boolean,
               contato_nome text, contato_whatsapp text, local_nome text, local_link text)
language sql stable security definer set search_path = '' as $$
  select e.codigo, e.titulo, e.data, e.horario, e.data_confirmada, e.confirmar_presenca,
         e.contato_nome, e.contato_whatsapp, e.local_nome, e.local_link
    from public.eventos e where e.codigo = p_codigo;
$$;
revoke all on function public.evento_publico(text) from public;
grant execute on function public.evento_publico(text) to anon, authenticated;

commit;

-- Depois de aplicar, grave o local pelo painel (Encontros) ou com:
-- SELECT codigo, local_nome, local_link FROM public.eventos ORDER BY ordem;
-- UPDATE public.eventos SET local_nome = 'Nome do condomínio', local_link = 'https://maps.app.goo.gl/...' WHERE codigo = 's';
