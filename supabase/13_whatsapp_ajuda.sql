-- =============================================================
-- Casa nova MMJ: número de WhatsApp do botão "Precisa de ajuda?".
-- O número fica só no banco (editável no painel), nunca no repositório.
-- Formato: só dígitos com DDI e DDD, ex.: 55 + DDD + número.
-- =============================================================

alter table public.configuracao_site
  add column whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{12,13}$');

-- O retorno muda, então a função é recriada.
drop function public.configuracao_publica();

create function public.configuracao_publica()
returns table (data_evento date, horario text, lista_encerrada boolean, whatsapp text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.data_evento, s.horario, s.lista_encerrada, s.whatsapp from public.configuracao_site s where s.id = 1;
$$;
revoke execute on function public.configuracao_publica() from public;
grant execute on function public.configuracao_publica() to anon, authenticated;

-- Depois de aplicar, grave o número pelo painel (Almoço e lista) ou com:
-- SELECT id, whatsapp FROM public.configuracao_site WHERE id = 1;
-- UPDATE public.configuracao_site SET whatsapp = '55DDDNUMERO' WHERE id = 1;
