-- =============================================================
-- Casa nova MMJ: eletros simples na cozinha e itens do escritório.
-- Códigos novos (41 a 46) para não mexer nos centavos dos PIX antigos.
-- O varal de chão, os jogos de cama solteiro e a cadeira de escritório (o casal
-- já tem) foram arquivados (ativo = false), não apagados.
-- =============================================================

-- Conferência antes: os códigos 41 a 46 precisam estar livres.
SELECT id, codigo FROM public.presentes WHERE codigo BETWEEN 41 AND 46;

INSERT INTO public.presentes (id, codigo, comodo, nome, descricao, valor, cotas, link, ordem, ativo)
VALUES ('cz-microondas', 41, 'cozinha', 'Micro-ondas', 'Pra esquentar a marmita e a pipoca do filme.', 600, 12, 'https://lista.mercadolivre.com.br/micro-ondas', 1, true);
INSERT INTO public.presentes (id, codigo, comodo, nome, descricao, valor, cotas, link, ordem, ativo)
VALUES ('cz-liquidificador', 42, 'cozinha', 'Liquidificador', 'Suco, vitamina e aquele molho caseiro.', 200, 4, 'https://lista.mercadolivre.com.br/liquidificador', 2, true);
INSERT INTO public.presentes (id, codigo, comodo, nome, descricao, valor, cotas, link, ordem, ativo)
VALUES ('cz-cafeteira', 43, 'cozinha', 'Cafeteira elétrica', 'O cafezinho de toda manhã garantido.', 150, 3, 'https://lista.mercadolivre.com.br/cafeteira-eletrica', 3, true);
INSERT INTO public.presentes (id, codigo, comodo, nome, descricao, valor, cotas, link, ordem, ativo)
VALUES ('cz-sanduicheira', 44, 'cozinha', 'Sanduicheira', 'Misto quente de domingo à noite.', 100, 2, 'https://lista.mercadolivre.com.br/sanduicheira', 4, true);
INSERT INTO public.presentes (id, codigo, comodo, nome, descricao, valor, cotas, link, ordem, ativo)
VALUES ('qt-luminaria', 45, 'quarto', 'Luminária de mesa', 'Luz boa pro home office.', 100, 2, 'https://lista.mercadolivre.com.br/luminaria-de-mesa', 245, true);
INSERT INTO public.presentes (id, codigo, comodo, nome, descricao, valor, cotas, link, ordem, ativo)
VALUES ('qt-decoracao', 46, 'quarto', 'Quadros e nichos de decoração', 'Pra deixar o escritório com a nossa cara.', 150, 3, 'https://lista.mercadolivre.com.br/nichos-decorativos-parede', 255, true);

-- Conferência depois.
SELECT id, codigo, comodo, nome, valor, cotas, ativo FROM public.presentes WHERE codigo BETWEEN 41 AND 46 ORDER BY codigo;
