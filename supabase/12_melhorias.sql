-- =============================================================
-- Casa nova MMJ: melhorias antes de divulgar (rodar depois do 11)
--  * configuração do site (data, horário, lista encerrada) editável no painel
--  * sinal de vida do script do Gmail
--  * registrar_pix_recebido devolve detalhes (para o e-mail de aviso)
--  * limite de reservas aguardando por origem (anti-brincadeira)
--  * mural de fotos (tabela + Storage)
-- =============================================================

-- ---------- Configuração do site ----------
create table public.configuracao_site (
  id              integer primary key default 1 check (id = 1),
  data_evento     date,
  horario         text check (horario is null or horario ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  lista_encerrada boolean not null default false,
  atualizado_em   timestamptz not null default now()
);
insert into public.configuracao_site (id, data_evento) values (1, '2027-02-13');

alter table public.configuracao_site enable row level security;
grant select, update on public.configuracao_site to authenticated;
create policy "admins leem configuracao do site" on public.configuracao_site
  for select to authenticated using ((select public.is_admin()));
create policy "admins editam configuracao do site" on public.configuracao_site
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create function public.configuracao_publica()
returns table (data_evento date, horario text, lista_encerrada boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.data_evento, s.horario, s.lista_encerrada from public.configuracao_site s where s.id = 1;
$$;
revoke execute on function public.configuracao_publica() from public;
grant execute on function public.configuracao_publica() to anon, authenticated;

-- ---------- Segredo do script e sinal de vida ----------
create function public.segredo_valido(p_segredo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_segredo is not null and exists (
    select 1 from public.configuracao_privada c
    where c.chave = 'hash_segredo_pix' and c.valor = encode(extensions.digest(p_segredo, 'sha256'), 'hex')
  );
$$;
revoke execute on function public.segredo_valido(text) from public, anon, authenticated;

create function public.registrar_batimento(p_segredo text, p_erro text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.segredo_valido(p_segredo) then
    raise exception 'nao_autorizado';
  end if;
  insert into public.configuracao_privada (chave, valor) values ('ultimo_batimento', now()::text)
    on conflict (chave) do update set valor = excluded.valor;
  insert into public.configuracao_privada (chave, valor) values ('ultimo_erro', left(coalesce(p_erro, ''), 500))
    on conflict (chave) do update set valor = excluded.valor;
  return true;
end;
$$;
revoke execute on function public.registrar_batimento(text, text) from public;
grant execute on function public.registrar_batimento(text, text) to anon, authenticated;

create function public.status_leitura_pix()
returns table (configurado boolean, ultimo_batimento timestamptz, ultimo_erro text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'nao_autorizado';
  end if;
  return query
  select exists (select 1 from public.configuracao_privada where chave = 'hash_segredo_pix'),
         (select nullif(valor, '')::timestamptz from public.configuracao_privada where chave = 'ultimo_batimento'),
         (select nullif(valor, '') from public.configuracao_privada where chave = 'ultimo_erro');
end;
$$;
revoke execute on function public.status_leitura_pix() from public, anon;
grant execute on function public.status_leitura_pix() to authenticated;

-- ---------- Origem da requisição (hash do IP, para o limite de reservas) ----------
insert into public.configuracao_privada (chave, valor)
values ('sal_origem', encode(extensions.gen_random_bytes(16), 'hex'));

alter table public.contribuicoes add column origem_hash text;

create function public.origem_requisicao()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cab json;
  v_ip  text;
  v_sal text;
begin
  begin
    v_cab := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_cab := null;
  end;
  if v_cab is null then
    return null;
  end if;
  v_ip := nullif(btrim(coalesce(v_cab ->> 'cf-connecting-ip', split_part(coalesce(v_cab ->> 'x-forwarded-for', ''), ',', 1))), '');
  if v_ip is null then
    return null;
  end if;
  select c.valor into v_sal from public.configuracao_privada c where c.chave = 'sal_origem';
  return encode(extensions.digest(v_ip || coalesce(v_sal, ''), 'sha256'), 'hex');
end;
$$;
revoke execute on function public.origem_requisicao() from public, anon, authenticated;

-- ---------- reservar: lista encerrada + limite por origem ----------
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
  v_valor  numeric(10, 2) := round(p_valor, 2);
  v_origem text := public.origem_requisicao();
  v_id     uuid;
  v_pix    uuid;
begin
  if exists (select 1 from public.configuracao_site s where s.lista_encerrada) then
    raise exception 'lista_encerrada';
  end if;

  if v_forma not in ('pix', 'no_dia') then
    raise exception 'forma_invalida';
  end if;

  if p_valor is null or p_valor < 1 or p_valor > 100000 then
    raise exception 'valor_invalido';
  end if;

  if p_presente_id is null then
    if v_forma = 'pix' then
      select r.id into v_pix
      from public.pix_recebidos r
      where r.situacao = 'revisar' and r.presente_id is null and r.contribuicao_id is null
        and r.valor = v_valor and r.recebido_em > now() - interval '24 hours'
      order by r.recebido_em
      limit 1
      for update;
      if v_pix is not null then
        insert into public.contribuicoes (presente_id, partes, valor, nome, status, forma, avisado_em, origem_hash)
        values (null, 1, v_valor, v_nome, 'confirmado', 'pix', now(), v_origem)
        returning id into v_id;
        update public.pix_recebidos set situacao = 'conciliado', contribuicao_id = v_id where id = v_pix;
        return v_id;
      end if;
    end if;

    perform public.verificar_limite_origem(v_origem);
    insert into public.contribuicoes (presente_id, partes, valor, nome, forma, origem_hash)
    values (null, 1, v_valor, v_nome, v_forma, v_origem)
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

  if v_forma = 'pix' then
    select c.id into v_id
    from public.contribuicoes c
    where c.presente_id = p_presente_id and c.origem = 'automatico' and c.status = 'confirmado'
      and c.avisado_em is null and c.valor = v_valor and c.partes = p_partes
      and c.criado_em > now() - interval '24 hours'
    order by c.criado_em
    limit 1
    for update;
    if v_id is not null then
      update public.contribuicoes set nome = coalesce(v_nome, nome), avisado_em = now() where id = v_id;
      return v_id;
    end if;
  end if;

  select coalesce(sum(c.partes), 0) into v_usadas
  from public.contribuicoes c
  where c.presente_id = p_presente_id and c.status in ('reservado', 'confirmado');

  if v_usadas + p_partes > v_cotas then
    raise exception 'sem_partes';
  end if;

  perform public.verificar_limite_origem(v_origem);
  insert into public.contribuicoes (presente_id, partes, valor, nome, forma, origem_hash)
  values (p_presente_id, p_partes, v_valor, v_nome, v_forma, v_origem)
  returning id into v_id;
  return v_id;
end;
$$;

-- Até 10 reservas aguardando por origem nas últimas 24 h (quem já pagou não conta).
create function public.verificar_limite_origem(p_origem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_origem is null then
    return;
  end if;
  if (select count(*) from public.contribuicoes c
      where c.origem_hash = p_origem and c.status = 'reservado' and c.criado_em > now() - interval '24 hours') >= 10 then
    raise exception 'limite_reservas';
  end if;
end;
$$;
revoke execute on function public.verificar_limite_origem(text) from public, anon, authenticated;

-- ---------- registrar_pix_recebido: devolve detalhes para o aviso por e-mail ----------
drop function public.registrar_pix_recebido(text, text, numeric, timestamptz);

create function public.registrar_pix_recebido(p_segredo text, p_id_externo text, p_valor numeric, p_recebido_em timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existente text;
  v_valor     numeric(10, 2) := round(p_valor, 2);
  v_centavos  integer;
  v_item      public.presentes%rowtype;
  v_cota      numeric;
  v_calculo   numeric;
  v_partes    integer;
  v_usadas    integer;
  v_qtd       integer;
  v_contrib   uuid;
  v_expirada  uuid;
  v_situacao  text;
  v_motivo    text;
  v_nome      text;
begin
  if not exists (select 1 from public.configuracao_privada c where c.chave = 'hash_segredo_pix') then
    raise exception 'nao_configurado';
  end if;
  if not public.segredo_valido(p_segredo) then
    raise exception 'nao_autorizado';
  end if;
  if p_id_externo is null or btrim(p_id_externo) = '' or p_valor is null or p_valor <= 0 or p_valor > 100000 then
    raise exception 'dados_invalidos';
  end if;

  select r.situacao into v_existente from public.pix_recebidos r where r.id_externo = p_id_externo;
  if v_existente is not null then
    return jsonb_build_object('situacao', v_existente, 'repetido', true);
  end if;

  v_centavos := (round(v_valor * 100)::bigint % 100)::integer;

  if v_centavos = 0 then
    select count(*), min(c.id::text)::uuid into v_qtd, v_contrib
    from public.contribuicoes c
    where c.presente_id is null and c.status = 'reservado' and c.forma = 'pix' and c.valor = v_valor;
    if v_qtd = 1 then
      v_situacao := 'conciliado';
    elsif v_qtd = 0 then
      select c.id into v_expirada
      from public.contribuicoes c
      where c.presente_id is null and c.status = 'descartado' and c.cancelado_por = 'expirado'
        and c.forma = 'pix' and c.valor = v_valor and c.criado_em > now() - interval '7 days'
      order by c.criado_em
      limit 1;
      if v_expirada is not null then
        v_contrib := v_expirada;
        v_situacao := 'conciliado';
      else
        v_situacao := 'revisar';
        v_contrib := null;
        v_motivo := 'Valor sem centavos de identificação (pode não ser presente)';
      end if;
    else
      v_situacao := 'revisar';
      v_contrib := null;
      v_motivo := 'Mais de uma contribuição livre aguardando com esse valor';
    end if;
  else
    select * into v_item from public.presentes p where p.codigo = v_centavos for update;
    if v_item.id is null then
      v_situacao := 'revisar';
      v_motivo := 'Os centavos não correspondem a nenhum presente';
    else
      v_cota := round(v_item.valor / v_item.cotas, 2);
      v_calculo := (v_valor - v_centavos / 100.0) / v_cota;
      v_partes := round(v_calculo)::integer;
      if v_partes < 1 or abs(v_calculo - v_partes) > 0.005 then
        v_situacao := 'revisar';
        v_motivo := 'O valor não fecha um número exato de partes de ' || v_item.nome;
      else
        select count(*), min(c.id::text)::uuid into v_qtd, v_contrib
        from public.contribuicoes c
        where c.presente_id = v_item.id and c.status = 'reservado' and c.forma = 'pix' and c.valor = v_valor;
        if v_qtd = 1 then
          v_situacao := 'conciliado';
        elsif v_qtd > 1 then
          v_situacao := 'revisar';
          v_contrib := null;
          v_motivo := 'Mais de uma reserva aguardando com esse valor para ' || v_item.nome;
        elsif not v_item.ativo then
          v_situacao := 'revisar';
          v_motivo := v_item.nome || ' está arquivado';
        else
          select coalesce(sum(c.partes), 0) into v_usadas
          from public.contribuicoes c
          where c.presente_id = v_item.id and c.status in ('reservado', 'confirmado');
          if v_usadas + v_partes > v_item.cotas then
            v_situacao := 'revisar';
            v_motivo := v_item.nome || ' não tem partes livres suficientes';
          else
            select c.id into v_expirada
            from public.contribuicoes c
            where c.presente_id = v_item.id and c.status = 'descartado' and c.cancelado_por = 'expirado'
              and c.forma = 'pix' and c.valor = v_valor and c.partes = v_partes
              and c.criado_em > now() - interval '7 days'
            order by c.criado_em
            limit 1;
            if v_expirada is not null then
              v_contrib := v_expirada;
              v_situacao := 'conciliado';
            else
              insert into public.contribuicoes (presente_id, partes, valor, nome, status, origem, forma)
              values (v_item.id, v_partes, v_valor, null, 'confirmado', 'automatico', 'pix')
              returning id into v_contrib;
              v_situacao := 'criado';
            end if;
          end if;
        end if;
      end if;
    end if;
  end if;

  if v_situacao = 'conciliado' then
    update public.contribuicoes set status = 'confirmado', cancelado_por = null where id = v_contrib
    returning nome, partes into v_nome, v_partes;
  end if;

  insert into public.pix_recebidos (id_externo, valor, recebido_em, situacao, motivo, presente_id, contribuicao_id)
  values (p_id_externo, v_valor, coalesce(p_recebido_em, now()), v_situacao, v_motivo, v_item.id, v_contrib);

  return jsonb_build_object(
    'situacao', v_situacao,
    'valor', v_valor,
    'presente', case when v_item.id is null then null else v_item.nome end,
    'partes', case when v_situacao in ('conciliado', 'criado') then v_partes else null end,
    'nome', v_nome,
    'motivo', v_motivo
  );
end;
$$;
revoke execute on function public.registrar_pix_recebido(text, text, numeric, timestamptz) from public;
grant execute on function public.registrar_pix_recebido(text, text, numeric, timestamptz) to anon, authenticated;

-- ---------- Mural de fotos ----------
create table public.fotos (
  id          uuid primary key default gen_random_uuid(),
  caminho     text not null unique check (caminho ~ '^[a-z0-9-]+\.(jpg|webp)$'),
  legenda     text check (legenda is null or char_length(legenda) <= 120),
  presente_id text references public.presentes (id),
  criado_em   timestamptz not null default now()
);
alter table public.fotos enable row level security;
grant select, insert, update, delete on public.fotos to authenticated;
create policy "admins leem fotos" on public.fotos for select to authenticated using ((select public.is_admin()));
create policy "admins cadastram fotos" on public.fotos for insert to authenticated with check ((select public.is_admin()));
create policy "admins editam fotos" on public.fotos for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins apagam fotos" on public.fotos for delete to authenticated using ((select public.is_admin()));

create function public.mural()
returns table (caminho text, legenda text, presente_id text, criado_em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.caminho, f.legenda, f.presente_id, f.criado_em from public.fotos f order by f.criado_em desc limit 60;
$$;
revoke execute on function public.mural() from public;
grant execute on function public.mural() to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 3145728, array['image/jpeg', 'image/webp']);

create policy "admins sobem fotos do mural" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and (select public.is_admin()));
create policy "admins apagam fotos do mural" on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and (select public.is_admin()));
