import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { getSqlServerPool, sql } from "@/lib/database/sql-server";

export interface BuscaTerminalFabrica {
  id: string;
  codigoBuscado: string;
  encontrado: boolean;
  buscadoEm: string;
  usuarioNome: string | null;
  ipOrigem: string | null;
  /* Nome do aparelho da TV que tem hoje esse IP (ex.: TERMINALVE02). */
  terminalNome: string | null;
}

/*
 * O terminal de fábrica é público (sem login) — não passa por
 * requireModuloAccess, então nunca cai no histórico de acesso
 * por módulo normal. Este é um contador separado, só para as
 * buscas feitas ali. `usuarioId` é opcional: a maioria das
 * buscas é anônima, mas se a pessoa já estiver logada no
 * navegador do terminal, a busca fica nomeada. `ipOrigem` (só
 * IPv4, já normalizado por quem chama — ver extrairIpOrigem em
 * ./login-historico.ts) ajuda a identificar o terminal físico
 * quando não há usuário logado.
 */
export async function registrarBuscaTerminalFabrica(params: {
  usuarioId: string | null;
  codigoBuscado: string;
  encontrado: boolean;
  ipOrigem: string | null;
}): Promise<void> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("usuarioId", sql.UniqueIdentifier, params.usuarioId);
  request.input("codigoBuscado", sql.NVarChar(60), params.codigoBuscado);
  request.input("encontrado", sql.Bit, params.encontrado);
  request.input("ipOrigem", sql.VarChar(64), params.ipOrigem);

  await request.query(`
    INSERT INTO dbo.portal_terminal_fabrica_buscas
      ([usuario_id], [codigo_buscado], [encontrado], [ip_origem])
    VALUES
      (@usuarioId, @codigoBuscado, @encontrado, @ipOrigem);
  `);
}

/* ------------------------------------------------------------------ filtros */

/* Valores especiais dos filtros (espelhados em adminPermissoes.types.ts). */
export const ORIGEM_SEM_IP = "sem-origem";
export const USUARIO_ANONIMO = "anonimo";

export interface FiltrosBuscasTerminalFabrica {
  /* yyyy-mm-dd, inclusivos. */
  de: string | null;
  ate: string | null;
  /* IPs (múltipla escolha; ORIGEM_SEM_IP = buscas sem IP registrado). Vazio = todas. */
  origens: string[];
  /* ids de usuário (múltipla escolha; USUARIO_ANONIMO = buscas sem login). Vazio = todos. */
  usuarios: string[];
}

const PADRAO_DATA = /^\d{4}-\d{2}-\d{2}$/;
const PADRAO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* IPv4 ou IPv6 (o que extrairIpOrigem grava cabe aqui). */
const PADRAO_IP = /^[0-9a-f.:]{2,64}$/i;
/* Teto de valores por filtro (cada um vira um parâmetro do SQL). */
const MAXIMO_VALORES_FILTRO = 100;

function dataValida(valor: string | null, campo: string): string | null {
  if (!valor) return null;
  const data = new Date(`${valor}T00:00:00`);
  if (!PADRAO_DATA.test(valor) || Number.isNaN(data.getTime())) {
    throw new ValidationError(`A data "${campo}" é inválida.`);
  }
  return valor;
}

/* Lê e valida os filtros da query string (mesmos nomes na lista e no relatório). */
export function lerFiltrosBuscas(params: URLSearchParams): FiltrosBuscasTerminalFabrica {
  const de = dataValida(params.get("de"), "de");
  const ate = dataValida(params.get("ate"), "até");
  if (de && ate && de > ate) {
    throw new ValidationError('A data "de" não pode ser depois da data "até".');
  }

  /* Múltipla escolha: o parâmetro se repete (?origem=a&origem=b). */
  const origens = [...new Set(params.getAll("origem").filter(Boolean))];
  if (origens.length > MAXIMO_VALORES_FILTRO) {
    throw new ValidationError(`Escolha no máximo ${MAXIMO_VALORES_FILTRO} origens.`);
  }
  if (origens.some((origem) => origem !== ORIGEM_SEM_IP && !PADRAO_IP.test(origem))) {
    throw new ValidationError("Uma das origens informadas é inválida.");
  }

  const usuarios = [...new Set(params.getAll("usuario").filter(Boolean).map((u) => u.toLowerCase()))];
  if (usuarios.length > MAXIMO_VALORES_FILTRO) {
    throw new ValidationError(`Escolha no máximo ${MAXIMO_VALORES_FILTRO} usuários.`);
  }
  if (usuarios.some((usuario) => usuario !== USUARIO_ANONIMO && !PADRAO_UUID.test(usuario))) {
    throw new ValidationError("Um dos usuários informados é inválido.");
  }

  return { de, ate, origens, usuarios };
}

