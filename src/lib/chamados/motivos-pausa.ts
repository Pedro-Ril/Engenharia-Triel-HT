import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";

/*
 * Motivos de pausa por setor (ver db/schema/0194_chamados_motivos_pausa.sql).
 * Opcionais ao pausar: com motivo, o chamado pausado aparece com o nome do
 * motivo no lugar de "Pausado" (o status gravado continua 'pausado').
 */

export const LIMITE_NOME_MOTIVO_PAUSA = 100;

export interface MotivoPausaChamado {
  id: string;
  setorId: string;
  setorNome: string;
  nome: string;
  ativo: boolean;
  ordem: number;
}

const colunas = `
  CONVERT(VARCHAR(36), m.[id]) AS [id],
  CONVERT(VARCHAR(36), m.[setor_id]) AS [setorId],
  s.[nome] AS [setorNome],
  m.[nome],
  CAST(m.[ativo] AS BIT) AS [ativo],
  m.[ordem]
`;

const juncoes = `
  FROM dbo.portal_chamados_motivos_pausa AS m
  INNER JOIN dbo.portal_setores AS s ON s.[id] = m.[setor_id]
`;

async function buscarPorId(id: string): Promise<MotivoPausaChamado | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query<MotivoPausaChamado>(`SELECT ${colunas} ${juncoes} WHERE m.[id] = @id;`);
  return result.recordset[0] ?? null;
}

/* Painel de administração -- inclui inativos, para poder reativá-los. */
export async function listarMotivosPausaAdmin(): Promise<MotivoPausaChamado[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<MotivoPausaChamado>(`
    SELECT ${colunas}
    ${juncoes}
    ORDER BY s.[nome], m.[ordem], m.[nome];
  `);
  return result.recordset;
}

/* Opções da tela de pausar: só os ativos do setor do chamado. */
export async function listarMotivosPausaAtivosDoSetor(setorId: string): Promise<MotivoPausaChamado[]> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("setorId", sql.UniqueIdentifier, setorId)
    .query<MotivoPausaChamado>(`
      SELECT ${colunas}
      ${juncoes}
      WHERE m.[setor_id] = @setorId AND m.[ativo] = 1
      ORDER BY m.[ordem], m.[nome];
    `);
  return result.recordset;
}

/* Motivo escolhido ao pausar: precisa estar ativo e ser do setor do chamado. */
export async function buscarMotivoPausaValido(id: string, setorId: string): Promise<MotivoPausaChamado> {
  const motivo = await buscarPorId(id);

  if (!motivo || !motivo.ativo || motivo.setorId.toLowerCase() !== setorId.toLowerCase()) {
    throw new ValidationError("O motivo de pausa escolhido não está disponível para este chamado.");
  }

  return motivo;
}

function traduzirErro(error: unknown): never {
  if (error instanceof Error && /UQ_chamados_motivos_pausa_setor_nome/i.test(error.message)) {
    throw new ValidationError("Já existe um motivo de pausa com este nome neste setor.");
  }

  if (error instanceof Error && /FK_chamados_motivos_pausa_setor/i.test(error.message)) {
    throw new ValidationError("O setor selecionado não existe.");
  }

  throw error;
}

export async function criarMotivoPausa(params: {
  setorId: string;
  nome: string;
  ordem: number;
}): Promise<MotivoPausaChamado> {
  const pool = await getSqlServerPool();

  try {
    const result = await pool
      .request()
      .input("setorId", sql.UniqueIdentifier, params.setorId)
      .input("nome", sql.NVarChar(LIMITE_NOME_MOTIVO_PAUSA), params.nome)
      .input("ordem", sql.Int, params.ordem)
      .query<{ id: string }>(`
        INSERT INTO dbo.portal_chamados_motivos_pausa ([setor_id], [nome], [ordem])
        OUTPUT CONVERT(VARCHAR(36), INSERTED.[id]) AS [id]
        VALUES (@setorId, @nome, @ordem);
      `);

    return (await buscarPorId(result.recordset[0].id)) as MotivoPausaChamado;
  } catch (error) {
    traduzirErro(error);
  }
}

/* null = motivo não existe. */
export async function atualizarMotivoPausa(
  id: string,
  params: { nome?: string; ordem?: number; ativo?: boolean }
): Promise<MotivoPausaChamado | null> {
  const pool = await getSqlServerPool();
  const request = pool.request().input("id", sql.UniqueIdentifier, id);
  const sets: string[] = [];

  if (params.nome !== undefined) {
    request.input("nome", sql.NVarChar(LIMITE_NOME_MOTIVO_PAUSA), params.nome);
    sets.push("[nome] = @nome");
  }

  if (params.ordem !== undefined) {
    request.input("ordem", sql.Int, params.ordem);
    sets.push("[ordem] = @ordem");
  }

  if (params.ativo !== undefined) {
    request.input("ativo", sql.Bit, params.ativo);
    sets.push("[ativo] = @ativo");
  }

  if (sets.length === 0) {
    throw new ValidationError("Nenhum campo para atualizar foi informado.");
  }

  try {
    await request.query(`
      UPDATE dbo.portal_chamados_motivos_pausa
      SET ${sets.join(", ")}
      WHERE [id] = @id;
    `);
  } catch (error) {
    traduzirErro(error);
  }

  return buscarPorId(id);
}

/* Motivo já usado em alguma pausa não pode ser excluído -- desative. */
export async function excluirMotivoPausa(id: string): Promise<boolean> {
  const pool = await getSqlServerPool();

  try {
    const result = await pool
      .request()
      .input("id", sql.UniqueIdentifier, id)
      .query(`
        DELETE FROM dbo.portal_chamados_motivos_pausa
        WHERE [id] = @id;
      `);
    return (result.rowsAffected[0] ?? 0) > 0;
  } catch (error) {
    if (error instanceof Error && /FK_chamados_pausas_motivo/i.test(error.message)) {
      throw new ValidationError("Este motivo já foi usado em pausas de chamados — desative-o em vez de excluir.");
    }

    throw error;
  }
}
