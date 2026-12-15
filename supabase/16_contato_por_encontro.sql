-- =============================================================
-- Casa nova MMJ: contato de WhatsApp por encontro.
-- No link do sábado (família da Maísa) o "Fale com..." vai para a Maísa;
-- nos outros, para o número geral (configuracao_site.whatsapp).
-- O número fica só no banco (editável no painel), nunca no repositório.
-- Aplicar uma vez, depois do 15.
-- =============================================================
begin;

alter table public.eventos
  add column contato_nome text check (contato_nome is null or length(btrim(contato_nome)) between 1 and 40),
  add column contato_whatsapp text check (contato_whatsapp is null or contato_whatsapp ~ '^[0-9]{12,13}$');
grant update (contato_nome, contato_whatsapp) on public.eventos to authenticated;

-- Nome de quem atende cada encontro (o número de cada um é gravado pelo painel).
UPDATE public.eventos SET contato_nome = 'Maísa' WHERE codigo = 's';
UPDATE public.eventos SET contato_nome = 'Márcio' WHERE codigo = 'd';
UPDATE public.eventos SET contato_nome = 'Márcio' WHERE codigo = 'p';

-- O retorno muda, então a função é recriada.
drop function public.evento_publico(text);
create function public.evento_publico(p_codigo text)
returns table (codigo text, titulo text, data date, horario text, data_confirmada boolean, confirmar_presenca boolean,
               contato_nome text, contato_whatsapp text)
language sql stable security definer set search_path = '' as $$
  select e.codigo, e.titulo, e.data, e.horario, e.data_confirmada, e.confirmar_presenca, e.contato_nome, e.contato_whatsapp
    from public.eventos e where e.codigo = p_codigo;
$$;
revoke all on function public.evento_publico(text) from public;
grant execute on function public.evento_publico(text) to anon, authenticated;

commit;
