/*
 * A descrição do bem no chamado passa a ser a COMPLETA do ERP (DESC_COMP da
 * TBEM, ex. "MAQUINA DE SOLDA MARCA: LINCOLN ELECTRIC MODELO: POWER WAVE
 * 455"), não mais a resumida -- 200 caracteres não bastam para ela.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_chamados') AND name = 'patrimonio_descricao' AND max_length < 2000
)
BEGIN
  ALTER TABLE dbo.portal_chamados
    ALTER COLUMN [patrimonio_descricao] NVARCHAR(1000) NULL;
END;

COMMIT TRANSACTION;
