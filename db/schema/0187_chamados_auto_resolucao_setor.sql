SET XACT_ABORT ON;
BEGIN TRANSACTION;

/*
 * Prazo próprio de fechamento automático por setor (chamado parado em
 * "aguardando_confirmacao" vira "resolvido" sozinho), em HORAS:
 *   NULL = usa o padrão geral (portal_chamados_config.dias_auto_resolucao);
 *   0    = este setor não fecha sozinho;
 *   > 0  = horas de espera (1 dia = 24).
 * Ver src/lib/chamados/scheduler.ts e Administração -> Chamados.
 */
IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_setores') AND name = 'auto_resolucao_horas'
)
BEGIN
  ALTER TABLE dbo.portal_setores ADD [auto_resolucao_horas] INT NULL;
END;

COMMIT TRANSACTION;
