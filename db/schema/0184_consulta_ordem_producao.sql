/*
 * Consulta Ordem de Produção (Utilitários): só leitura na API Oracle do
 * ERP (/api/ordem-producao), sempre na empresa do cadastro do usuário.
 * Nenhuma tabela própria -- só o módulo, aberto a qualquer usuário
 * logado (publico_autenticado), no setor Utilitários. Entra "em
 * desenvolvimento" (só administrador vê) até a API do ERP ficar pronta.
 */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM dbo.portal_modulos WHERE [chave] = 'consulta-ordem-producao')
BEGIN
  INSERT INTO dbo.portal_modulos
    ([chave], [nome], [path], [icone], [publico_sem_login], [publico_autenticado], [ativo], [ordem], [em_desenvolvimento], [restrito_atendente_chamados])
  VALUES
    ('consulta-ordem-producao', N'Consulta Ordem de Produção', '/consulta-ordem-producao', 'Factory', 0, 1, 1, 10, 1, 0);

  INSERT INTO dbo.portal_modulos_setores ([modulo_id], [setor_id])
  SELECT m.[id], s.[id]
  FROM dbo.portal_modulos AS m
  CROSS JOIN dbo.portal_setores AS s
  WHERE m.[chave] = 'consulta-ordem-producao' AND s.[nome] = N'Utilitários';
END;

COMMIT TRANSACTION;
