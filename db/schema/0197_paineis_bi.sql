/*
 * Painéis BI (/paineis): painéis interativos com dados do Focco ERP, pela
 * API Oracle_Db_FoccoERP (/api/bi/{dataset}). Módulo novo, separado do
 * "Dashboard BI" antigo (/bi, chave "bi"), que continua como está.
 *
 * O que cada painel mostra (gráficos, indicadores, datasets do ERP) fica
 * no código, em src/lib/paineis-bi/definicoes.ts, identificado pela chave.
 * Aqui ficam só as partes administráveis:
 *
 *   portal_bi_paineis     ativo/ordem de cada painel. Painel sem linha
 *                         (recém-criado no código) conta como inativo:
 *                         só administradores o veem até alguém ativar.
 *   portal_bi_permissoes  quem vê cada painel (por usuário). Administrador
 *                         vê todos, sem precisar de linha aqui.
 *   portal_bi_acessos     cada abertura de painel, para saber quem usa o quê.
 *
 * Mais a linha "paineis-bi" em portal_modulos, só como âncora da contagem
 * de acesso ao módulo -- sem setor, para não virar card no catálogo.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_bi_paineis', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_bi_paineis (
    [chave] VARCHAR(60) NOT NULL CONSTRAINT PK_portal_bi_paineis PRIMARY KEY,
    [ativo] BIT NOT NULL CONSTRAINT DF_bi_paineis_ativo DEFAULT 0,
    [ordem] INT NOT NULL CONSTRAINT DF_bi_paineis_ordem DEFAULT 0,
    [atualizado_em] DATETIME2 NOT NULL CONSTRAINT DF_bi_paineis_atualizado_em DEFAULT SYSDATETIME(),
    [atualizado_por_usuario_id] UNIQUEIDENTIFIER NULL CONSTRAINT FK_bi_paineis_atualizado_por REFERENCES dbo.portal_usuarios([id]) ON DELETE SET NULL
  );
END;

IF OBJECT_ID(N'dbo.portal_bi_permissoes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_bi_permissoes (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_bi_permissoes_id DEFAULT NEWID() CONSTRAINT PK_portal_bi_permissoes PRIMARY KEY,
    [painel_chave] VARCHAR(60) NOT NULL,
    [usuario_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_bi_permissoes_usuario REFERENCES dbo.portal_usuarios([id]) ON DELETE CASCADE,
    [concedido_por_usuario_id] UNIQUEIDENTIFIER NULL,
    [criado_em] DATETIME2 NOT NULL CONSTRAINT DF_bi_permissoes_criado_em DEFAULT SYSDATETIME(),
    CONSTRAINT UQ_bi_permissoes_painel_usuario UNIQUE ([painel_chave], [usuario_id])
  );

  CREATE INDEX IX_bi_permissoes_usuario ON dbo.portal_bi_permissoes ([usuario_id]);
END;

IF OBJECT_ID(N'dbo.portal_bi_acessos', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_bi_acessos (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_bi_acessos_id DEFAULT NEWID() CONSTRAINT PK_portal_bi_acessos PRIMARY KEY,
    [painel_chave] VARCHAR(60) NOT NULL,
    [usuario_id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT FK_bi_acessos_usuario REFERENCES dbo.portal_usuarios([id]) ON DELETE CASCADE,
    [acessado_em] DATETIME2 NOT NULL CONSTRAINT DF_bi_acessos_acessado_em DEFAULT SYSDATETIME()
  );

  CREATE INDEX IX_bi_acessos_painel_data ON dbo.portal_bi_acessos ([painel_chave], [acessado_em]);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.portal_modulos WHERE [chave] = 'paineis-bi')
BEGIN
  INSERT INTO dbo.portal_modulos ([chave], [nome], [path], [icone], [publico_sem_login], [publico_autenticado], [ativo], [ordem])
  VALUES ('paineis-bi', N'Painéis BI', '/paineis', 'ChartPie', 0, 0, 1, 0);
END;

COMMIT TRANSACTION;
