-- =============================================================
-- Casa nova MMJ: convidado cancela a própria reserva (rodar depois do 04)
-- O id da reserva (uuid aleatório) fica só no navegador de quem reservou
-- e funciona como chave: sem ele não dá para cancelar nem consultar.
-- =============================================================

alter table public.contribuicoes
  add column cancelado_por text check (cancelado_por in ('convidado', 'painel'));

-- Cancela apenas reservas ainda aguardando (as confirmadas só no painel).
create function public.cancelar_reserva(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.contribuicoes
     set status = 'descartado', cancelado_por = 'convidado'
   where id = p_id and status = 'reservado';
  return found;
end;
$$;

-- Situação das reservas que o próprio convidado guardou (no máximo 50 ids).
create function public.situacao_reservas(p_ids uuid[])
returns table (id uuid, presente_id text, partes integer, forma text, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.presente_id, c.partes, c.forma, c.status
  from public.contribuicoes c
  where c.id = any (p_ids[1:50]);
$$;

revoke execute on function public.cancelar_reserva(uuid) from public;
revoke execute on function public.situacao_reservas(uuid[]) from public;
grant execute on function public.cancelar_reserva(uuid) to anon, authenticated;
grant execute on function public.situacao_reservas(uuid[]) to anon, authenticated;
