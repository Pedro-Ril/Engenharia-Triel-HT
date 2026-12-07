/*
 * Atendentes adicionais do chamado.
 *
 * O chamado continua com UM atendente responsável (portal_chamados.atendente_usuario_id,
 * quem aceitou) -- é ele que conta nos relatórios. O responsável (ou um
 * administrador) pode incluir outros atendentes do MESMO setor para trabalhar
 * junto: eles recebem e-mail ao entrar e nas mensagens do solicitante.
 *
 * Não confundir com portal_chamados_atendentes (quem atende cada setor).
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_chamados_atendentes_adicionais', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_chamados_atendentes_adicionais (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_chamados_atend_adic_id DEFAULT NEWID() CONSTRAINT PK_portal_chamados_atendentes_adicionais PRIMARY KEY,
    [chamado_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_chamados_atend_adic_chamado REFERENCES dbo.portal_chamados([id]) ON DELETE CASCADE,
    [usuario_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_chamados_atend_adic_usuario REFERENCES dbo.portal_usuarios([id]),
    [adicionado_por_usuario_id] UNIQUEIDENTIFIER NULL CONSTRAINT FK_chamados_atend_adic_adicionado_por REFERENCES dbo.portal_usuarios([id]),
    [adicionado_em] DATETIME2 NOT NULL CONSTRAINT DF_chamados_atend_adic_adicionado_em DEFAULT SYSDATETIME(),
    CONSTRAINT UQ_chamados_atend_adic UNIQUE ([chamado_id], [usuario_id])
  );

  CREATE INDEX IX_chamados_atend_adic_usuario ON dbo.portal_chamados_atendentes_adicionais ([usuario_id]);
END;

COMMIT TRANSACTION;
