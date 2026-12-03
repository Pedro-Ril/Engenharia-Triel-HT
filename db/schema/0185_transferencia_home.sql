/*
 * Transferência de Arquivos: opção de gravar direto na pasta pessoal
 * (home) do usuário, sem gerar link.
 *
 * - portal_transferencia_config.pasta_homes: pasta que contém as homes de
 *   todos (ex: \\SERVIDORGERAL\homes). Vazia = opção escondida.
 * - portal_transferencia_home_usuarios: por usuário, se a opção fica
 *   marcada (salvar_na_home) e, quando o nome do AD não bate com o nome
 *   da pasta no NAS, a pasta vinculada à mão pelo administrador.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_transferencia_config') AND name = 'pasta_homes'
)
BEGIN
  ALTER TABLE dbo.portal_transferencia_config ADD [pasta_homes] NVARCHAR(300) NULL;
END;

IF OBJECT_ID(N'dbo.portal_transferencia_home_usuarios', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_transferencia_home_usuarios (
    [usuario_id] UNIQUEIDENTIFIER NOT NULL
      CONSTRAINT PK_portal_transferencia_home_usuarios PRIMARY KEY
      CONSTRAINT FK_portal_transferencia_home_usuarios_usuario
        REFERENCES dbo.portal_usuarios ([id]) ON DELETE CASCADE,
    [salvar_na_home] BIT NOT NULL
      CONSTRAINT DF_portal_transferencia_home_usuarios_salvar DEFAULT 0,
    [pasta_vinculada] NVARCHAR(260) NULL,
    [vinculada_por] NVARCHAR(150) NULL,
    [atualizado_em] DATETIME2 NOT NULL
      CONSTRAINT DF_portal_transferencia_home_usuarios_atualizado DEFAULT SYSDATETIME()
  );
END;

COMMIT TRANSACTION;
