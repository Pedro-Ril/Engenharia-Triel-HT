/*
 * Catracas: significado do "tipo" de cada passagem (bilhete Topdata).
 * Global para todas as catracas Topdata, editável na tela
 * (Administração > Catracas > Eventos). Começa com a tabela oficial da
 * linha Inner: 0xx = com crachá, 1xx = sem crachá (teclado). A confirmar
 * no modelo Fit com biometria.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_catracas_eventos', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_catracas_eventos (
    [codigo] SMALLINT NOT NULL CONSTRAINT PK_portal_catracas_eventos PRIMARY KEY,
    [descricao] NVARCHAR(100) NOT NULL,
    [categoria] NVARCHAR(20) NOT NULL
      CONSTRAINT CK_portal_catracas_eventos_categoria CHECK ([categoria] IN (N'entrada', N'saida', N'bloqueado', N'funcao', N'outro')),
    [atualizado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_catracas_eventos_atualizado_em DEFAULT SYSDATETIME(),
    [atualizado_por] NVARCHAR(150) NULL
  );
END;

MERGE INTO dbo.portal_catracas_eventos AS destino
USING (VALUES
  (0, N'Função 0 (com crachá)', N'funcao'),
  (1, N'Função 1 (com crachá)', N'funcao'),
  (2, N'Função 2 (com crachá)', N'funcao'),
  (3, N'Função 3 (com crachá)', N'funcao'),
  (4, N'Função 4 (com crachá)', N'funcao'),
  (5, N'Função 5 (com crachá)', N'funcao'),
  (6, N'Função 6 (com crachá)', N'funcao'),
  (7, N'Função 7 (com crachá)', N'funcao'),
  (8, N'Função 8 (com crachá)', N'funcao'),
  (9, N'Função 9 (com crachá)', N'funcao'),
  (10, N'Entrada', N'entrada'),
  (11, N'Saída', N'saida'),
  (12, N'Tentativa de entrada bloqueada', N'bloqueado'),
  (13, N'Tentativa de saída bloqueada', N'bloqueado'),
  (100, N'Função 0 (sem crachá)', N'funcao'),
  (101, N'Função 1 (sem crachá)', N'funcao'),
  (102, N'Função 2 (sem crachá)', N'funcao'),
  (103, N'Função 3 (sem crachá)', N'funcao'),
  (104, N'Função 4 (sem crachá)', N'funcao'),
  (105, N'Função 5 (sem crachá)', N'funcao'),
  (106, N'Função 6 (sem crachá)', N'funcao'),
  (107, N'Função 7 (sem crachá)', N'funcao'),
  (108, N'Função 8 (sem crachá)', N'funcao'),
  (109, N'Função 9 (sem crachá)', N'funcao'),
  (110, N'Entrada sem crachá', N'entrada'),
  (111, N'Saída sem crachá', N'saida'),
  (112, N'Tentativa de entrada bloqueada (sem crachá)', N'bloqueado'),
  (113, N'Tentativa de saída bloqueada (sem crachá)', N'bloqueado')
) AS origem ([codigo], [descricao], [categoria])
  ON destino.[codigo] = origem.[codigo]
WHEN NOT MATCHED THEN
  INSERT ([codigo], [descricao], [categoria], [atualizado_por])
  VALUES (origem.[codigo], origem.[descricao], origem.[categoria], N'Tabela Topdata (linha Inner)');

COMMIT TRANSACTION;
