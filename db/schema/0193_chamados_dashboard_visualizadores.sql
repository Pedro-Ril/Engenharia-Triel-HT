/*
 * Visualizadores do dashboard de chamados.
 *
 * Quem não é atendente pode ver o dashboard (/chamados/dashboard) de setores
 * específicos, só leitura: gráficos, indicadores e o relatório exportado
 * (PDF/Excel) daqueles setores. Não dá acesso à fila nem aos chamados.
 * Atendente continua vendo os setores que atende; quem é as duas coisas vê a
 * união. Administrador vê tudo. Configurado em Administração → Chamados.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_chamados_dashboard_visualizadores', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_chamados_dashboard_visualizadores (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_chamados_dash_visual_id DEFAULT NEWID() CONSTRAINT PK_portal_chamados_dashboard_visualizadores PRIMARY KEY,
    [usuario_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_chamados_dash_visual_usuario REFERENCES dbo.portal_usuarios([id]) ON DELETE CASCADE,
    [setor_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_chamados_dash_visual_setor REFERENCES dbo.portal_setores([id]) ON DELETE CASCADE,
    [criado_em] DATETIME2 NOT NULL CONSTRAINT DF_chamados_dash_visual_criado_em DEFAULT SYSDATETIME(),
    CONSTRAINT UQ_chamados_dash_visual_usuario_setor UNIQUE ([usuario_id], [setor_id])
  );
END;

COMMIT TRANSACTION;
