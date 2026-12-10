-- =============================================================
-- Casa nova MMJ: confirmação automática do PIX (rodar depois do 08)
-- Um script no Gmail lê os e-mails "Recebemos sua transferência via Pix"
-- do Nubank e chama registrar_pix_recebido() com o valor e a data.
-- Os centavos identificam o presente; o resto vai para revisão no painel.
-- =============================================================

-- Configuração privada (ninguém lê pela API: RLS ligado e sem políticas).
create table public.configuracao_privada (
  chave text primary key,
  valor text not null
);
alter table public.configuracao_privada enable row level security;
revoke all on public.configuracao_privada from anon, authenticated;

-- O hash do segredo é gravado pelo SQL que o próprio script do Gmail gera em configurar():
-- INSERT INTO public.configuracao_privada (chave, valor) VALUES ('hash_segredo_pix', '<sha256 em hex>');

alter table public.contribuicoes drop constraint contribuicoes_origem_check;
alter table public.contribuicoes add constraint contribuicoes_origem_check
  check (origem in ('site', 'painel', 'automatico'));

create table public.pix_recebidos (
  id              uuid primary key default gen_random_uuid(),
  id_externo      text not null unique,
  valor           numeric(10, 2) not null check (valor > 0),
  recebido_em     timestamptz not null,
  situacao        text not null check (situacao in ('conciliado', 'criado', 'revisar', 'ignorado')),
  motivo          text,
  presente_id     text references public.presentes (id),
  contribuicao_id uuid references public.contribuicoes (id),
  criado_em       timestamptz not null default now()
);
alter table public.pix_recebidos enable row level security;
grant select, update on public.pix_recebidos to authenticated;

create policy "admins leem pix recebidos" on public.pix_recebidos
  for select to authenticated using ((select public.is_admin()));
create policy "admins resolvem pix recebidos" on public.pix_recebidos
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Recebe um PIX lido do e-mail e concilia pelos centavos.
-- Devolve a situação: conciliado | criado | revisar | ignorado (repetido devolve a situação já gravada).
create function public.registrar_pix_recebido(p_segredo text, p_id_externo text, p_valor numeric, p_recebido_em timestamptz)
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
    -- Valor redondo: só concilia com uma única contribuição livre aguardando, com o mesmo valor.
    select count(*), min(c.id::text)::uuid into v_qtd, v_contrib
    from public.contribuicoes c
    where c.presente_id is null and c.status = 'reservado' and c.forma = 'pix' and c.valor = v_valor;
    if v_qtd = 1 then
      v_situacao := 'conciliado';
    else
      v_situacao := 'revisar';
      v_contrib := null;
      v_motivo := case when v_qtd > 1 then 'Mais de uma contribuição livre aguardando com esse valor'
                       else 'Valor sem centavos de identificação (pode não ser presente)' end;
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
            insert into public.contribuicoes (presente_id, partes, valor, nome, status, origem, forma)
            values (v_item.id, v_partes, v_valor, null, 'confirmado', 'automatico', 'pix')
            returning id into v_contrib;
            v_situacao := 'criado';
          end if;
        end if;
      end if;
    end if;
  end if;

  if v_situacao = 'conciliado' then
    update public.contribuicoes set status = 'confirmado' where id = v_contrib;
  end if;

  insert into public.pix_recebidos (id_externo, valor, recebido_em, situacao, motivo, presente_id, contribuicao_id)
  values (p_id_externo, v_valor, coalesce(p_recebido_em, now()), v_situacao, v_motivo, v_item.id, v_contrib);

  return v_situacao;
end;
$$;

revoke execute on function public.registrar_pix_recebido(text, text, numeric, timestamptz) from public;
grant execute on function public.registrar_pix_recebido(text, text, numeric, timestamptz) to anon, authenticated;
