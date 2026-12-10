-- =============================================================
-- Casa nova MMJ: "Fiz o PIX" depois que o PIX já foi lido (rodar depois do 09)
-- Se o script do Gmail já registrou o PIX (sem nome) e a pessoa avisa depois,
-- o aviso é ligado ao PIX existente em vez de criar uma reserva nova.
-- =============================================================

alter table public.contribuicoes add column avisado_em timestamptz;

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
  v_id     uuid;
  v_pix    uuid;
begin
  if v_forma not in ('pix', 'no_dia') then
    raise exception 'forma_invalida';
  end if;

  if p_valor is null or p_valor < 1 or p_valor > 100000 then
    raise exception 'valor_invalido';
  end if;

  if p_presente_id is null then
    -- Contribuição livre: se um PIX de mesmo valor já chegou e está em revisão, liga os dois.
    if v_forma = 'pix' then
      select r.id into v_pix
      from public.pix_recebidos r
      where r.situacao = 'revisar' and r.presente_id is null and r.contribuicao_id is null
        and r.valor = v_valor and r.recebido_em > now() - interval '24 hours'
      order by r.recebido_em
      limit 1
      for update;
      if v_pix is not null then
        insert into public.contribuicoes (presente_id, partes, valor, nome, status, forma, avisado_em)
        values (null, 1, v_valor, v_nome, 'confirmado', 'pix', now())
        returning id into v_id;
        update public.pix_recebidos set situacao = 'conciliado', contribuicao_id = v_id where id = v_pix;
        return v_id;
      end if;
    end if;

    insert into public.contribuicoes (presente_id, partes, valor, nome, forma)
    values (null, 1, v_valor, v_nome, v_forma)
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

  -- O PIX já foi lido do e-mail (contribuição automática, sem aviso): só coloca o nome nela.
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

  insert into public.contribuicoes (presente_id, partes, valor, nome, forma)
  values (p_presente_id, p_partes, v_valor, v_nome, v_forma)
  returning id into v_id;
  return v_id;
end;
$$;
