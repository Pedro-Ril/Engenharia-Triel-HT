import "server-only";

import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import type {
  Ambiente3dx,
  FiltrosLinkable3dx,
  ModoPlugin3dx,
  PaginaLinkable3dx,
  PendenciaLinkable3dx,
  ResumoLinkable3dx,
  SituacaoLinkable3dx,
} from "@/modules/plugins-3dx/types/plugins3dx.types";
import { AMBIENTES_3DX } from "@/modules/plugins-3dx/types/plugins3dx.types";

/*
 * Visualização 3D (plugin linkable-refresh, migração 0190): o plugin mantém a lista de famílias CAD sem linkable ou
 * com linkable desatualizado (portal_3dx_linkable_pendencias) e os totais da varredura completa
 * (portal_3dx_linkable_censo); aqui o Portal só lê, para a aba "Visualização 3D" e a linha na Visão geral.
 */

export const PLUGIN_LINKABLE = "linkable-refresh";
const TAMANHO_PAGINA = 25;
/* Texto que o plugin grava quando o conversor não pega o job no prazo (ver LinkableRefreshModule.check). */
const PREFIXO_CONVERSOR_PARADO = "O conversor não pegou o job";

interface ResumoRow {
  ambiente: Ambiente3dx;
  sem: number;
  defasados: number;
  na_fila: number;
  falhas: number;
  conversor_parado: number;
}

interface ItensRow {
  ambiente: Ambiente3dx;
  job_criado: number;
  linkable_confirmado: number;
  linkable_falhou: number;
  seria_gerado: number;
}

interface CensoRow {
  ambiente: Ambiente3dx;
  iniciado_em: string;
  total: number;
  sem_linkable: number;
  defasados: number;
  familias_pendentes: number;
  duracao_ms: number | null;
}

interface PendenciaRow {
  id: string;
  ambiente: Ambiente3dx;
  familia_nome: string | null;
  revisao: string | null;
  titulo: string | null;
  situacao: SituacaoLinkable3dx;
  configuracoes: number;
  tentativas: number;
  ultimo_job: string | null;
  ultimo_job_status: string | null;
  ultimo_job_em: string | null;
  ultimo_erro: string | null;
  detectado_em: string;
  atualizado_em: string;
  total: number;
}

/* Resumo por ambiente (ambiente null = os dois). */
export async function buscarResumoLinkable(ambiente: Ambiente3dx | null): Promise<ResumoLinkable3dx[]> {
  const pool = await getSqlServerPool();
  const req = () => pool.request().input("ambiente", sql.VarChar(10), ambiente).input("plugin", sql.VarChar(40), PLUGIN_LINKABLE);

  const [modos, pendencias, itens, censo] = await Promise.all([
    req().query<{ ambiente: Ambiente3dx; modo: ModoPlugin3dx }>(`
      SELECT [ambiente], [modo] FROM dbo.portal_3dx_plugins_ambientes
      WHERE [plugin_chave] = @plugin AND (@ambiente IS NULL OR [ambiente] = @ambiente);
    `),
    req()
      .input("parado", sql.NVarChar(100), `${PREFIXO_CONVERSOR_PARADO}%`)
      .query<ResumoRow>(`
        SELECT [ambiente],
          SUM(CASE WHEN [situacao] = 'sem' THEN 1 ELSE 0 END) AS [sem],
          SUM(CASE WHEN [situacao] = 'defasado' THEN 1 ELSE 0 END) AS [defasados],
          SUM(CASE WHEN [situacao] = 'na_fila' THEN 1 ELSE 0 END) AS [na_fila],
          SUM(CASE WHEN [situacao] = 'falhou' THEN 1 ELSE 0 END) AS [falhas],
          SUM(CASE WHEN [situacao] = 'falhou' AND [ultimo_erro] LIKE @parado THEN 1 ELSE 0 END) AS [conversor_parado]
        FROM dbo.portal_3dx_linkable_pendencias
        WHERE @ambiente IS NULL OR [ambiente] = @ambiente
        GROUP BY [ambiente];
      `),
    req().query<ItensRow>(`
      SELECT e.[ambiente],
        SUM(CASE WHEN i.[acao] = 'job_criado' THEN 1 ELSE 0 END) AS [job_criado],
        SUM(CASE WHEN i.[acao] = 'linkable_confirmado' THEN 1 ELSE 0 END) AS [linkable_confirmado],
        SUM(CASE WHEN i.[acao] = 'linkable_falhou' THEN 1 ELSE 0 END) AS [linkable_falhou],
        SUM(CASE WHEN i.[acao] = 'seria_gerado' THEN 1 ELSE 0 END) AS [seria_gerado]
      FROM dbo.portal_3dx_plugins_itens i
      JOIN dbo.portal_3dx_plugins_execucoes e ON e.[id] = i.[execucao_id]
      WHERE e.[plugin_chave] = @plugin AND e.[enfileirado_em] >= DATEADD(DAY, -7, SYSDATETIME())
        AND (@ambiente IS NULL OR e.[ambiente] = @ambiente)
      GROUP BY e.[ambiente];
    `),
    req().query<CensoRow>(`
      SELECT c.[ambiente], CONVERT(VARCHAR(33), c.[iniciado_em], 126) AS [iniciado_em], c.[total], c.[sem_linkable],
        c.[defasados], c.[familias_pendentes], c.[duracao_ms]
      FROM dbo.portal_3dx_linkable_censo c
      WHERE (@ambiente IS NULL OR c.[ambiente] = @ambiente)
        AND c.[iniciado_em] = (SELECT MAX(x.[iniciado_em]) FROM dbo.portal_3dx_linkable_censo x WHERE x.[ambiente] = c.[ambiente]);
    `),
  ]);

  return AMBIENTES_3DX.filter((valor) => ambiente === null || valor === ambiente).map((valor) => {
    const p = pendencias.recordset.find((row) => row.ambiente === valor);
    const i = itens.recordset.find((row) => row.ambiente === valor);
    const c = censo.recordset.find((row) => row.ambiente === valor);
    return {
      ambiente: valor,
      modo: modos.recordset.find((row) => row.ambiente === valor)?.modo ?? null,
      sem: p?.sem ?? 0,
      defasados: p?.defasados ?? 0,
      naFila: p?.na_fila ?? 0,
      falhas: p?.falhas ?? 0,
      conversorParado: p?.conversor_parado ?? 0,
      jobsCriados7d: i?.job_criado ?? 0,
      confirmados7d: i?.linkable_confirmado ?? 0,
      falhas7d: i?.linkable_falhou ?? 0,
      simulados7d: i?.seria_gerado ?? 0,
      censo: c
        ? {
            em: c.iniciado_em,
            total: c.total,
            semLinkable: c.sem_linkable,
            defasados: c.defasados,
            familias: c.familias_pendentes,
            duracaoMs: c.duracao_ms,
          }
        : null,
    };
  });
}

