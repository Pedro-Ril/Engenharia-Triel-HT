/*
 * Plugins 3DX: linkable-refresh (TrielLinkable.jar, no 3DSpace) -- gera o linkable (ExactGeometry, 3D na web) das
 * pecas SOLIDWORKS que estao sem ele ou com ele defasado.
 *
 * Regra (StreamDescriptors do 3DShape): sem stream 'CATIAV5INV6' = falta; md5 de origem do linkable diferente do md5
 * do stream CATXCAD3DDocument = defasado. A geracao e um job ENODerivedOutputJob criado pela mesma API do botao
 * "Gerar" (PLMDerivedFormatJobServices), um por familia CAD; quem converte e o conversor do SOLIDWORKS (SLDSRV).
 *
 * Tabelas novas (mantidas pelo plugin, lidas pelo Portal na aba "Visualizacao 3D"):
 *  - portal_3dx_linkable_pendencias: uma linha por ambiente e familia CAD com linkable faltando/defasado, na fila do
 *    conversor ou com falha; sai quando o linkable e confirmado;
 *  - portal_3dx_linkable_censo: totais de cada varredura completa (base inteira).
 * TESTE nasce em SIMULACAO; PRODUCAO nasce DESLIGADO.
 */
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_3dx_linkable_pendencias', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_3dx_linkable_pendencias (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_portal_3dx_linkable_pend_id DEFAULT NEWID(),
    [ambiente] VARCHAR(20) NOT NULL,
    [familia_physicalid] VARCHAR(64) NOT NULL,
    [familia_nome] NVARCHAR(200) NULL,
    [titulo] NVARCHAR(400) NULL,
    [revisao] NVARCHAR(20) NULL,
    [produto_physicalid] VARCHAR(64) NULL,
    [situacao] VARCHAR(20) NOT NULL,
    [configuracoes] INT NOT NULL CONSTRAINT DF_portal_3dx_linkable_pend_conf DEFAULT 1,
    [md5_origem] VARCHAR(64) NULL,
    [tentativas] INT NOT NULL CONSTRAINT DF_portal_3dx_linkable_pend_tent DEFAULT 0,
    [ultimo_job] NVARCHAR(200) NULL,
    [ultimo_job_status] NVARCHAR(40) NULL,
    [ultimo_job_em] DATETIME2 NULL,
    [ultimo_erro] NVARCHAR(1000) NULL,
    [detectado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_3dx_linkable_pend_det DEFAULT SYSDATETIME(),
    [atualizado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_3dx_linkable_pend_atu DEFAULT SYSDATETIME(),
    CONSTRAINT PK_portal_3dx_linkable_pendencias PRIMARY KEY ([id]),
    CONSTRAINT UQ_portal_3dx_linkable_pend_familia UNIQUE ([ambiente], [familia_physicalid]),
    CONSTRAINT CK_portal_3dx_linkable_pend_situacao CHECK ([situacao] IN ('sem', 'defasado', 'na_fila', 'falhou'))
  );
  CREATE INDEX IX_portal_3dx_linkable_pend_situacao
    ON dbo.portal_3dx_linkable_pendencias ([ambiente], [situacao], [atualizado_em] DESC);
END;

IF OBJECT_ID(N'dbo.portal_3dx_linkable_censo', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_3dx_linkable_censo (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_portal_3dx_linkable_censo_id DEFAULT NEWID(),
    [ambiente] VARCHAR(20) NOT NULL,
    [no] NVARCHAR(200) NULL,
    [iniciado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_3dx_linkable_censo_ini DEFAULT SYSDATETIME(),
    [duracao_ms] INT NULL,
    [total] INT NOT NULL,
    [sem_linkable] INT NOT NULL,
    [defasados] INT NOT NULL,
    [familias_pendentes] INT NOT NULL,
    CONSTRAINT PK_portal_3dx_linkable_censo PRIMARY KEY ([id])
  );
  CREATE INDEX IX_portal_3dx_linkable_censo_amb ON dbo.portal_3dx_linkable_censo ([ambiente], [iniciado_em] DESC);
END;

IF DATABASE_PRINCIPAL_ID('triel_3dx_plugins') IS NOT NULL
BEGIN
  GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.portal_3dx_linkable_pendencias TO [triel_3dx_plugins];
  GRANT SELECT, INSERT ON dbo.portal_3dx_linkable_censo TO [triel_3dx_plugins];
END;

IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins WHERE [chave] = 'linkable-refresh')
  INSERT INTO dbo.portal_3dx_plugins ([chave], [nome], [descricao], [ordem])
  VALUES ('linkable-refresh', N'Visualização 3D (linkable)',
          N'Procura as peças SOLIDWORKS (última versão) sem linkable ou com o linkable desatualizado e pede a geração ao conversor, pelo mesmo caminho do botão Gerar das Saídas derivadas. Também confere se o linkable ficou pronto.',
          9);

DECLARE @param NVARCHAR(MAX) = N'{"papel":"ctx::VPLMAdmin.Company Name.Default","intervaloMin":30,"esperaMin":60,"maxPorRodada":20,"limiteFila":50,"prazoConversorHoras":6,"horaVarredura":2}';

IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_ambientes WHERE [plugin_chave] = 'linkable-refresh' AND [ambiente] = 'TESTE')
  INSERT INTO dbo.portal_3dx_plugins_ambientes ([plugin_chave], [ambiente], [modo], [parametros])
  VALUES ('linkable-refresh', 'TESTE', 'SIMULACAO', @param);
IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_ambientes WHERE [plugin_chave] = 'linkable-refresh' AND [ambiente] = 'PRODUCAO')
  INSERT INTO dbo.portal_3dx_plugins_ambientes ([plugin_chave], [ambiente], [modo], [parametros])
  VALUES ('linkable-refresh', 'PRODUCAO', 'DESLIGADO', @param);

COMMIT TRANSACTION;
GO
