import "server-only";

import { stat } from "node:fs/promises";

import { ValidationError } from "@/lib/auth/errors";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import type { TipoProdutoOfAdmin } from "@/modules/consulta-ordem-fabricacao/types/ordemFabricacao.types";

/*
 * Tipos de produto da Consulta Ordem de Fabricação (portal_consulta_of_tipos,
 * migração 0189): cada um aponta para uma pasta de rede, lida com todas as
 * subpastas. Ordem alfabética pelo nome, em tudo.
 */

type LinhaTipo = {
  id: string;
  nome: string;
  pasta: string;
  ativo: boolean;
  atualizado_em: string | null;
  atualizado_por: string | null;
};

const SELECT_TIPO = `
  SELECT
    CONVERT(VARCHAR(36), [id]) AS [id],
    [nome],
    [pasta],
    [ativo],
    CONVERT(VARCHAR(33), [atualizado_em], 126) AS [atualizado_em],
    [atualizado_por]
  FROM dbo.portal_consulta_of_tipos`;

function paraTipoAdmin(linha: LinhaTipo): TipoProdutoOfAdmin {
  return {
    id: linha.id,
    nome: linha.nome,
    pasta: linha.pasta,
    ativo: linha.ativo,
    atualizadoEm: linha.atualizado_em,
    atualizadoPor: linha.atualizado_por,
  };
}

export async function listarTiposAdmin(): Promise<TipoProdutoOfAdmin[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<LinhaTipo>(`${SELECT_TIPO} ORDER BY [nome];`);
  return result.recordset.map(paraTipoAdmin);
}

/* Todos os tipos ativos com a pasta, para a busca pelo número (fica só no servidor). */
export async function listarPastasDosTiposAtivos(): Promise<{ id: string; nome: string; pasta: string }[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<LinhaTipo>(`${SELECT_TIPO} WHERE [ativo] = 1 ORDER BY [nome];`);
  return result.recordset.map((linha) => ({ id: linha.id, nome: linha.nome, pasta: linha.pasta }));
}

/* A pasta de um tipo ativo, para abrir o PDF (null = tipo inexistente ou desativado). */
export async function obterPastaDoTipoAtivo(tipoId: string): Promise<{ nome: string; pasta: string } | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, tipoId)
    .query<LinhaTipo>(`${SELECT_TIPO} WHERE [id] = @id AND [ativo] = 1;`);
  const linha = result.recordset[0];
  return linha ? { nome: linha.nome, pasta: linha.pasta } : null;
}

/* Recusa na hora de salvar uma pasta que o servidor do portal não enxerga -- erro de digitação é o caso comum. */
async function conferirPasta(pasta: string): Promise<void> {
  if (!/^\\\\[^\\]+\\[^\\]+/.test(pasta)) {
    throw new ValidationError("Informe o caminho de rede completo da pasta (ex.: \\\\SERVIDORGERAL\\...).");
  }

  try {
    const info = await stat(pasta);
    if (!info.isDirectory()) throw new ValidationError("O caminho informado não é uma pasta.");
  } catch (erro) {
    if (erro instanceof ValidationError) throw erro;
    throw new ValidationError("O servidor do portal não encontrou essa pasta. Confira o caminho.");
  }
}

async function nomeEmUso(nome: string, ignorarId: string | null): Promise<boolean> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("nome", sql.NVarChar(120), nome)
    .input("ignorarId", sql.UniqueIdentifier, ignorarId)
    .query<{ total: number }>(`
      SELECT COUNT(*) AS [total] FROM dbo.portal_consulta_of_tipos
      WHERE [nome] = @nome AND (@ignorarId IS NULL OR [id] <> @ignorarId);
    `);
  return result.recordset[0].total > 0;
}

async function buscarTipoAdmin(id: string): Promise<TipoProdutoOfAdmin | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query<LinhaTipo>(`${SELECT_TIPO} WHERE [id] = @id;`);
  return result.recordset[0] ? paraTipoAdmin(result.recordset[0]) : null;
}

export async function criarTipo(params: { nome: string; pasta: string; usuario: string }): Promise<TipoProdutoOfAdmin> {
  if (await nomeEmUso(params.nome, null)) throw new ValidationError("Já existe um tipo de produto com esse nome.");
  await conferirPasta(params.pasta);

  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("nome", sql.NVarChar(120), params.nome)
    .input("pasta", sql.NVarChar(400), params.pasta)
    .input("usuario", sql.NVarChar(150), params.usuario)
    .query<{ id: string }>(`
      INSERT INTO dbo.portal_consulta_of_tipos ([nome], [pasta], [atualizado_por])
      OUTPUT CONVERT(VARCHAR(36), inserted.[id]) AS [id]
      VALUES (@nome, @pasta, @usuario);
    `);

  return (await buscarTipoAdmin(result.recordset[0].id))!;
}

export async function atualizarTipo(params: {
  id: string;
  nome: string;
  pasta: string;
  ativo: boolean;
  usuario: string;
}): Promise<TipoProdutoOfAdmin> {
  const atual = await buscarTipoAdmin(params.id);
  if (!atual) throw new ValidationError("Tipo de produto não encontrado.");
  if (await nomeEmUso(params.nome, params.id)) throw new ValidationError("Já existe um tipo de produto com esse nome.");
  if (params.pasta !== atual.pasta) await conferirPasta(params.pasta);

  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, params.id)
    .input("nome", sql.NVarChar(120), params.nome)
    .input("pasta", sql.NVarChar(400), params.pasta)
    .input("ativo", sql.Bit, params.ativo)
    .input("usuario", sql.NVarChar(150), params.usuario)
    .query(`
      UPDATE dbo.portal_consulta_of_tipos
      SET [nome] = @nome, [pasta] = @pasta, [ativo] = @ativo,
          [atualizado_em] = SYSDATETIME(), [atualizado_por] = @usuario
      WHERE [id] = @id;
    `);

  return (await buscarTipoAdmin(params.id))!;
}

export async function excluirTipo(id: string): Promise<void> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM dbo.portal_consulta_of_tipos WHERE [id] = @id;`);
  if (result.rowsAffected[0] === 0) throw new ValidationError("Tipo de produto não encontrado.");
}
