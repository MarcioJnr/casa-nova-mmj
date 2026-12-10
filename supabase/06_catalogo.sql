-- =============================================================
-- Casa nova MMJ: catálogo completo no banco (rodar depois do 05)
-- Os admins cadastram, editam e arquivam itens pelo painel.
-- =============================================================

alter table public.presentes
  add column nome          text,
  add column comodo        text,
  add column descricao     text not null default '',
  add column valor         numeric(10, 2),
  add column codigo        integer,
  add column link          text,
  add column ordem         integer not null default 0,
  add column ativo         boolean not null default true,
  add column atualizado_em timestamptz not null default now();

-- Os 40 itens existentes recebem os dados pelo 07_itens_iniciais.sql;
-- as restrições entram depois da carga (ver 08_catalogo_restricoes.sql).

-- Gatilho: id e código nunca mudam; código novo = menor número livre de 1 a 99;
-- partes não podem ficar abaixo do que já foi reservado/confirmado.
create function public.validar_presente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usadas integer;
begin
  new.nome := btrim(new.nome);
  new.descricao := btrim(coalesce(new.descricao, ''));
  new.link := nullif(btrim(coalesce(new.link, '')), '');

  if tg_op = 'INSERT' then
    if new.id is null or btrim(new.id) = '' then
      new.id := 'item-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    end if;
    if new.codigo is null then
      select min(g) into new.codigo
      from generate_series(1, 99) g
      where not exists (select 1 from public.presentes p where p.codigo = g);
      if new.codigo is null then
        raise exception 'sem_codigo_livre';
      end if;
    end if;
  else
    new.id := old.id;
    if old.codigo is not null then
      new.codigo := old.codigo;
    end if;
    select coalesce(sum(c.partes), 0) into v_usadas
    from public.contribuicoes c
    where c.presente_id = old.id and c.status in ('reservado', 'confirmado');
    if new.cotas < v_usadas then
      raise exception 'partes_abaixo_do_usado:%', v_usadas;
    end if;
  end if;

  new.atualizado_em := now();
  return new;
end;
$$;

create trigger presentes_validar
before insert or update on public.presentes
for each row execute function public.validar_presente();

revoke execute on function public.validar_presente() from public, anon, authenticated;

-- Catálogo público: só itens ativos e só os campos que o site usa.
create function public.catalogo()
returns table (id text, codigo integer, comodo text, nome text, descricao text,
               valor numeric, cotas integer, link text, ordem integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.codigo, p.comodo, p.nome, p.descricao, p.valor, p.cotas, p.link, p.ordem
  from public.presentes p
  where p.ativo
  order by p.ordem, p.nome;
$$;

revoke execute on function public.catalogo() from public;
grant execute on function public.catalogo() to anon, authenticated;

-- Reserva só para itens ativos.
create or replace function public.reservar(p_presente_id text, p_partes integer, p_valor numeric, p_nome text default null, p_forma text default 'pix')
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

  select p.cotas into v_cotas from public.presentes p where p.id = p_presente_id and p.ativo for update;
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

-- Admins criam e editam (arquivar = ativo false; não há exclusão).
grant insert, update on public.presentes to authenticated;

create policy "admins cadastram presentes" on public.presentes
  for insert to authenticated with check ((select public.is_admin()));

create policy "admins editam presentes" on public.presentes
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
