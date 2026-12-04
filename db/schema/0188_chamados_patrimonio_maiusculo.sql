-- Nº de patrimônio dos chamados sempre em maiúsculas (a tela e a API já
-- convertem ao gravar; isto acerta o que foi gravado antes da regra).
SET XACT_ABORT ON;
BEGIN TRANSACTION;

UPDATE dbo.portal_chamados
SET [patrimonio] = UPPER([patrimonio])
WHERE [patrimonio] IS NOT NULL
  AND [patrimonio] COLLATE Latin1_General_BIN <> UPPER([patrimonio]) COLLATE Latin1_General_BIN;

COMMIT TRANSACTION;
