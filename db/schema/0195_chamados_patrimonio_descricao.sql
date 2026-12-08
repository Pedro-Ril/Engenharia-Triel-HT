/*
 * Descrição do bem patrimonial do chamado, buscada no ERP (TBEM via
 * GET /api/bens/{cod_emp}/{patrimonio} da API do Focco) quando o
 * patrimônio é informado na abertura ou alterado pelo atendente.
 *
 * Foto do momento: fica gravada no chamado, então continua aparecendo
 * mesmo que o bem mude ou seja baixado no ERP depois. NULL = sem
 * patrimônio, patrimônio não encontrado no ERP ou ERP fora do ar na hora.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.portal_chamados') AND name = 'patrimonio_descricao')
BEGIN
  ALTER TABLE dbo.portal_chamados
    ADD [patrimonio_descricao] NVARCHAR(200) NULL;
END;

COMMIT TRANSACTION;