/*
 * WHERE dos filtros (tabela com alias "b"). Período sempre por parâmetro;
 * cada origem/usuário marcado vira um parâmetro próprio (@o0, @o1... /
 * @u0, @u1...) -- o SQL só tem nomes de parâmetro, nunca valor do usuário.
 */
function montarWhere(filtros: FiltrosBuscasTerminalFabrica): string {
  const partes = [
    "(@de IS NULL OR b.[buscado_em] >= @de)",
    "(@ate IS NULL OR b.[buscado_em] < DATEADD(DAY, 1, @ate))",
  ];

  if (filtros.origens.length > 0) {
    const ips = filtros.origens.filter((o) => o !== ORIGEM_SEM_IP);
    const condicoes = [];
    if (ips.length > 0) condicoes.push(`b.[ip_origem] IN (${ips.map((_, i) => `@o${i}`).join(", ")})`);
    if (filtros.origens.includes(ORIGEM_SEM_IP)) condicoes.push("b.[ip_origem] IS NULL");
    partes.push(`(${condicoes.join(" OR ")})`);
  }

  if (filtros.usuarios.length > 0) {
    const ids = filtros.usuarios.filter((u) => u !== USUARIO_ANONIMO);
    const condicoes = [];
    if (ids.length > 0) condicoes.push(`b.[usuario_id] IN (${ids.map((_, i) => `@u${i}`).join(", ")})`);
    if (filtros.usuarios.includes(USUARIO_ANONIMO)) condicoes.push("b.[usuario_id] IS NULL");
    partes.push(`(${condicoes.join(" OR ")})`);
  }

  return partes.join("\n  AND ");
}

/* Nome do aparelho da TV que está hoje com o IP da busca (o primeiro, se dois dividirem o IP). */
const APLICAR_TERMINAL = `
  OUTER APPLY (
    SELECT TOP (1) t.[nome]
    FROM dbo.portal_tv_terminais AS t
    WHERE t.[agente_ip] = b.[ip_origem] AND t.[nome] IS NOT NULL
    ORDER BY t.[nome]
  ) AS term
`;

async function novaRequisicao(filtros: FiltrosBuscasTerminalFabrica) {
  const pool = await getSqlServerPool();
  const request = pool.request();
  request.input("de", sql.Date, filtros.de);
  request.input("ate", sql.Date, filtros.ate);
  filtros.origens
    .filter((o) => o !== ORIGEM_SEM_IP)
    .forEach((ip, i) => request.input(`o${i}`, sql.VarChar(64), ip));
  filtros.usuarios
    .filter((u) => u !== USUARIO_ANONIMO)
    .forEach((id, i) => request.input(`u${i}`, sql.UniqueIdentifier, id));
  return request;
}

type LinhaBusca = {
  id: string;
  codigo_buscado: string;
  encontrado: boolean;
  buscado_em: string;
  usuario_nome: string | null;
  ip_origem: string | null;
  terminal_nome: string | null;
};

const COLUNAS_BUSCA = `
  CONVERT(VARCHAR(36), b.[id]) AS [id],
  b.[codigo_buscado],
  CAST(b.[encontrado] AS BIT) AS [encontrado],
  CONVERT(VARCHAR(33), b.[buscado_em], 126) AS [buscado_em],
  u.[nome_exibicao] AS [usuario_nome],
  b.[ip_origem],
  term.[nome] AS [terminal_nome]
`;

function mapearBusca(row: LinhaBusca): BuscaTerminalFabrica {
  return {
    id: row.id,
    codigoBuscado: row.codigo_buscado,
    encontrado: row.encontrado,
    buscadoEm: row.buscado_em,
    usuarioNome: row.usuario_nome,
    ipOrigem: row.ip_origem,
    terminalNome: row.terminal_nome,
  };
}

/* ------------------------------------------------------------------- lista */

