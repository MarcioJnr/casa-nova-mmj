-- =============================================================
-- Casa nova MMJ: reservas de PIX expiram em 24 h sem pagamento (rodar depois do 10)
-- "Entregar no dia" nunca expira. Se o PIX chegar depois da expiração,
-- a reserva expirada é reaproveitada (o nome de quem avisou não se perde).
-- =============================================================

alter table public.contribuicoes drop constraint contribuicoes_cancelado_por_check;
alter table public.contribuicoes add constraint contribuicoes_cancelado_por_check
  check (cancelado_por in ('convidado', 'painel', 'expirado'));

-- Descarta reservas de PIX aguardando há mais de 24 h. Devolve quantas expiraram.
create function public.expirar_reservas_pix()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd integer;
begin
  update public.contribuicoes
     set status = 'descartado', cancelado_por = 'expirado'
   where status = 'reservado' and forma = 'pix' and criado_em < now() - interval '24 hours';
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

revoke execute on function public.expirar_reservas_pix() from public, anon, authenticated;

-- Agendamento a cada 15 minutos (pg_cron).
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('mmj-expirar-reservas-pix', '*/15 * * * *', 'select public.expirar_reservas_pix();');

-- registrar_pix_recebido: antes de criar uma contribuição sem nome, tenta reaproveitar
-- uma reserva expirada (até 7 dias) do mesmo presente, partes e valor.
create or replace function public.registrar_pix_recebido(p_segredo text, p_id_externo text, p_valor numeric, p_recebido_em timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash      text;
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
begin
  select c.valor into v_hash from public.configuracao_privada c where c.chave = 'hash_segredo_pix';
  if v_hash is null then
    raise exception 'nao_configurado';
  end if;
  if p_segredo is null or encode(extensions.digest(p_segredo, 'sha256'), 'hex') <> v_hash then
    raise exception 'nao_autorizado';
  end if;
  if p_id_externo is null or btrim(p_id_externo) = '' or p_valor is null or p_valor <= 0 or p_valor > 100000 then
    raise exception 'dados_invalidos';
  end if;

  select r.situacao into v_existente from public.pix_recebidos r where r.id_externo = p_id_externo;
  if v_existente is not null then
    return v_existente;
  end if;

  v_centavos := (round(v_valor * 100)::bigint % 100)::integer;

  if v_centavos = 0 then
    select count(*), min(c.id::text)::uuid into v_qtd, v_contrib
    from public.contribuicoes c
    where c.presente_id is null and c.status = 'reservado' and c.forma = 'pix' and c.valor = v_valor;
    if v_qtd = 1 then
      v_situacao := 'conciliado';
    elsif v_qtd = 0 then
      -- Contribuição livre avisada que expirou antes do PIX chegar.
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
            -- Reserva que expirou antes do PIX chegar: reaproveita (mantém o nome).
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
    update public.contribuicoes set status = 'confirmado', cancelado_por = null where id = v_contrib;
  end if;

  insert into public.pix_recebidos (id_externo, valor, recebido_em, situacao, motivo, presente_id, contribuicao_id)
  values (p_id_externo, v_valor, coalesce(p_recebido_em, now()), v_situacao, v_motivo, v_item.id, v_contrib);

  return v_situacao;
end;
$$;
