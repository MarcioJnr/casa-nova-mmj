-- =============================================================
-- Casa nova MMJ: regras dos campos do catálogo (rodar depois do 07)
-- =============================================================

alter table public.presentes
  alter column nome set not null,
  alter column comodo set not null,
  alter column valor set not null,
  alter column codigo set not null,
  add constraint presentes_nome_tamanho check (char_length(nome) between 1 and 60),
  add constraint presentes_descricao_tamanho check (char_length(descricao) <= 160),
  add constraint presentes_comodo_valido check (comodo in ('cozinha', 'sala', 'varanda', 'suite', 'quarto', 'banheiros', 'servico', 'extras')),
  add constraint presentes_valor_valido check (valor >= 1 and valor <= 100000),
  add constraint presentes_codigo_valido check (codigo between 1 and 99),
  add constraint presentes_codigo_unico unique (codigo),
  add constraint presentes_link_valido check (link is null or (link ~ '^https://' and char_length(link) <= 500));
