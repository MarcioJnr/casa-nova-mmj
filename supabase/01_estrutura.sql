-- =============================================================
-- Casa nova MMJ: estrutura do banco (tabelas, funções e acesso)
-- Rodar uma única vez, no SQL Editor do Supabase.
-- =============================================================

-- Catálogo mínimo: só o necessário para o banco não deixar reservar
-- mais partes do que o presente tem. Nome, link etc. ficam no presentes.json.
create table public.presentes (
  id    text primary key,
  cotas integer not null check (cotas between 1 and 99)
);

-- Cada PIX avisado pelo convidado ("Fiz o PIX") ou lançado no painel.
-- presente_id nulo = contribuição livre.
create table public.contribuicoes (
  id            uuid primary key default gen_random_uuid(),
  presente_id   text references public.presentes (id) on update cascade,
  partes        integer not null default 1 check (partes between 1 and 99),
  valor         numeric(10, 2) not null check (valor > 0 and valor <= 100000),
  nome          text check (char_length(nome) <= 60),
  status        text not null default 'reservado' check (status in ('reservado', 'confirmado', 'descartado')),
  origem        text not null default 'site' check (origem in ('site', 'painel')),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index contribuicoes_presente_status_idx on public.contribuicoes (presente_id, status);

-- E-mails que podem entrar no painel.
create table public.admins (
  email text primary key check (email = lower(email))
);

alter table public.presentes     enable row level security;
alter table public.contribuicoes enable row level security;
alter table public.admins        enable row level security;

-- Atualiza atualizado_em em toda alteração.
create function public.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger contribuicoes_atualizado_em
before update on public.contribuicoes
for each row execute function public.tocar_atualizado_em();

-- Quem está logado é admin?
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- Resumo público: só contagens, nunca nomes.
create function public.resumo_partes()
returns table (presente_id text, confirmadas integer, reservadas integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.presente_id,
         coalesce(sum(c.partes) filter (where c.status = 'confirmado'), 0)::integer,
         coalesce(sum(c.partes) filter (where c.status = 'reservado'), 0)::integer
  from public.contribuicoes c
  where c.presente_id is not null
    and c.status in ('reservado', 'confirmado')
  group by c.presente_id;
$$;

-- Convidado avisa o PIX: cria uma reserva, validada aqui dentro.
create function public.reservar(p_presente_id text, p_partes integer, p_valor numeric, p_nome text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cotas    integer;
  v_usadas   integer;
  v_nome     text := nullif(left(btrim(coalesce(p_nome, '')), 60), '');
  v_id       uuid;
begin
  if p_valor is null or p_valor < 1 or p_valor > 100000 then
    raise exception 'valor_invalido';
  end if;

  if p_presente_id is null then
    insert into public.contribuicoes (presente_id, partes, valor, nome)
    values (null, 1, round(p_valor, 2), v_nome)
    returning id into v_id;
    return v_id;
  end if;

  if p_partes is null or p_partes < 1 then
    raise exception 'partes_invalidas';
  end if;

  -- Trava o presente para duas reservas simultâneas não passarem do limite.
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

  insert into public.contribuicoes (presente_id, partes, valor, nome)
  values (p_presente_id, p_partes, round(p_valor, 2), v_nome)
  returning id into v_id;
  return v_id;
end;
$$;

-- Funções: ninguém executa por padrão; liberamos só o necessário.
revoke execute on function public.tocar_atualizado_em() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.resumo_partes() from public;
revoke execute on function public.reservar(text, integer, numeric, text) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.resumo_partes() to anon, authenticated;
grant execute on function public.reservar(text, integer, numeric, text) to anon, authenticated;

-- Tabelas: o público não lê nem escreve direto (só pelas funções acima).
revoke all on public.presentes, public.contribuicoes, public.admins from anon;

-- Usuário logado tem permissão de tabela; as políticas abaixo filtram quem é admin.
grant select on public.presentes to authenticated;
grant select, insert, update on public.contribuicoes to authenticated;
grant select on public.admins to authenticated;

-- Painel: só admins logados.
create policy "admins leem presentes" on public.presentes
  for select to authenticated using ((select public.is_admin()));

create policy "admins leem contribuicoes" on public.contribuicoes
  for select to authenticated using ((select public.is_admin()));

create policy "admins lancam contribuicoes" on public.contribuicoes
  for insert to authenticated with check ((select public.is_admin()));

create policy "admins alteram contribuicoes" on public.contribuicoes
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "admin ve o proprio cadastro" on public.admins
  for select to authenticated using (email = lower(coalesce((select auth.jwt()) ->> 'email', '')));