export async function listarBuscasTerminalFabrica(params: {
  pagina: number;
  porPagina: number;
  filtros: FiltrosBuscasTerminalFabrica;
}): Promise<{ itens: BuscaTerminalFabrica[]; total: number }> {
  const requestItens = await novaRequisicao(params.filtros);
  requestItens.input("offset", sql.Int, (params.pagina - 1) * params.porPagina);
  requestItens.input("porPagina", sql.Int, params.porPagina);

  const requestTotal = await novaRequisicao(params.filtros);
  const where = montarWhere(params.filtros);

  const [resultItens, resultTotal] = await Promise.all([
    requestItens.query<LinhaBusca>(`
      SELECT ${COLUNAS_BUSCA}
      FROM dbo.portal_terminal_fabrica_buscas AS b
      LEFT JOIN dbo.portal_usuarios AS u ON u.[id] = b.[usuario_id]
      ${APLICAR_TERMINAL}
      WHERE ${where}
      ORDER BY b.[buscado_em] DESC
      OFFSET @offset ROWS FETCH NEXT @porPagina ROWS ONLY;
    `),
    requestTotal.query<{ total: number }>(`
      SELECT COUNT(*) AS [total]
      FROM dbo.portal_terminal_fabrica_buscas AS b
      WHERE ${where};
    `),
  ]);

  return {
    itens: resultItens.recordset.map(mapearBusca),
    total: resultTotal.recordset[0]?.total ?? 0,
  };
}

export interface ResumoBuscasTerminalFabrica {
  totalBuscas: number;
  buscasHoje: number;
  naoEncontrados: number;
}

/* Os cards seguem os filtros: "hoje" é hoje dentro do que está filtrado. */
export async function getResumoBuscasTerminalFabrica(
  filtros: FiltrosBuscasTerminalFabrica
): Promise<ResumoBuscasTerminalFabrica> {
  const request = await novaRequisicao(filtros);
  const where = montarWhere(filtros);

  const result = await request.query<{
    total_buscas: number;
    buscas_hoje: number | null;
    nao_encontrados: number | null;
  }>(`
    SELECT
      COUNT(*) AS [total_buscas],
      SUM(CASE WHEN CAST(b.[buscado_em] AS DATE) = CAST(SYSDATETIME() AS DATE) THEN 1 ELSE 0 END) AS [buscas_hoje],
      SUM(CASE WHEN b.[encontrado] = 0 THEN 1 ELSE 0 END) AS [nao_encontrados]
    FROM dbo.portal_terminal_fabrica_buscas AS b
    WHERE ${where};
  `);

  const row = result.recordset[0];

  return {
    totalBuscas: row?.total_buscas ?? 0,
    buscasHoje: row?.buscas_hoje ?? 0,
    naoEncontrados: row?.nao_encontrados ?? 0,
  };
}

/* ------------------------------------------------------- opções dos filtros */

export interface OpcaoOrigemBuscas {
  /* IP, ou null para as buscas sem IP. */
  ip: string | null;
  terminalNome: string | null;
  buscas: number;
}

export interface OpcaoUsuarioBuscas {
  /* null = anônimo. */
  usuarioId: string | null;
  nome: string | null;
  buscas: number;
}

export interface OpcoesFiltroBuscas {
  origens: OpcaoOrigemBuscas[];
  usuarios: OpcaoUsuarioBuscas[];
}

/* Só o que já apareceu nas buscas (com a contagem), para os dropdowns da tela. */
export async function listarOpcoesFiltroBuscas(): Promise<OpcoesFiltroBuscas> {
  const pool = await getSqlServerPool();

  const [origens, usuarios] = await Promise.all([
    pool.request().query<{ ip_origem: string | null; terminal_nome: string | null; buscas: number }>(`
      SELECT b.[ip_origem], MAX(term.[nome]) AS [terminal_nome], COUNT(*) AS [buscas]
      FROM dbo.portal_terminal_fabrica_buscas AS b
      ${APLICAR_TERMINAL}
      GROUP BY b.[ip_origem]
      ORDER BY COUNT(*) DESC;
    `),
    pool.request().query<{ usuario_id: string | null; nome: string | null; buscas: number }>(`
      SELECT
        CONVERT(VARCHAR(36), b.[usuario_id]) AS [usuario_id],
        MAX(u.[nome_exibicao]) AS [nome],
        COUNT(*) AS [buscas]
      FROM dbo.portal_terminal_fabrica_buscas AS b
      LEFT JOIN dbo.portal_usuarios AS u ON u.[id] = b.[usuario_id]
      GROUP BY b.[usuario_id]
      ORDER BY COUNT(*) DESC;
    `),
  ]);

  return {
    origens: origens.recordset.map((row) => ({
      ip: row.ip_origem,
      terminalNome: row.terminal_nome,
      buscas: row.buscas,
    })),
    usuarios: usuarios.recordset.map((row) => ({
      usuarioId: row.usuario_id ? row.usuario_id.toLowerCase() : null,
      nome: row.nome,
      buscas: row.buscas,
    })),
  };
}

