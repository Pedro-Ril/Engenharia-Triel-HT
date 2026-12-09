import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import type { PortalUsuario } from "@/lib/auth/usuarios";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import { EMPRESAS_BI, PAINEIS_BI, buscarDefinicaoPainel } from "@/lib/paineis-bi/definicoes";
import type {
  EmpresasUsuarioBi,
  ExportacaoBi,
  PainelAdmin,
  PainelResumo,
  PermissaoPainelBi,
} from "@/modules/paineis-bi/types/paineis-bi.types";

const CODIGOS_EMPRESA = new Set(EMPRESAS_BI.map((empresa) => empresa.codigo));

/*
 * Painéis BI: estado administrável e permissão (ver db/schema/0197_paineis_bi.sql).
 * A definição de cada painel vem do código (definicoes.ts); aqui só se
 * cruza com ativo/ordem do banco e com quem pode ver.
 *
 * Regra de acesso:
 *  - administrador vê todos, inclusive inativos (para testar antes de liberar);
 *  - os demais veem só painéis ATIVOS em que tenham permissão própria.
 */

interface EstadoPainelRow {
  chave: string;
  ativo: boolean;
  ordem: number;
}

async function buscarEstados(): Promise<Map<string, EstadoPainelRow>> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<EstadoPainelRow>(`
    SELECT [chave], [ativo], [ordem] FROM dbo.portal_bi_paineis;
  `);
  return new Map(result.recordset.map((row) => [row.chave, row]));
}

function resumir(estados: Map<string, EstadoPainelRow>): PainelResumo[] {
  return PAINEIS_BI.map((definicao, indice) => {
    const estado = estados.get(definicao.chave);
    return {
      chave: definicao.chave,
      titulo: definicao.titulo,
      descricao: definicao.descricao,
      area: definicao.area,
      icone: definicao.icone,
      ativo: estado?.ativo ?? false,
      /* Sem linha no banco: na ordem do código, depois dos já ordenados. */
      ordem: estado?.ordem ?? 1000 + indice,
    };
  }).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, "pt-BR"));
}

async function chavesPermitidas(usuarioId: string): Promise<Set<string>> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .query<{ painel_chave: string }>(`
      SELECT [painel_chave] FROM dbo.portal_bi_permissoes WHERE [usuario_id] = @usuarioId;
    `);
  return new Set(result.recordset.map((row) => row.painel_chave));
}

export async function listarPaineisDoUsuario(usuario: PortalUsuario): Promise<PainelResumo[]> {
  const paineis = resumir(await buscarEstados());
  if (usuario.ehAdministrador) return paineis;

  const permitidas = await chavesPermitidas(usuario.id);
  return paineis.filter((painel) => painel.ativo && permitidas.has(painel.chave));
}

/* Chaves dos painéis que o usuário abriu por último (mais recente primeiro), para os atalhos da vitrine. */
export async function listarRecentesDoUsuario(usuarioId: string, limite = 4): Promise<string[]> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .input("limite", sql.Int, limite)
    .query<{ chave: string }>(`
      SELECT TOP (@limite) [painel_chave] AS [chave]
      FROM dbo.portal_bi_acessos
      WHERE [usuario_id] = @usuarioId
      GROUP BY [painel_chave]
      ORDER BY MAX([acessado_em]) DESC;
    `);
  return result.recordset.map((linha) => linha.chave);
}

/* Para a Sidebar: mostra o link só para quem tem algo a ver. */
export async function usuarioTemPaineisBi(usuario: PortalUsuario): Promise<boolean> {
  if (usuario.ehAdministrador) return true;

  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuario.id)
    .query<{ chave: string }>(`
      SELECT p.[painel_chave] AS [chave]
      FROM dbo.portal_bi_permissoes AS p
      INNER JOIN dbo.portal_bi_paineis AS e ON e.[chave] = p.[painel_chave] AND e.[ativo] = 1
      WHERE p.[usuario_id] = @usuarioId;
    `);

  /* A chave precisa existir no código também (painel removido do código não conta). */
  return result.recordset.some((row) => buscarDefinicaoPainel(row.chave) !== null);
}

