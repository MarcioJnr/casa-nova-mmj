-- =============================================================
-- Casa nova MMJ: limpeza dos testes ANTES de divulgar a lista.
-- Apaga todas as reservas/contribuições e os PIX lidos do e-mail.
-- NÃO mexe nos itens, nas fotos, nos admins nem na configuração.
-- =============================================================

-- 1) Conferência: rode estes SELECTs e confira se é tudo teste.
SELECT status, forma, origem, count(*) AS quantidade, sum(valor) AS total FROM public.contribuicoes GROUP BY status, forma, origem ORDER BY status;
SELECT situacao, count(*) AS quantidade, sum(valor) AS total FROM public.pix_recebidos GROUP BY situacao ORDER BY situacao;

-- 2) Limpeza (nesta ordem):
DELETE FROM public.pix_recebidos;
DELETE FROM public.contribuicoes;
