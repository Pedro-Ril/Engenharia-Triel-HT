/*
 * Motivos de pausa de chamado, por setor (Administração → Chamados).
 *
 * Opcional na hora de pausar: sem motivo, o chamado aparece como "Pausado";
 * com motivo (ex: "Manutenção externa"), aparece com o nome do motivo no
 * lugar de "Pausado". O status gravado continua 'pausado' -- o motivo só
 * muda o rótulo. A observação continua obrigatória e, com motivo, o texto
 * fica "Motivo - observação".
 *
 * A pausa guarda o id e uma foto do nome do motivo (motivo_pausa_nome):
 * renomear ou desativar o motivo depois não altera o histórico.
 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_chamados_motivos_pausa', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_chamados_motivos_pausa (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_chamados_motivos_pausa_id DEFAULT NEWID() CONSTRAINT PK_portal_chamados_motivos_pausa PRIMARY KEY,
    [setor_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_chamados_motivos_pausa_setor REFERENCES dbo.portal_setores([id]),
    [nome] NVARCHAR(100) NOT NULL,
    [ativo] BIT NOT NULL CONSTRAINT DF_chamados_motivos_pausa_ativo DEFAULT 1,
    [ordem] INT NOT NULL CONSTRAINT DF_chamados_motivos_pausa_ordem DEFAULT 0,
    [criado_em] DATETIME2 NOT NULL CONSTRAINT DF_chamados_motivos_pausa_criado_em DEFAULT SYSDATETIME(),
    CONSTRAINT UQ_chamados_motivos_pausa_setor_nome UNIQUE ([setor_id], [nome])
  );
END;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.portal_chamados_pausas') AND name = 'motivo_pausa_id')
BEGIN
  ALTER TABLE dbo.portal_chamados_pausas
    ADD [motivo_pausa_id] UNIQUEIDENTIFIER NULL
      CONSTRAINT FK_chamados_pausas_motivo REFERENCES dbo.portal_chamados_motivos_pausa([id]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.portal_chamados_pausas') AND name = 'motivo_pausa_nome')
BEGIN
  ALTER TABLE dbo.portal_chamados_pausas
    ADD [motivo_pausa_nome] NVARCHAR(100) NULL;
END;

COMMIT TRANSACTION;