/* ---------------------------------------------------------------- relatório */

/* Teto do detalhe busca a busca (só a planilha usa); os agrupamentos contam tudo. */
export const LIMITE_DETALHE_RELATORIO = 10000;
const TOP_CODIGOS = 20;

export interface RelatorioBuscasTerminalFabrica {
  resumo: {
    totalBuscas: number;
    encontrados: number;
    naoEncontrados: number;
    codigosDistintos: number;
    usuariosIdentificados: number;
    buscasAnonimas: number;
    origens: number;
    primeiraBusca: string | null;
    ultimaBusca: string | null;
  };
  porOrigem: {
    ip: string | null;
    terminalNome: string | null;
    buscas: number;
    naoEncontrados: number;
    ultimaBusca: string;
  }[];
  porUsuario: {
    nome: string | null;
    buscas: number;
    naoEncontrados: number;
    ultimaBusca: string;
  }[];
  porDia: { dia: string; buscas: number; naoEncontrados: number }[];
  maisBuscados: { codigo: string; buscas: number; naoEncontrados: number; ultimaBusca: string }[];
  codigosNaoEncontrados: { codigo: string; buscas: number; ultimaBusca: string }[];
  detalhe: BuscaTerminalFabrica[];
}

/*
 * Relatório gerencial: os agrupamentos são feitos no banco, sobre TODAS
 * as buscas do filtro (não só a página da tela). O detalhe vem junto
 * para a aba da planilha, até LIMITE_DETALHE_RELATORIO linhas.
 */
