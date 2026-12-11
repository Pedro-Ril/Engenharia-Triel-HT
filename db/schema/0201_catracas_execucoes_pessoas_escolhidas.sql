/*
 * Catracas: execução só de pessoas escolhidas (sincronização parcial
 * pela tela). NULL = execução completa (todas as pessoas das empresas).
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_catracas_execucoes') AND name = 'pessoas_escolhidas'
)
BEGIN
  ALTER TABLE dbo.portal_catracas_execucoes ADD [pessoas_escolhidas] INT NULL;
END;

COMMIT TRANSACTION;
