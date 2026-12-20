-- Casa nova MMJ: os almoços viram café da tarde às 16h (sábado e domingo),
-- e a noite de pizza deixa de existir. Já aplicado no banco em 20/12/2026.

-- Conferência antes de alterar:
SELECT codigo, titulo, data, horario FROM public.eventos ORDER BY ordem;

UPDATE public.eventos SET titulo = 'Café da tarde de casa nova', horario = '16:00' WHERE codigo IN ('s', 'd');

DELETE FROM public.eventos WHERE codigo = 'p';
