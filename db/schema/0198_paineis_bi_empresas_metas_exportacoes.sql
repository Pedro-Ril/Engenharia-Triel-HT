/*
 * Painéis BI -- segunda fase (ver docs/paineis-bi/padrao.md):
 *
 *   portal_bi_usuarios_empresas  empresas (cod_emp do ERP) que o usuário pode
 *                                ver em TODOS os painéis. Sem linha = todas.
 *                                Aplicado no servidor em toda consulta ao ERP,
 *                                não só no filtro da tela.
 *   portal_bi_metas              meta mensal de faturamento BRUTO por empresa,
 *                                cadastrada em Administração > Painéis BI
 *                                (a TMETAS do ERP está vazia).
 *   portal_bi_exportacoes        quem exportou qual painel, em que formato e
 *                                com quais filtros.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_bi_usuarios_empresas', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_bi_usuarios_empresas (
    [usuario_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_bi_usuarios_empresas_usuario REFERENCES dbo.portal_usuarios([id]) ON DELETE CASCADE,
    [cod_emp] INT NOT NULL,
    [criado_em] DATETIME2 NOT NULL CONSTRAINT DF_bi_usuarios_empresas_criado_em DEFAULT SYSDATETIME(),
    CONSTRAINT PK_portal_bi_usuarios_empresas PRIMARY KEY ([usuario_id], [cod_emp])
  );
END;

IF OBJECT_ID(N'dbo.portal_bi_metas', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_bi_metas (
    [ano] INT NOT NULL,
    [mes] INT NOT NULL CONSTRAINT CK_bi_metas_mes CHECK ([mes] BETWEEN 1 AND 12),
    [cod_emp] INT NOT NULL,
    [valor] DECIMAL(18, 2) NOT NULL CONSTRAINT CK_bi_metas_valor CHECK ([valor] >= 0),
    [atualizado_em] DATETIME2 NOT NULL CONSTRAINT DF_bi_metas_atualizado_em DEFAULT SYSDATETIME(),
    [atualizado_por_usuario_id] UNIQUEIDENTIFIER NULL CONSTRAINT FK_bi_metas_atualizado_por REFERENCES dbo.portal_usuarios([id]) ON DELETE SET NULL,
    CONSTRAINT PK_portal_bi_metas PRIMARY KEY ([ano], [mes], [cod_emp])
  );
END;

IF OBJECT_ID(N'dbo.portal_bi_exportacoes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_bi_exportacoes (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_bi_exportacoes_id DEFAULT NEWID() CONSTRAINT PK_portal_bi_exportacoes PRIMARY KEY,
    [painel_chave] VARCHAR(60) NOT NULL,
    [usuario_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_bi_exportacoes_usuario REFERENCES dbo.portal_usuarios([id]) ON DELETE CASCADE,
    [formato] VARCHAR(10) NOT NULL CONSTRAINT CK_bi_exportacoes_formato CHECK ([formato] IN ('pdf', 'excel')),
    [filtros] NVARCHAR(2000) NULL,
    [exportado_em] DATETIME2 NOT NULL CONSTRAINT DF_bi_exportacoes_exportado_em DEFAULT SYSDATETIME()
  );

  CREATE INDEX IX_bi_exportacoes_data ON dbo.portal_bi_exportacoes ([exportado_em] DESC);
END;

COMMIT TRANSACTION;
