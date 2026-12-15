-- Aplicar uma vez após 13. Nenhuma contribuição existente é modificada.
begin;

-- A RPC reservar já bloqueia a linha do presente e verifica o saldo.
-- Dinheiro no almoço é uma contribuição livre, sem produto associado.
create function public.validar_entrega() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.forma = 'no_dia' and new.presente_id is not null then
    perform 1 from public.presentes
      where id = new.presente_id and ativo and cotas = new.partes and valor = new.valor
      for update;
    if not found then raise exception 'entrega_integral_obrigatoria'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.validar_entrega() from public, anon, authenticated;
create trigger entrega_integral before insert on public.contribuicoes
for each row execute function public.validar_entrega();

alter table public.contribuicoes add column agradecido boolean not null default false;

-- O identificador da resposta funciona como segredo de edição no navegador.
create table public.presencas (
  id uuid primary key,
  nome text not null check (length(btrim(nome)) between 1 and 80),
  adultos integer not null check (adultos between 0 and 20),
  criancas integer not null check (criancas between 0 and 20),
  observacao text not null check (length(observacao) <= 200),
  atualizado_em timestamptz not null default now(),
  origem_hash text,
  check (adultos > 0 or criancas = 0)
);
create table public.recados (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  mensagem text not null check (length(btrim(mensagem)) between 1 and 300),
  autorizado boolean not null default false,
  aprovado boolean not null default false,
  criado_em timestamptz not null default now(),
  origem_hash text,
  check (not aprovado or autorizado)
);
alter table public.presencas enable row level security;
alter table public.recados enable row level security;
revoke all on public.presencas, public.recados from public, anon, authenticated;
grant select on public.presencas, public.recados to authenticated;
grant update (aprovado) on public.recados to authenticated;
create policy ler_presencas on public.presencas for select to authenticated using ((select public.is_admin()));
create policy ler_recados on public.recados for select to authenticated using ((select public.is_admin()));
create policy moderar on public.recados for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create function public.responder_convite(p_id uuid, p_nome text, p_adultos integer, p_criancas integer, p_observacao text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare origem text := public.origem_requisicao();
begin
  if (select count(*) from public.presencas where origem_hash = origem
      and atualizado_em > now() - interval '1 hour' and id <> p_id) >= 30
    then raise exception 'limite_de_respostas'; end if;
  insert into public.presencas(id,nome,adultos,criancas,observacao,origem_hash)
    values (p_id,btrim(p_nome),p_adultos,p_criancas,btrim(p_observacao),origem)
    on conflict(id) do update set nome=excluded.nome, adultos=excluded.adultos,
      criancas=excluded.criancas, observacao=excluded.observacao, atualizado_em=now(), origem_hash=excluded.origem_hash;
  return true;
end;
$$;
create function public.enviar_recado(p_nome text, p_mensagem text, p_autorizado boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare origem text := public.origem_requisicao();
begin
  if (select count(*) from public.recados where origem_hash = origem
      and criado_em > now() - interval '1 hour') >= 30
    then raise exception 'limite_de_recados'; end if;
  insert into public.recados(nome,mensagem,autorizado,origem_hash)
    values (btrim(p_nome),btrim(p_mensagem),p_autorizado,origem);
  return true;
end;
$$;
create function public.recados_publicos() returns table(nome text,mensagem text)
language sql stable security definer set search_path = '' as $$
  select r.nome,r.mensagem from public.recados r
    where r.autorizado and r.aprovado order by r.criado_em desc limit 50;
$$;
revoke all on function public.responder_convite(uuid,text,integer,integer,text),
  public.enviar_recado(text,text,boolean), public.recados_publicos() from public;
grant execute on function public.responder_convite(uuid,text,integer,integer,text),
  public.enviar_recado(text,text,boolean), public.recados_publicos() to anon, authenticated;
commit;
