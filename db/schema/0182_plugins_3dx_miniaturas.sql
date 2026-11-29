/*
 * Plugins 3DX: miniaturas de montagem (base: 3DXThumbnailGenerator da SKA, refeito no padrão do Portal).
 *
 * thumbnail-discovery (TrielThumbnail.jar, no 3DSpace): procura itens SOLIDWORKS na última revisão sem miniatura
 *   (sem PLMDerivedObjRepresentation com o physicalid do item ou do 3DShape, a mesma regra do serviço de miniatura
 *   da Dassault) e enfileira um trabalho para o thumbnail-builder. "Carga antiga" no Portal = mesma busca num período.
 * thumbnail-builder (agente Windows no TUMBSERVER01, 192.168.0.216): pega os trabalhos da fila, gera pelo lote PLMThumbnailBuilder da
 *   Dassault (CATBatchStarter) e registra o resultado de cada item.
 *
 * Gatilhos novos: 'descoberta' (achado pela busca periódica) e 'carga_antiga' (período pedido no Portal).
 * TESTE nasce em SIMULACAO; PRODUCAO nasce DESLIGADO.
 */
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_portal_3dx_plugins_exec_gatilho'
           AND definition NOT LIKE '%carga_antiga%')
BEGIN
  ALTER TABLE dbo.portal_3dx_plugins_execucoes DROP CONSTRAINT CK_portal_3dx_plugins_exec_gatilho;
  ALTER TABLE dbo.portal_3dx_plugins_execucoes ADD CONSTRAINT CK_portal_3dx_plugins_exec_gatilho
    CHECK ([gatilho] IN ('liberacao', 'duplicacao', 'noturna', 'manual', 'consulta', 'salvamento',
                         'descoberta', 'carga_antiga'));
END;

IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins WHERE [chave] = 'thumbnail-discovery')
  INSERT INTO dbo.portal_3dx_plugins ([chave], [nome], [descricao], [ordem])
  VALUES ('thumbnail-discovery', N'Miniaturas: busca',
          N'Procura no 3DSpace os itens SOLIDWORKS (última revisão) sem miniatura e coloca na fila do gerador. A "Carga antiga" faz a mesma busca num período escolhido.',
          7);

IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins WHERE [chave] = 'thumbnail-builder')
  INSERT INTO dbo.portal_3dx_plugins ([chave], [nome], [descricao], [ordem])
  VALUES ('thumbnail-builder', N'Miniaturas: gerador',
          N'Agente no servidor Windows com o aplicativo 3DEXPERIENCE: gera a miniatura dos itens da fila pelo lote PLMThumbnailBuilder da Dassault (CATBatchStarter).',
          8);

DECLARE @busca NVARCHAR(MAX) = N'{"papel":"ctx::VPLMAdmin.Company Name.Default","intervaloMin":10,"maxPorRodada":200,"origem":"SOLIDWORKS"}';
DECLARE @gerador NVARCHAR(MAX) = N'{"loteTamanho":3,"timeoutMin":120,"pausaEntreLotesSeg":30,"usarPlacaVideo":true}';

IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_ambientes WHERE [plugin_chave] = 'thumbnail-discovery' AND [ambiente] = 'TESTE')
  INSERT INTO dbo.portal_3dx_plugins_ambientes ([plugin_chave], [ambiente], [modo], [parametros])
  VALUES ('thumbnail-discovery', 'TESTE', 'SIMULACAO', @busca);
IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_ambientes WHERE [plugin_chave] = 'thumbnail-discovery' AND [ambiente] = 'PRODUCAO')
  INSERT INTO dbo.portal_3dx_plugins_ambientes ([plugin_chave], [ambiente], [modo], [parametros])
  VALUES ('thumbnail-discovery', 'PRODUCAO', 'DESLIGADO', @busca);

IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_ambientes WHERE [plugin_chave] = 'thumbnail-builder' AND [ambiente] = 'TESTE')
  INSERT INTO dbo.portal_3dx_plugins_ambientes ([plugin_chave], [ambiente], [modo], [parametros])
  VALUES ('thumbnail-builder', 'TESTE', 'SIMULACAO', @gerador);
IF NOT EXISTS (SELECT 1 FROM dbo.portal_3dx_plugins_ambientes WHERE [plugin_chave] = 'thumbnail-builder' AND [ambiente] = 'PRODUCAO')
  INSERT INTO dbo.portal_3dx_plugins_ambientes ([plugin_chave], [ambiente], [modo], [parametros])
  VALUES ('thumbnail-builder', 'PRODUCAO', 'DESLIGADO', @gerador);

COMMIT TRANSACTION;
GO
