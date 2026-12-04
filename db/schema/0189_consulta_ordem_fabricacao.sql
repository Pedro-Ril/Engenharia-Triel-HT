/*
 * Consulta Ordem de Fabricação (setor Qualidade, não público): o usuário
 * escolhe o tipo de produto, digita o número do equipamento e vê a
 * planilha da OF (\\SERVIDORGERAL\Triel\Administrativo\07_ORDENS DE
 * FABRICAÇÃO) convertida em PDF pelo LibreOffice do servidor.
 *
 * portal_consulta_of_tipos: cada tipo de produto aponta para uma pasta
 * (lida com todas as subpastas). Editável em Administração >
 * Configurações > Ordem de Fabricação. Ficam de fora da carga inicial as
 * pastas que não são de ordens (C.I., DESENHOS, ESPELHOS OF, Nova pasta,
 * OSI's originais).
 *
 * Entra "em desenvolvimento" (só administrador vê) até o deploy: o banco
 * é o mesmo de produção, e a rota ainda não existe lá.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.portal_consulta_of_tipos', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.portal_consulta_of_tipos (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_portal_consulta_of_tipos_id DEFAULT NEWID(),
    [nome] NVARCHAR(120) NOT NULL,
    [pasta] NVARCHAR(400) NOT NULL,
    [ativo] BIT NOT NULL CONSTRAINT DF_portal_consulta_of_tipos_ativo DEFAULT 1,
    [criado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_consulta_of_tipos_criado_em DEFAULT SYSDATETIME(),
    [atualizado_em] DATETIME2 NOT NULL CONSTRAINT DF_portal_consulta_of_tipos_atualizado_em DEFAULT SYSDATETIME(),
    [atualizado_por] NVARCHAR(150) NULL,
    CONSTRAINT PK_portal_consulta_of_tipos PRIMARY KEY ([id]),
    CONSTRAINT UQ_portal_consulta_of_tipos_nome UNIQUE ([nome])
  );

  DECLARE @base NVARCHAR(200) = N'\\SERVIDORGERAL\Triel\Administrativo\07_ORDENS DE FABRICAÇÃO\';

  INSERT INTO dbo.portal_consulta_of_tipos ([nome], [pasta], [atualizado_por])
  SELECT t.[nome], @base + t.[subpasta], N'migracao-0189'
  FROM (VALUES
    (N'América Trading (2011)', N'Equipamentos para América Trading 2011'),
    (N'Base Tanque (2015)', N'T -ORDENS FABRICAÇÃO BASE TANQUE - 2015'),
    (N'Bases', N'I - ORDEM FABRICAÇÃO BASES'),
    (N'Caçamba Basculante', N'I - ORDENS CAÇAMBA BASCULANTE'),
    (N'Caçamba Fixa', N'I - ORDEM CAÇAMBA - FIXA'),
    (N'Câmara Fria', N'I - ORDEM FABRICAÇÃO CÂMARA FRIA'),
    (N'Carroceria Aves', N'M - ORDENS CARROCERIA AVES'),
    (N'Carroceria Boiadeira', N'I - ORDENS CARROCERIA BOIADEIRA'),
    (N'Carroceria Suínos', N'M - ORDENS CARROCERIA SUÍNOS'),
    (N'Carroceria Transporte de Cana', N'I - ORDEM FABRICAÇÃO CAR. TRANSP. CANA'),
    (N'CIBER', N'CIBER'),
    (N'Distribuidor de Cimento', N'V - ORDEM DISTRIB. CIMENTO'),
    (N'Empilhadores Carroceria Aves', N'ORDENS EMPILHADORES CAR. AVES'),
    (N'Equipamentos Especiais', N'ORDENS EQUIPAMENTOS ESPECIAIS'),
    (N'Filial Rio Verde (GO)', N'ORDENS FABR. FILIAL R.V.(GO)'),
    (N'Furgão Oficina', N'I - ORDENS FURGÃO OFICINA'),
    (N'Furgão Transporte de Aves Vivas', N'I - ORDEM FABRICAÇÃO FURGÃO TRANSP. AVES VIVAS'),
    (N'Plataforma Especial (Cometo)', N'I - ORDENS PLATAFORMA ESPECIAL - COMETO'),
    (N'Quarto Eixo', N'ORDEM FABRICAÇÃO 4° EIXO'),
    (N'Rol On Rol Off', N'I - ORDEM FABRICAÇÃO ROL ON ROL OFF'),
    (N'SCF - Sistema Carregamento Frango', N'ORDEM SCF - Sistema Carregamento Frango'),
    (N'Serviço Interno (OSI)', N'ORDENS SERVIÇO INTERNO'),
    (N'Sider', N'I - ORDENS FABRICAÇÃO SIDER'),
    (N'Silo Graneleiro', N'M - ORDENS SILO GRANELEIRO'),
    (N'Sistema de Pesagem e Recolhimento', N'M - ORDENS SIST.PESAGEM E RECOLH'),
    (N'Tanque (2015)', N'T - ORDEM FABRICAÇÃO TANQUE - 2015'),
    (N'Tanque Óleo e Usina de Asfalto', N'V - ORDENS TANQUE ÓLEO E USINA DE ASFALTO'),
    (N'Tanques para Peixes', N'ORDENS FABRICAÇÃO TANQUES PEIXES')
  ) AS t([nome], [subpasta]);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.portal_modulos WHERE [chave] = 'consulta-ordem-fabricacao')
BEGIN
  INSERT INTO dbo.portal_modulos
    ([chave], [nome], [path], [icone], [publico_sem_login], [publico_autenticado], [ativo], [ordem], [em_desenvolvimento], [restrito_atendente_chamados])
  VALUES
    ('consulta-ordem-fabricacao', N'Consulta Ordem de Fabricação', '/consulta-ordem-fabricacao', 'FileSpreadsheet', 0, 0, 1, 10, 1, 0);

  INSERT INTO dbo.portal_modulos_setores ([modulo_id], [setor_id])
  SELECT m.[id], s.[id]
  FROM dbo.portal_modulos AS m
  CROSS JOIN dbo.portal_setores AS s
  WHERE m.[chave] = 'consulta-ordem-fabricacao' AND s.[nome] = N'Qualidade';
END;

COMMIT TRANSACTION;