export async function gerarRelatorioBuscasTerminalFabrica(
  filtros: FiltrosBuscasTerminalFabrica
): Promise<RelatorioBuscasTerminalFabrica> {
  const consultas = await Promise.all(
    Array.from({ length: 7 }, () => novaRequisicao(filtros))
  );
  const [rResumo, rOrigem, rUsuario, rDia, rMais, rNao, rDetalhe] = consultas;
  rMais.input("top", sql.Int, TOP_CODIGOS);
  rDetalhe.input("limite", sql.Int, LIMITE_DETALHE_RELATORIO);

  const where = montarWhere(filtros);
  const DE_FILTRADO = `FROM dbo.portal_terminal_fabrica_buscas AS b WHERE ${where}`;
  const NAO_ENCONTRADOS = "SUM(CASE WHEN b.[encontrado] = 0 THEN 1 ELSE 0 END)";
  const ULTIMA = "CONVERT(VARCHAR(33), MAX(b.[buscado_em]), 126)";

  const [resumo, porOrigem, porUsuario, porDia, maisBuscados, naoEncontrados, detalhe] = await Promise.all([
    rResumo.query<{
      total_buscas: number;
      nao_encontrados: number | null;
      codigos_distintos: number;
      usuarios_identificados: number;
      buscas_anonimas: number | null;
      origens: number;
      primeira_busca: string | null;
      ultima_busca: string | null;
    }>(`
      SELECT
        COUNT(*) AS [total_buscas],
        ${NAO_ENCONTRADOS} AS [nao_encontrados],
        COUNT(DISTINCT b.[codigo_buscado]) AS [codigos_distintos],
        COUNT(DISTINCT b.[usuario_id]) AS [usuarios_identificados],
        SUM(CASE WHEN b.[usuario_id] IS NULL THEN 1 ELSE 0 END) AS [buscas_anonimas],
        COUNT(DISTINCT ISNULL(b.[ip_origem], '${ORIGEM_SEM_IP}')) AS [origens],
        CONVERT(VARCHAR(33), MIN(b.[buscado_em]), 126) AS [primeira_busca],
        ${ULTIMA} AS [ultima_busca]
      ${DE_FILTRADO};
    `),
    rOrigem.query<{
      ip_origem: string | null;
      terminal_nome: string | null;
      buscas: number;
      nao_encontrados: number;
      ultima_busca: string;
    }>(`
      SELECT b.[ip_origem], MAX(term.[nome]) AS [terminal_nome], COUNT(*) AS [buscas],
        ${NAO_ENCONTRADOS} AS [nao_encontrados], ${ULTIMA} AS [ultima_busca]
      FROM dbo.portal_terminal_fabrica_buscas AS b
      ${APLICAR_TERMINAL}
      WHERE ${where}
      GROUP BY b.[ip_origem]
      ORDER BY COUNT(*) DESC;
    `),
    rUsuario.query<{ nome: string | null; buscas: number; nao_encontrados: number; ultima_busca: string }>(`
      SELECT MAX(u.[nome_exibicao]) AS [nome], COUNT(*) AS [buscas],
        ${NAO_ENCONTRADOS} AS [nao_encontrados], ${ULTIMA} AS [ultima_busca]
      FROM dbo.portal_terminal_fabrica_buscas AS b
      LEFT JOIN dbo.portal_usuarios AS u ON u.[id] = b.[usuario_id]
      WHERE ${where}
      GROUP BY b.[usuario_id]
      ORDER BY COUNT(*) DESC;
    `),
    rDia.query<{ dia: string; buscas: number; nao_encontrados: number }>(`
      SELECT CONVERT(VARCHAR(10), CAST(b.[buscado_em] AS DATE), 23) AS [dia], COUNT(*) AS [buscas],
        ${NAO_ENCONTRADOS} AS [nao_encontrados]
      ${DE_FILTRADO}
      GROUP BY CAST(b.[buscado_em] AS DATE)
      ORDER BY CAST(b.[buscado_em] AS DATE);
    `),
    rMais.query<{ codigo: string; buscas: number; nao_encontrados: number; ultima_busca: string }>(`
      SELECT TOP (@top) b.[codigo_buscado] AS [codigo], COUNT(*) AS [buscas],
        ${NAO_ENCONTRADOS} AS [nao_encontrados], ${ULTIMA} AS [ultima_busca]
      ${DE_FILTRADO}
      GROUP BY b.[codigo_buscado]
      ORDER BY COUNT(*) DESC, MAX(b.[buscado_em]) DESC;
    `),
    rNao.query<{ codigo: string; buscas: number; ultima_busca: string }>(`
      SELECT b.[codigo_buscado] AS [codigo], COUNT(*) AS [buscas], ${ULTIMA} AS [ultima_busca]
      ${DE_FILTRADO} AND b.[encontrado] = 0
      GROUP BY b.[codigo_buscado]
      ORDER BY COUNT(*) DESC, MAX(b.[buscado_em]) DESC;
    `),
    rDetalhe.query<LinhaBusca>(`
      SELECT TOP (@limite) ${COLUNAS_BUSCA}
      FROM dbo.portal_terminal_fabrica_buscas AS b
      LEFT JOIN dbo.portal_usuarios AS u ON u.[id] = b.[usuario_id]
      ${APLICAR_TERMINAL}
      WHERE ${where}
      ORDER BY b.[buscado_em] DESC;
    `),
  ]);

  const r = resumo.recordset[0];
  const total = r?.total_buscas ?? 0;
  const nao = r?.nao_encontrados ?? 0;

  return {
    resumo: {
      totalBuscas: total,
      encontrados: total - nao,
      naoEncontrados: nao,
      codigosDistintos: r?.codigos_distintos ?? 0,
      usuariosIdentificados: r?.usuarios_identificados ?? 0,
      buscasAnonimas: r?.buscas_anonimas ?? 0,
      origens: total > 0 ? (r?.origens ?? 0) : 0,
      primeiraBusca: r?.primeira_busca ?? null,
      ultimaBusca: r?.ultima_busca ?? null,
    },
    porOrigem: porOrigem.recordset.map((row) => ({
      ip: row.ip_origem,
      terminalNome: row.terminal_nome,
      buscas: row.buscas,
      naoEncontrados: row.nao_encontrados,
      ultimaBusca: row.ultima_busca,
    })),
    porUsuario: porUsuario.recordset.map((row) => ({
      nome: row.nome,
      buscas: row.buscas,
      naoEncontrados: row.nao_encontrados,
      ultimaBusca: row.ultima_busca,
    })),
    porDia: porDia.recordset.map((row) => ({
      dia: row.dia,
      buscas: row.buscas,
      naoEncontrados: row.nao_encontrados,
    })),
    maisBuscados: maisBuscados.recordset.map((row) => ({
      codigo: row.codigo,
      buscas: row.buscas,
      naoEncontrados: row.nao_encontrados,
      ultimaBusca: row.ultima_busca,
    })),
    codigosNaoEncontrados: naoEncontrados.recordset.map((row) => ({
      codigo: row.codigo,
      buscas: row.buscas,
      ultimaBusca: row.ultima_busca,
    })),
    detalhe: detalhe.recordset.map(mapearBusca),
  };
}