export async function podeVerPainel(usuario: PortalUsuario, chave: string): Promise<boolean> {
  if (!buscarDefinicaoPainel(chave)) return false;
  if (usuario.ehAdministrador) return true;

  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuario.id)
    .input("chave", sql.VarChar(60), chave)
    .query<{ permitido: number }>(`
      SELECT COUNT(*) AS [permitido]
      FROM dbo.portal_bi_permissoes AS p
      INNER JOIN dbo.portal_bi_paineis AS e ON e.[chave] = p.[painel_chave] AND e.[ativo] = 1
      WHERE p.[usuario_id] = @usuarioId AND p.[painel_chave] = @chave;
    `);
  return (result.recordset[0]?.permitido ?? 0) > 0;
}

export async function buscarPainelResumo(chave: string): Promise<PainelResumo | null> {
  return resumir(await buscarEstados()).find((painel) => painel.chave === chave) ?? null;
}

/* Nunca impede o painel de abrir. */
export async function registrarAcessoPainelSemFalhar(usuarioId: string, chave: string): Promise<void> {
  try {
    const pool = await getSqlServerPool();
    await pool
      .request()
      .input("usuarioId", sql.UniqueIdentifier, usuarioId)
      .input("chave", sql.VarChar(60), chave)
      .query(`
        INSERT INTO dbo.portal_bi_acessos ([painel_chave], [usuario_id]) VALUES (@chave, @usuarioId);
      `);
  } catch (error) {
    console.error("Erro ao registrar acesso ao painel BI:", error);
  }
}

/* ---------------- Administração ---------------- */

export async function listarPaineisAdmin(): Promise<PainelAdmin[]> {
  const pool = await getSqlServerPool();
  const [estados, estatisticas] = await Promise.all([
    buscarEstados(),
    pool.request().query<{
      chave: string;
      usuarios: number;
      acessos30: number;
      ultimo: Date | null;
    }>(`
      SELECT c.[chave],
        (SELECT COUNT(*) FROM dbo.portal_bi_permissoes AS p WHERE p.[painel_chave] = c.[chave]) AS [usuarios],
        (SELECT COUNT(*) FROM dbo.portal_bi_acessos AS a
          WHERE a.[painel_chave] = c.[chave] AND a.[acessado_em] >= DATEADD(DAY, -30, SYSDATETIME())) AS [acessos30],
        (SELECT MAX(a.[acessado_em]) FROM dbo.portal_bi_acessos AS a WHERE a.[painel_chave] = c.[chave]) AS [ultimo]
      FROM (
        SELECT [painel_chave] AS [chave] FROM dbo.portal_bi_permissoes
        UNION SELECT [painel_chave] FROM dbo.portal_bi_acessos
      ) AS c;
    `),
  ]);

  const porChave = new Map(estatisticas.recordset.map((row) => [row.chave, row]));

  return resumir(estados).map((painel) => {
    const estatistica = porChave.get(painel.chave);
    return {
      ...painel,
      usuariosComAcesso: estatistica?.usuarios ?? 0,
      acessos30Dias: estatistica?.acessos30 ?? 0,
      ultimoAcessoEm: estatistica?.ultimo ? new Date(estatistica.ultimo).toISOString() : null,
    };
  });
}

function exigirPainel(chave: string): void {
  if (!buscarDefinicaoPainel(chave)) {
    throw new ValidationError("Painel não encontrado.");
  }
}

export async function atualizarPainel(
  chave: string,
  dados: { ativo?: boolean; ordem?: number },
  usuarioId: string
): Promise<void> {
  exigirPainel(chave);

  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("chave", sql.VarChar(60), chave)
    .input("ativo", sql.Bit, dados.ativo ?? null)
    .input("ordem", sql.Int, dados.ordem ?? null)
    .input("usuarioId", sql.UniqueIdentifier, usuarioId)
    .query(`
      MERGE dbo.portal_bi_paineis AS destino
      USING (SELECT @chave AS [chave]) AS origem ON destino.[chave] = origem.[chave]
      WHEN MATCHED THEN UPDATE SET
        [ativo] = COALESCE(@ativo, destino.[ativo]),
        [ordem] = COALESCE(@ordem, destino.[ordem]),
        [atualizado_em] = SYSDATETIME(),
        [atualizado_por_usuario_id] = @usuarioId
      WHEN NOT MATCHED THEN INSERT ([chave], [ativo], [ordem], [atualizado_por_usuario_id])
        VALUES (@chave, COALESCE(@ativo, 0), COALESCE(@ordem, 0), @usuarioId);
    `);
}

