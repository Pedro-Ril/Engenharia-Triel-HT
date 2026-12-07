/*
 * Pausa de chamado.
 *
 * Novo status 'pausado': o atendente interrompe o chamado (aguardando peça,
 * terceiro, liberação...) com uma observação obrigatória. O tempo parado
 * não conta no tempo do chamado (tempo de resolução no dashboard/TV).
 *
 * Cada pausa é uma linha em portal_chamados_pausas -- quem pausou, quando
 * e por quê; quem retomou, quando e (opcional) uma observação. A soma das
 * pausas é o que se desconta do tempo (ver SQL_TEMPO_PAUSADO em
 * src/lib/chamados/chamados.ts). Nome de quem pausou/retomou é gravado na
 * hora (snapshot), como o autor_nome das mensagens.
 */
/* Índice filtrado exige estas duas ligadas (o sqlcmd vem com QUOTED_IDENTIFIER desligado). */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (
  SELECT 1 FROM sys.check_constraints
  WHERE parent_object_id = OBJECT_ID(N'dbo.portal_chamados')
    AND name = 'CK_portal_chamados_status'
    AND definition NOT LIKE '%pausado%'
)
BEGIN
  ALTER TABLE dbo.portal_chamados DROP CONSTRAINT CK_portal_chamados_status;
END;

IF NOT EXISTS (
  SELECT 1 FROM sys.check_constraints
  WHERE parent_object_id = OBJECT_ID(N'dbo.portal_chamados')
    AND name = 'CK_portal_chamados_status'
)
BEGIN
  ALTER TABLE dbo.portal_chamados ADD CONSTRAINT CK_portal_chamados_status
    CHECK ([status] IN ('aberto', 'em_andamento', 'pausado', 'aguardando_confirmacao', 'resolvido', 'fechado'));
END;

IF OBJECT_ID(N'dbo.portal_chamados_pausas', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_chamados_pausas (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_chamados_pausas_id DEFAULT NEWID() CONSTRAINT PK_portal_chamados_pausas PRIMARY KEY,
    [chamado_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_chamados_pausas_chamado REFERENCES dbo.portal_chamados([id]) ON DELETE CASCADE,
    [pausado_em] DATETIME2 NOT NULL CONSTRAINT DF_chamados_pausas_pausado_em DEFAULT SYSDATETIME(),
    [pausado_por_usuario_id] UNIQUEIDENTIFIER NULL,
    [pausado_por_nome] NVARCHAR(200) NOT NULL,
    [motivo] NVARCHAR(1000) NOT NULL,
    [retomado_em] DATETIME2 NULL,
    [retomado_por_usuario_id] UNIQUEIDENTIFIER NULL,
    [retomado_por_nome] NVARCHAR(200) NULL,
    [observacao_retomada] NVARCHAR(1000) NULL
  );

  CREATE INDEX IX_chamados_pausas_chamado ON dbo.portal_chamados_pausas ([chamado_id], [pausado_em]);

  /* No máximo uma pausa aberta por chamado. */
  CREATE UNIQUE INDEX UX_chamados_pausas_aberta ON dbo.portal_chamados_pausas ([chamado_id])
    WHERE [retomado_em] IS NULL;
END;

COMMIT TRANSACTION;
