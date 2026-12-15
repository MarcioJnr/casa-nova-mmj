-- =============================================================
-- Casa nova MMJ: limpeza dos testes ANTES de divulgar a lista.
-- Apaga todas as reservas/contribuições, os PIX lidos do e-mail,
-- as respostas de presença e os recados.
-- NÃO mexe nos itens, nos encontros, nas fotos, nos admins nem na configuração.
-- =============================================================

-- 1) Conferência: rode estes SELECTs e confira se é tudo teste.
SELECT status, forma, origem, count(*) AS quantidade, sum(valor) AS total FROM public.contribuicoes GROUP BY status, forma, origem ORDER BY status;
SELECT situacao, count(*) AS quantidade, sum(valor) AS total FROM public.pix_recebidos GROUP BY situacao ORDER BY situacao;
SELECT nome, evento, adultos, criancas FROM public.presencas ORDER BY nome;
SELECT nome, mensagem, aprovado FROM public.recados ORDER BY criado_em;

-- 2) Limpeza (nesta ordem):
DELETE FROM public.pix_recebidos;
DELETE FROM public.contribuicoes;
DELETE FROM public.presencas;
DELETE FROM public.recados;