/* Grava a ordem de todos de uma vez (arrastar na tela de admin). */
export async function reordenarPaineis(chaves: string[], usuarioId: string): Promise<void> {
  chaves.forEach(exigirPainel);
  await Promise.all(chaves.map((chave, indice) => atualizarPainel(chave, { ordem: indice }, usuarioId)));
}

const colunasPermissao = `
  CONVERT(VARCHAR(36), p.[id]) AS [id],
  p.[painel_chave] AS [painelChave],
  CONVERT(VARCHAR(36), p.[usuario_id]) AS [usuarioId],
  u.[nome_exibicao] AS [usuarioNome],
  CONVERT(VARCHAR(33), p.[criado_em], 126) AS [criadoEm]
`;

export async function listarPermissoesPaineis(): Promise<PermissaoPainelBi[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<PermissaoPainelBi>(`
    SELECT ${colunasPermissao}
    FROM dbo.portal_bi_permissoes AS p
    INNER JOIN dbo.portal_usuarios AS u ON u.[id] = p.[usuario_id]
    ORDER BY u.[nome_exibicao], p.[painel_chave];
  `);
  return result.recordset;
}

export async function concederPermissaoPainel(params: {
  painelChave: string;
  usuarioId: string;
  concedidoPor: string;
}): Promise<PermissaoPainelBi> {
  exigirPainel(params.painelChave);
  const pool = await getSqlServerPool();

  try {
    const result = await pool
      .request()
      .input("chave", sql.VarChar(60), params.painelChave)
      .input("usuarioId", sql.UniqueIdentifier, params.usuarioId)
      .input("concedidoPor", sql.UniqueIdentifier, params.concedidoPor)
      .query<PermissaoPainelBi>(`
        DECLARE @novo TABLE ([id] UNIQUEIDENTIFIER);
        INSERT INTO dbo.portal_bi_permissoes ([painel_chave], [usuario_id], [concedido_por_usuario_id])
        OUTPUT INSERTED.[id] INTO @novo
        VALUES (@chave, @usuarioId, @concedidoPor);

        SELECT ${colunasPermissao}
        FROM dbo.portal_bi_permissoes AS p
        INNER JOIN dbo.portal_usuarios AS u ON u.[id] = p.[usuario_id]
        WHERE p.[id] = (SELECT TOP 1 [id] FROM @novo);
      `);
    return result.recordset[0];
  } catch (error) {
    if (error instanceof Error && /UQ_bi_permissoes_painel_usuario/i.test(error.message)) {
      throw new ValidationError("Este usuário já vê este painel.");
    }
    if (error instanceof Error && /FK_bi_permissoes_usuario/i.test(error.message)) {
      throw new ValidationError("Usuário informado não existe.");
    }
    throw error;
  }
}

/* ---------------- Empresas por usuário ---------------- */

/*
 * Empresas (cod_emp) que o usuário pode ver em todos os painéis. null =
 * todas (sem restrição cadastrada, ou administrador). Aplicado no servidor
 * em toda consulta ao ERP (ver consulta.ts), não só na tela.
 */
export async function buscarEmpresasPermitidas(usuario: PortalUsuario): Promise<number[] | null> {
  if (usuario.ehAdministrador) return null;

  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("usuarioId", sql.UniqueIdentifier, usuario.id)
    .query<{ cod_emp: number }>(`
      SELECT [cod_emp] FROM dbo.portal_bi_usuarios_empresas WHERE [usuario_id] = @usuarioId;
    `);
  const codigos = result.recordset.map((linha) => linha.cod_emp).filter((codigo) => CODIGOS_EMPRESA.has(codigo));
  return codigos.length > 0 ? codigos : null;
}

