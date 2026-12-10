-- =============================================================
-- Casa nova MMJ: opção "Vou entregar no dia" (rodar depois do 01)
-- Acrescenta a forma da contribuição e o parâmetro p_forma em reservar().
-- =============================================================

alter table public.contribuicoes
  add column forma text not null default 'pix' check (forma in ('pix', 'no_dia'));

drop function public.reservar(text, integer, numeric, text);

create function public.reservar(p_presente_id text, p_partes integer, p_valor numeric, p_nome text default null, p_forma text default 'pix')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cotas  integer;
  v_usadas integer;
  v_nome   text := nullif(left(btrim(coalesce(p_nome, '')), 60), '');
  v_forma  text := coalesce(p_forma, 'pix');
  v_id     uuid;
begin
  if v_forma not in ('pix', 'no_dia') then
    raise exception 'forma_invalida';
  end if;

  if p_valor is null or p_valor < 1 or p_valor > 100000 then
    raise exception 'valor_invalido';
  end if;

  if p_presente_id is null then
    insert into public.contribuicoes (presente_id, partes, valor, nome, forma)
    values (null, 1, round(p_valor, 2), v_nome, v_forma)
    returning id into v_id;
    return v_id;
  end if;

  if p_partes is null or p_partes < 1 then
    raise exception 'partes_invalidas';
  end if;

  select p.cotas into v_cotas from public.presentes p where p.id = p_presente_id for update;
  if v_cotas is null then
    raise exception 'presente_inexistente';
  end if;

  select coalesce(sum(c.partes), 0) into v_usadas
  from public.contribuicoes c
  where c.presente_id = p_presente_id and c.status in ('reservado', 'confirmado');

  if v_usadas + p_partes > v_cotas then
    raise exception 'sem_partes';
  end if;

  insert into public.contribuicoes (presente_id, partes, valor, nome, forma)
  values (p_presente_id, p_partes, round(p_valor, 2), v_nome, v_forma)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.reservar(text, integer, numeric, text, text) from public;
grant execute on function public.reservar(text, integer, numeric, text, text) to anon, authenticated;
