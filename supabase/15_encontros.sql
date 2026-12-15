-- =============================================================
-- Casa nova MMJ: encontros por link (sábado, domingo e noite de pizza),
-- presença ligada ao encontro e data das fotos do mural.
-- Aplicar uma vez, depois do 14. Nenhum dado existente é apagado.
-- =============================================================
begin;

-- ---------- Encontros ----------
-- O código vai no link: ...?s, ...?d, ...?p. Datas são editáveis no painel.
create table public.eventos (
  codigo text primary key check (codigo ~ '^[a-z]$'),
  titulo text not null check (length(btrim(titulo)) between 1 and 80),
  data date not null,
  horario text check (horario is null or horario ~ '^[0-2][0-9]:[0-5][0-9]$'),
  data_confirmada boolean not null default false,
  confirmar_presenca boolean not null default false,
  limite_pessoas integer check (limite_pessoas is null or limite_pessoas between 1 and 500),
  ordem integer not null default 0
);

INSERT INTO public.eventos (codigo, titulo, data, horario, data_confirmada, confirmar_presenca, limite_pessoas, ordem)
VALUES ('s', 'Almoço de casa nova', '2027-02-13', '12:00', false, true, 30, 1);
INSERT INTO public.eventos (codigo, titulo, data, horario, data_confirmada, confirmar_presenca, limite_pessoas, ordem)
VALUES ('d', 'Almoço de casa nova', '2027-02-14', '12:00', false, true, 30, 2);
INSERT INTO public.eventos (codigo, titulo, data, horario, data_confirmada, confirmar_presenca, limite_pessoas, ordem)
VALUES ('p', 'Noite de pizza', '2027-02-20', '19:30', false, false, null, 3);

alter table public.eventos enable row level security;
revoke all on public.eventos from public, anon, authenticated;
grant select on public.eventos to authenticated;
grant update (titulo, data, horario, data_confirmada, limite_pessoas) on public.eventos to authenticated;
create policy ler_eventos on public.eventos for select to authenticated using ((select public.is_admin()));
create policy editar_eventos on public.eventos for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Dados de um encontro para o topo do site (só quem tem o link sabe o código).
create function public.evento_publico(p_codigo text)
returns table (codigo text, titulo text, data date, horario text, data_confirmada boolean, confirmar_presenca boolean)
language sql stable security definer set search_path = '' as $$
  select e.codigo, e.titulo, e.data, e.horario, e.data_confirmada, e.confirmar_presenca
    from public.eventos e where e.codigo = p_codigo;
$$;
revoke all on function public.evento_publico(text) from public;
grant execute on function public.evento_publico(text) to anon, authenticated;

-- ---------- Presença por encontro ----------
alter table public.presencas add column evento text references public.eventos(codigo);

drop function public.responder_convite(uuid, text, integer, integer, text);
create function public.responder_convite(p_id uuid, p_evento text, p_nome text, p_adultos integer, p_criancas integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare origem text := public.origem_requisicao();
begin
  if not exists (select 1 from public.eventos where codigo = p_evento and confirmar_presenca)
    then raise exception 'evento_invalido'; end if;
  if (select count(*) from public.presencas where origem_hash = origem
      and atualizado_em > now() - interval '1 hour' and id <> p_id) >= 30
    then raise exception 'limite_de_respostas'; end if;
  insert into public.presencas(id, evento, nome, adultos, criancas, observacao, origem_hash)
    values (p_id, p_evento, btrim(p_nome), p_adultos, p_criancas, '', origem)
    on conflict (id) do update set evento = excluded.evento, nome = excluded.nome, adultos = excluded.adultos,
      criancas = excluded.criancas, atualizado_em = now(), origem_hash = excluded.origem_hash;
  return true;
end;
$$;
revoke all on function public.responder_convite(uuid, text, text, integer, integer) from public;
grant execute on function public.responder_convite(uuid, text, text, integer, integer) to anon, authenticated;

-- ---------- Data das fotos do mural ----------
-- Quando a foto foi tirada (o mural ordena e mostra o mês por ela; sem ela, vale a data do envio).
alter table public.fotos add column tirada_em date;
grant update (legenda, tirada_em) on public.fotos to authenticated;

drop function public.mural();
create function public.mural()
returns table (caminho text, legenda text, presente_id text, criado_em timestamptz, tirada_em date)
language sql stable security definer set search_path = '' as $$
  select f.caminho, f.legenda, f.presente_id, f.criado_em, f.tirada_em from public.fotos f
    order by coalesce(f.tirada_em, f.criado_em::date), f.criado_em limit 60;
$$;
revoke execute on function public.mural() from public;
grant execute on function public.mural() to anon, authenticated;

commit;
