/*
 * Plugins 3DX: replace-revision 7.3.0 (proteção contra componente duplicado no conjunto).
 *
 * Gatilhos novos em portal_3dx_plugins_execucoes:
 *  - 'reagendado': nova tentativa nos conjuntos que estavam RESERVADOS na hora da troca (a troca da Dassault cria
 *    uma instância nova e o SOLIDWORKS de quem reservou, com a sessão aberta antes, duplicava o componente ao salvar);
 *  - 'vigia': conferência periódica dos conjuntos atualizados pelo plugin, procurando o componente trocado mais de
 *    uma vez na mesma posição.
 * Os parâmetros novos (reservaEsperaMin, reservaPrazoHoras, vigiaAtivo, vigiaIntervaloMin, vigiaDias) têm padrão no
 * próprio plugin: esta migração não mexe na configuração gravada.
 */
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_portal_3dx_plugins_exec_gatilho'
           AND definition NOT LIKE '%reagendado%')
BEGIN
  ALTER TABLE dbo.portal_3dx_plugins_execucoes DROP CONSTRAINT CK_portal_3dx_plugins_exec_gatilho;
  ALTER TABLE dbo.portal_3dx_plugins_execucoes ADD CONSTRAINT CK_portal_3dx_plugins_exec_gatilho
    CHECK ([gatilho] IN ('liberacao', 'duplicacao', 'noturna', 'manual', 'consulta', 'salvamento',
                         'descoberta', 'carga_antiga', 'reagendado', 'vigia'));
END;

/*
 * A vigia lê os itens das execuções (quais conjuntos o plugin atualizou e quais duplicidades já foram avisadas):
 * o usuário dos plugins só tinha INSERT em portal_3dx_plugins_itens.
 */
IF DATABASE_PRINCIPAL_ID('triel_3dx_plugins') IS NOT NULL
  GRANT SELECT ON dbo.portal_3dx_plugins_itens TO [triel_3dx_plugins];

COMMIT TRANSACTION;
GO