/* Resumo + uma página da lista de pendências. */
export async function listarLinkable(filtros: FiltrosLinkable3dx): Promise<PaginaLinkable3dx> {
  const pool = await getSqlServerPool();
  const pagina = Math.max(1, filtros.pagina);
  const busca = filtros.busca ? `%${filtros.busca.replace(/[[%_]/g, "[$&]")}%` : null;

  const [resumo, lista] = await Promise.all([
    buscarResumoLinkable(filtros.ambiente),
    pool
      .request()
      .input("ambiente", sql.VarChar(10), filtros.ambiente)
      .input("situacao", sql.VarChar(20), filtros.situacao)
      .input("busca", sql.NVarChar(210), busca)
      .input("pular", sql.Int, (pagina - 1) * TAMANHO_PAGINA)
      .input("tamanho", sql.Int, TAMANHO_PAGINA)
      .query<PendenciaRow>(`
        SELECT CONVERT(VARCHAR(36), [id]) AS [id], [ambiente], [familia_nome], [revisao], [titulo], [situacao],
          [configuracoes], [tentativas], [ultimo_job], [ultimo_job_status],
          CONVERT(VARCHAR(33), [ultimo_job_em], 126) AS [ultimo_job_em], [ultimo_erro],
          CONVERT(VARCHAR(33), [detectado_em], 126) AS [detectado_em],
          CONVERT(VARCHAR(33), [atualizado_em], 126) AS [atualizado_em],
          COUNT(*) OVER () AS [total]
        FROM dbo.portal_3dx_linkable_pendencias
        WHERE (@ambiente IS NULL OR [ambiente] = @ambiente)
          AND (@situacao IS NULL OR [situacao] = @situacao)
          AND (@busca IS NULL OR [familia_nome] LIKE @busca OR [titulo] LIKE @busca OR [ultimo_job] LIKE @busca)
        ORDER BY CASE [situacao] WHEN 'falhou' THEN 0 WHEN 'na_fila' THEN 1 ELSE 2 END, [detectado_em]
        OFFSET @pular ROWS FETCH NEXT @tamanho ROWS ONLY;
      `),
  ]);

  const pendencias: PendenciaLinkable3dx[] = lista.recordset.map((row) => ({
    id: row.id.toLowerCase(),
    ambiente: row.ambiente,
    familiaNome: row.familia_nome ?? "—",
    revisao: row.revisao,
    titulo: row.titulo,
    situacao: row.situacao,
    configuracoes: row.configuracoes,
    tentativas: row.tentativas,
    ultimoJob: row.ultimo_job,
    ultimoJobStatus: row.ultimo_job_status,
    ultimoJobEm: row.ultimo_job_em,
    ultimoErro: row.ultimo_erro,
    detectadoEm: row.detectado_em,
    atualizadoEm: row.atualizado_em,
  }));

  return {
    resumo,
    pendencias,
    total: lista.recordset[0]?.total ?? 0,
    pagina,
    tamanhoPagina: TAMANHO_PAGINA,
  };
}
