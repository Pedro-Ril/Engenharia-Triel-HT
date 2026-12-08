import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";

/*
 * Visualizadores do dashboard de chamados (ver
 * db/schema/0193_chamados_dashboard_visualizadores.sql): quem não é
 * atendente mas pode ver o dashboard -- e só ele -- de setores específicos.
 */

export interface VisualizadorDashboardChamados {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  setorId: string;
  setorNome: string;
}

const colunas = `
  CONVERT(VARCHAR(36), v.[id]) AS [id],
  CONVERT(VARCHAR(36), v.[usuario_id]) AS [usuarioId],
  u.[nome_exibicao] AS [usuarioNome],
  CONVERT(VARCHAR(36), v.[setor_id]) AS [setorId],
  s.[nome] AS [setorNome]
`;

const juncoes = `
  FROM dbo.portal_chamados_dashboard_visualizadores AS v
  INNER JOIN dbo.portal_usuarios AS u ON u.[id] = v.[usuario_id]
  INNER JOIN dbo.portal_setores AS s ON s.[id] = v.[setor_id]
`;

export async function listarVisualizadoresDashboard(): Promise<VisualizadorDashboardChamados[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<VisualizadorDashboardChamados>(`
    SELECT ${colunas}
    ${juncoes}
    ORDER BY u.[nome_exibicao], s.[nome];
  `);
  return result.recordset;
}

/* Setores que o usuário pode ver no dashboard como visualizador (sem contar os que atende). */
export async function buscarSetoresVisualizadosNoDashboard(usuarioId: string): Promise<string[]> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .query<{ setor_id: string }>(`
      SELECT CONVERT(VARCHAR(36), [setor_id]) AS [setor_id]
      FROM dbo.portal_chamados_dashboard_visualizadores
      WHERE [usuario_id] = @usuarioId;
    `);
  return result.recordset.map((row) => row.setor_id);
}

export async function concederVisualizadorDashboard(params: {
  usuarioId: string;
  setorId: string;
}): Promise<VisualizadorDashboardChamados> {
  const pool = await getSqlServerPool();

  try {
    const inserido = await pool
      .request()
      .input("usuarioId", sql.UniqueIdentifier, params.usuarioId)
      .input("setorId", sql.UniqueIdentifier, params.setorId)
      .query<{ id: string }>(`
        INSERT INTO dbo.portal_chamados_dashboard_visualizadores ([usuario_id], [setor_id])
        OUTPUT CONVERT(VARCHAR(36), INSERTED.[id]) AS [id]
        VALUES (@usuarioId, @setorId);
      `);

    const detalhe = await pool
      .request()
      .input("id", sql.UniqueIdentifier, inserido.recordset[0].id)
      .query<VisualizadorDashboardChamados>(`
        SELECT ${colunas}
        ${juncoes}
        WHERE v.[id] = @id;
      `);

    return detalhe.recordset[0];
  } catch (error) {
    if (error instanceof Error && /UQ_chamados_dash_visual_usuario_setor/i.test(error.message)) {
      throw new ValidationError("Este usuário já vê o dashboard deste setor.");
    }

    if (error instanceof Error && /FK_chamados_dash_visual/i.test(error.message)) {
      throw new ValidationError("Usuário ou setor informado não existe.");
    }

    throw error;
  }
}

export async function revogarVisualizadorDashboard(id: string): Promise<boolean> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`
      DELETE FROM dbo.portal_chamados_dashboard_visualizadores
      WHERE [id] = @id;
    `);
  return (result.rowsAffected[0] ?? 0) > 0;
}
