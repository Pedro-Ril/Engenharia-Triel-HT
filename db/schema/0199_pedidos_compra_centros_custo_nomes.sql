/*
 * Descrição dos centros de custo na foto do pedido de compra: JSON
 * {"9020225": "MANUTENÇÃO ..."} com o código e a descrição de cada centro
 * de custo dos itens, como o ERP mandou no envio. A lista do painel mostra
 * a descrição e o filtro por centro de custo monta as opções a partir
 * daqui -- sem consultar o ERP a cada abertura. Foto: não muda se o
 * cadastro do centro de custo mudar depois.
 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.portal_aprovacoes_pedido_compra') AND name = 'centros_custo_nomes'
)
BEGIN
  ALTER TABLE dbo.portal_aprovacoes_pedido_compra ADD [centros_custo_nomes] NVARCHAR(MAX) NULL;
END;

COMMIT TRANSACTION;