export async function listarEmpresasUsuarios(): Promise<EmpresasUsuarioBi[]> {
  const pool = await getSqlServerPool();
  const result = await pool.request().query<{ usuarioId: string; cod_emp: number }>(`
    SELECT CONVERT(VARCHAR(36), [usuario_id]) AS [usuarioId], [cod_emp]
    FROM dbo.portal_bi_usuarios_empresas;
  `);
  const porUsuario = new Map<string, number[]>();
  for (const linha of result.recordset) {
    const chave = linha.usuarioId.toLowerCase();
    porUsuario.set(chave, [...(porUsuario.get(chave) ?? []), linha.cod_emp]);
  }
  return [...porUsuario.entries()].map(([usuarioId, empresas]) => ({ usuarioId, empresas }));
}

/* Substitui a lista do usuário; vazia = sem restrição (vê todas). */
export async function definirEmpresasUsuario(usuarioId: string, empresas: number[]): Promise<void> {
  const unicas = [...new Set(empresas)];
  if (unicas.some((codigo) => !CODIGOS_EMPRESA.has(codigo))) {
    throw new ValidationError("Empresa inválida.");
  }

  const pool = await getSqlServerPool();
  const transacao = new sql.Transaction(pool);
  await transacao.begin();
  try {
    await new sql.Request(transacao)
      .input("usuarioId", sql.UniqueIdentifier, usuarioId)
      .query(`DELETE FROM dbo.portal_bi_usuarios_empresas WHERE [usuario_id] = @usuarioId;`);

    for (const codigo of unicas) {
      await new sql.Request(transacao)
        .input("usuarioId", sql.UniqueIdentifier, usuarioId)
        .input("codEmp", sql.Int, codigo)
        .query(`INSERT INTO dbo.portal_bi_usuarios_empresas ([usuario_id], [cod_emp]) VALUES (@usuarioId, @codEmp);`);
    }
    await transacao.commit();
  } catch (erro) {
    await transacao.rollback();
    if (erro instanceof Error && /FK_bi_usuarios_empresas_usuario/i.test(erro.message)) {
      throw new ValidationError("Usuário informado não existe.");
    }
    throw erro;
  }
}

/* ---------------- Exportações ---------------- */

export async function registrarExportacaoSemFalhar(params: {
  painelChave: string;
  usuarioId: string;
  formato: "pdf" | "excel";
  filtros: string | null;
}): Promise<void> {
  try {
    const pool = await getSqlServerPool();
    await pool
      .request()
      .input("chave", sql.VarChar(60), params.painelChave)
      .input("usuarioId", sql.UniqueIdentifier, params.usuarioId)
      .input("formato", sql.VarChar(10), params.formato)
      .input("filtros", sql.NVarChar(2000), params.filtros?.slice(0, 2000) ?? null)
      .query(`
        INSERT INTO dbo.portal_bi_exportacoes ([painel_chave], [usuario_id], [formato], [filtros])
        VALUES (@chave, @usuarioId, @formato, @filtros);
      `);
  } catch (error) {
    console.error("Erro ao registrar exportação de painel BI:", error);
  }
}

export async function listarExportacoes(limite = 200): Promise<ExportacaoBi[]> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("limite", sql.Int, limite)
    .query<ExportacaoBi>(`
      SELECT TOP (@limite)
        CONVERT(VARCHAR(36), e.[id]) AS [id],
        e.[painel_chave] AS [painelChave],
        u.[nome_exibicao] AS [usuarioNome],
        e.[formato],
        e.[filtros],
        CONVERT(VARCHAR(33), e.[exportado_em], 126) AS [exportadoEm]
      FROM dbo.portal_bi_exportacoes AS e
      INNER JOIN dbo.portal_usuarios AS u ON u.[id] = e.[usuario_id]
      ORDER BY e.[exportado_em] DESC;
    `);
  return result.recordset;
}

export async function revogarPermissaoPainel(id: string): Promise<boolean> {
  const pool = await getSqlServerPool();
  const result = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM dbo.portal_bi_permissoes WHERE [id] = @id;`);
  return (result.rowsAffected[0] ?? 0) > 0;
}
