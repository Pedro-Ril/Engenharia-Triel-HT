-- Catracas Topdata (controle de acesso) integradas ao SIA/Syspro (Firebird).
-- O portal cadastra as catracas, envia para elas os colaboradores ativos
-- (cartão + até 2 digitais) das empresas escolhidas e coleta os registros
-- de passagem. Ver src/lib/catracas/.
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_catracas', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_catracas (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_portal_catracas_id DEFAULT NEWID(),
    [nome] NVARCHAR(100) NOT NULL,
    [host] NVARCHAR(255) NOT NULL,
    [usuario] NVARCHAR(150) NOT NULL,
    [senha_cifrada] VARBINARY(512) NOT NULL,
    [ativo] BIT NOT NULL CONSTRAINT DF_portal_catracas_ativo DEFAULT 1,
    -- NULL = sem sincronização automática (só pelo botão).
    [intervalo_minutos] INT NULL,
    [numero_serie] NVARCHAR(40) NULL,
    [versao_firmware] NVARCHAR(20) NULL,
    [digitos_cartao] TINYINT NULL,
    [ultima_sincronizacao_em] DATETIME2 NULL,
    [ultima_coleta_em] DATETIME2 NULL,
    -- Posição do último bilhete lido na memória da catraca (coleta incremental).
    [ultimo_bilhete_id] INT NULL,
    [ultimo_erro] NVARCHAR(1000) NULL,
    [criado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_catracas_criado_em DEFAULT SYSDATETIME(),
    [atualizado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_catracas_atualizado_em DEFAULT SYSDATETIME(),
    [atualizado_por] NVARCHAR(150) NULL,
    CONSTRAINT PK_portal_catracas PRIMARY KEY ([id])
  );
END;

-- Empresas do SIA (FUN_CODEMP = portal_empresas.codigo) cujos colaboradores vão para a catraca.
IF OBJECT_ID(N'dbo.portal_catracas_empresas', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_catracas_empresas (
    [catraca_id] UNIQUEIDENTIFIER NOT NULL,
    [cod_empresa] NVARCHAR(30) NOT NULL,
    CONSTRAINT PK_portal_catracas_empresas PRIMARY KEY ([catraca_id], [cod_empresa]),
    CONSTRAINT FK_portal_catracas_empresas_catraca FOREIGN KEY ([catraca_id])
      REFERENCES dbo.portal_catracas ([id]) ON DELETE CASCADE
  );
END;

-- Cartões que a integração colocou na catraca. Só esses ela altera ou
-- remove depois; cartão cadastrado à mão na catraca (visitante etc.) fica intocado.
IF OBJECT_ID(N'dbo.portal_catracas_pessoas', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_catracas_pessoas (
    [catraca_id] UNIQUEIDENTIFIER NOT NULL,
    [cartao] VARCHAR(16) NOT NULL,
    [cod_empresa] NVARCHAR(30) NOT NULL,
    [cod_funcionario] INT NOT NULL,
    [nome] NVARCHAR(150) NOT NULL,
    [qtd_digitais] TINYINT NOT NULL CONSTRAINT DF_portal_catracas_pessoas_qtd DEFAULT 0,
    -- SHA-256 das digitais enviadas: só reenvia quando muda no SIA.
    [hash_digitais] CHAR(64) NULL,
    [sincronizado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_catracas_pessoas_sinc DEFAULT SYSDATETIME(),
    CONSTRAINT PK_portal_catracas_pessoas PRIMARY KEY ([catraca_id], [cartao]),
    CONSTRAINT FK_portal_catracas_pessoas_catraca FOREIGN KEY ([catraca_id])
      REFERENCES dbo.portal_catracas ([id]) ON DELETE CASCADE
  );
END;

IF OBJECT_ID(N'dbo.portal_catracas_execucoes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_catracas_execucoes (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_portal_catracas_execucoes_id DEFAULT NEWID(),
    [catraca_id] UNIQUEIDENTIFIER NOT NULL,
    [iniciado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_catracas_execucoes_inicio DEFAULT SYSDATETIME(),
    [finalizado_em] DATETIME2 NULL,
    -- em_andamento | sucesso | parcial | erro | cancelado
    [status] NVARCHAR(20) NOT NULL,
    -- NULL = agendador automático; senão, nome de quem clicou.
    [disparado_por] NVARCHAR(150) NULL,
    [incluidos] INT NOT NULL CONSTRAINT DF_portal_catracas_execucoes_inc DEFAULT 0,
    [atualizados] INT NOT NULL CONSTRAINT DF_portal_catracas_execucoes_atu DEFAULT 0,
    [removidos] INT NOT NULL CONSTRAINT DF_portal_catracas_execucoes_rem DEFAULT 0,
    [digitais_enviadas] INT NOT NULL CONSTRAINT DF_portal_catracas_execucoes_dig DEFAULT 0,
    [passagens_coletadas] INT NOT NULL CONSTRAINT DF_portal_catracas_execucoes_pas DEFAULT 0,
    -- Lista de avisos (um por linha): cartão com dígitos demais, falha em uma pessoa etc.
    [avisos] NVARCHAR(MAX) NULL,
    [mensagem_erro] NVARCHAR(1000) NULL,
    CONSTRAINT PK_portal_catracas_execucoes PRIMARY KEY ([id]),
    CONSTRAINT FK_portal_catracas_execucoes_catraca FOREIGN KEY ([catraca_id])
      REFERENCES dbo.portal_catracas ([id]) ON DELETE CASCADE
  );

  CREATE INDEX IX_portal_catracas_execucoes_catraca_inicio
    ON dbo.portal_catracas_execucoes ([catraca_id], [iniciado_em] DESC);
END;

-- Registros de passagem lidos da catraca. Nome/empresa/código são foto
-- do momento da coleta (a pessoa pode mudar de cartão ou sair depois).
IF OBJECT_ID(N'dbo.portal_catracas_passagens', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_catracas_passagens (
    [id] BIGINT IDENTITY(1, 1) NOT NULL,
    [catraca_id] UNIQUEIDENTIFIER NOT NULL,
    [bilhete_id] INT NOT NULL,
    [tipo] SMALLINT NOT NULL,
    [data_hora] DATETIME2(0) NOT NULL,
    [cartao] VARCHAR(16) NOT NULL,
    [cod_empresa] NVARCHAR(30) NULL,
    [cod_funcionario] INT NULL,
    [nome] NVARCHAR(150) NULL,
    [coletado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_catracas_passagens_coletado DEFAULT SYSDATETIME(),
    CONSTRAINT PK_portal_catracas_passagens PRIMARY KEY ([id]),
    CONSTRAINT FK_portal_catracas_passagens_catraca FOREIGN KEY ([catraca_id])
      REFERENCES dbo.portal_catracas ([id]) ON DELETE CASCADE,
    CONSTRAINT UQ_portal_catracas_passagens_bilhete UNIQUE ([catraca_id], [bilhete_id], [data_hora], [cartao])
  );

  CREATE INDEX IX_portal_catracas_passagens_data
    ON dbo.portal_catracas_passagens ([catraca_id], [data_hora] DESC);

  CREATE INDEX IX_portal_catracas_passagens_cartao
    ON dbo.portal_catracas_passagens ([cartao], [data_hora] DESC);
END;

COMMIT TRANSACTION;
