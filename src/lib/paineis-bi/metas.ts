import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import { EMPRESAS_BI } from "@/lib/paineis-bi/definicoes";
import type { MetaBi } from "@/modules/paineis-bi/types/paineis-bi.types";
import type { IntervaloDatas } from "@/modules/paineis-bi/utils/periodo";

/*
 * Metas mensais de faturamento BRUTO por empresa (portal_bi_metas, ver
 * db/schema/0198). A granularidade é o mês: um período conta os meses que
 * ele toca (01/01 a 31/12 = 12 meses; o mês do clique = 1 mês).
 */

const CODIGOS_EMPRESA = new Set(EMPRESAS_BI.map((empresa) => empresa.codigo));

function anoMes(iso: string): number {
  return Number(iso.slice(0, 4)) * 100 + Number(iso.slice(5, 7));
}

function filtroEmpresas(empresas: number[]): string {
  /* Só números da lista fixa entram no SQL (nada vindo do navegador sem validar). */
  const validas = empresas.filter((codigo) => CODIGOS_EMPRESA.has(codigo));
  return validas.length > 0 ? `AND [cod_emp] IN (${validas.join(",")})` : "";
}

/* Soma das metas do período; null = nenhuma meta cadastrada nesse recorte. */
export async function somarMetas(intervalo: IntervaloDatas, empresas: number[]): Promise<number | null> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("inicio", sql.Int, anoMes(intervalo.dtInicio))
    .input("fim", sql.Int, anoMes(intervalo.dtFim))
    .query<{ total: number | null; linhas: number }>(`
      SELECT SUM([valor]) AS [total], COUNT(*) AS [linhas]
      FROM dbo.portal_bi_metas
      WHERE ([ano] * 100 + [mes]) BETWEEN @inicio AND @fim
        ${filtroEmpresas(empresas)};
    `);
  const linha = result.recordset[0];
  return linha && linha.linhas > 0 ? Number(linha.total) : null;
}

/* Meta somada por mês ("2026-03" -> valor), para a linha do gráfico mensal. */
export async function metasPorMes(intervalo: IntervaloDatas, empresas: number[]): Promise<Record<string, number>> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("inicio", sql.Int, anoMes(intervalo.dtInicio))
    .input("fim", sql.Int, anoMes(intervalo.dtFim))
    .query<{ ano: number; mes: number; total: number }>(`
      SELECT [ano], [mes], SUM([valor]) AS [total]
      FROM dbo.portal_bi_metas
      WHERE ([ano] * 100 + [mes]) BETWEEN @inicio AND @fim
        ${filtroEmpresas(empresas)}
      GROUP BY [ano], [mes];
    `);
  return Object.fromEntries(
    result.recordset.map((linha) => [`${linha.ano}-${String(linha.mes).padStart(2, "0")}`, Number(linha.total)])
  );
}

export async function listarMetas(ano: number): Promise<MetaBi[]> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("ano", sql.Int, ano)
    .query<{ ano: number; mes: number; cod_emp: number; valor: number }>(`
      SELECT [ano], [mes], [cod_emp], [valor] FROM dbo.portal_bi_metas WHERE [ano] = @ano;
    `);
  return result.recordset.map((linha) => ({
    ano: linha.ano,
    mes: linha.mes,
    codEmp: linha.cod_emp,
    valor: Number(linha.valor),
  }));
}

/*
 * Grava as metas de um ano de uma vez (a tela manda a grade inteira).
 * Valor null apaga a meta daquele mês/empresa.
 */
export async function salvarMetas(
  ano: number,
  metas: { mes: number; codEmp: number; valor: number | null }[],
  usuarioId: string
): Promise<void> {
  if (!Number.isInteger(ano) || ano < 2015 || ano > 2100) {
    throw new ValidationError("Ano inválido.");
  }
  for (const meta of metas) {
    if (!Number.isInteger(meta.mes) || meta.mes < 1 || meta.mes > 12) throw new ValidationError("Mês inválido.");
    if (!CODIGOS_EMPRESA.has(meta.codEmp)) throw new ValidationError("Empresa inválida.");
    if (meta.valor !== null && (!Number.isFinite(meta.valor) || meta.valor < 0 || meta.valor > 1e13)) {
      throw new ValidationError("Valor de meta inválido.");
    }
  }

  const pool = await getSqlServerPool();
  const transacao = new sql.Transaction(pool);
  await transacao.begin();
  try {
    for (const meta of metas) {
      const request = new sql.Request(transacao)
        .input("ano", sql.Int, ano)
        .input("mes", sql.Int, meta.mes)
        .input("codEmp", sql.Int, meta.codEmp);

      if (meta.valor === null) {
        await request.query(`
          DELETE FROM dbo.portal_bi_metas WHERE [ano] = @ano AND [mes] = @mes AND [cod_emp] = @codEmp;
        `);
        continue;
      }

      await request
        .input("valor", sql.Decimal(18, 2), meta.valor)
        .input("usuarioId", sql.UniqueIdentifier, usuarioId)
        .query(`
          MERGE dbo.portal_bi_metas AS destino
          USING (SELECT @ano AS [ano], @mes AS [mes], @codEmp AS [cod_emp]) AS origem
            ON destino.[ano] = origem.[ano] AND destino.[mes] = origem.[mes] AND destino.[cod_emp] = origem.[cod_emp]
          WHEN MATCHED THEN UPDATE SET
            [valor] = @valor, [atualizado_em] = SYSDATETIME(), [atualizado_por_usuario_id] = @usuarioId
          WHEN NOT MATCHED THEN INSERT ([ano], [mes], [cod_emp], [valor], [atualizado_por_usuario_id])
            VALUES (@ano, @mes, @codEmp, @valor, @usuarioId);
        `);
    }
    await transacao.commit();
  } catch (erro) {
    await transacao.rollback();
    throw erro;
  }
}
