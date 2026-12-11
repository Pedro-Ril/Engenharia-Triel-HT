/*
 * Catracas: coleta só de passagens, separada do cadastro de pessoas.
 *  - portal_catracas.intervalo_passagens_minutos: coleta automática
 *    própria (NULL = só junto com a sincronização / pelo botão)
 *  - portal_catracas_execucoes.tipo: completa | pessoas | passagens
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_catracas') AND name = 'intervalo_passagens_minutos'
)
BEGIN
  ALTER TABLE dbo.portal_catracas ADD [intervalo_passagens_minutos] INT NULL;
END;

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_catracas_execucoes') AND name = 'tipo'
)
BEGIN
  ALTER TABLE dbo.portal_catracas_execucoes ADD [tipo] NVARCHAR(20) NOT NULL
    CONSTRAINT DF_portal_catracas_execucoes_tipo DEFAULT N'completa'
    CONSTRAINT CK_portal_catracas_execucoes_tipo CHECK ([tipo] IN (N'completa', N'pessoas', N'passagens'));

  /* Execuções antigas de pessoas escolhidas (coluna da 0201). Em EXEC: a coluna nova não existe na compilação do lote. */
  EXEC(N'UPDATE dbo.portal_catracas_execucoes SET [tipo] = N''pessoas'' WHERE [pessoas_escolhidas] IS NOT NULL;');
END;

COMMIT TRANSACTION;
