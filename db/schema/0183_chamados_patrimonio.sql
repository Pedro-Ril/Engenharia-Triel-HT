/*
 * Chamados: nº de patrimônio do equipamento, informado (opcionalmente)
 * por quem abre o chamado. Texto livre -- a etiqueta pode ter letras,
 * zeros à esquerda e traços. Chamados antigos ficam com NULL.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_chamados') AND name = 'patrimonio'
)
BEGIN
  ALTER TABLE dbo.portal_chamados ADD [patrimonio] NVARCHAR(50) NULL;
END;

COMMIT TRANSACTION;
