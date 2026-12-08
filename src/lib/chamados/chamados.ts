import "server-only";

import { getSqlServerPool, sql } from "@/lib/database/sql-server";
import { ValidationError } from "@/lib/auth/errors";

import { limparHtmlMensagem } from "./mensagem-html";

export type StatusChamado =
  | "aberto"
  | "em_andamento"
  | "pausado"
  | "aguardando_confirmacao"
  | "resolvido"
  | "fechado";

/* Limite da observação da pausa/retomada (coluna NVARCHAR(1000)). */
export const LIMITE_OBSERVACAO_PAUSA = 1000;

/* Texto da pausa no histórico/e-mail: com motivo cadastrado, "Motivo - observação". */
export function descreverObservacaoPausa(motivoPausaNome: string | null, observacao: string): string {
  return motivoPausaNome ? `${motivoPausaNome} - ${observacao}` : observacao;
}

/*
 * Minutos que o chamado `c` passou pausado (pausas encerradas + a aberta até
 * agora). Entra depois do FROM/JOINs e antes do WHERE; use
 * `pausa.[minutos]` (nunca NULL) para descontar do tempo do chamado.
 */
export const SQL_TEMPO_PAUSADO = `
  OUTER APPLY (
    SELECT ISNULL(SUM(CAST(DATEDIFF(SECOND, p.[pausado_em], ISNULL(p.[retomado_em], SYSDATETIME())) AS BIGINT)), 0) / 60 AS [minutos]
    FROM dbo.portal_chamados_pausas AS p
    WHERE p.[chamado_id] = c.[id]
  ) AS pausa
`;
export type PrioridadeChamado = "baixa" | "media" | "alta" | "urgente";
export type AutorTipoMensagem = "solicitante" | "atendente" | "sistema";
/* 'texto' = texto puro (mensagens antigas e de sistema); 'html' = HTML já limpo (ver mensagem-html.ts). */
export type FormatoMensagem = "texto" | "html";

export const TAMANHO_MAXIMO_ANEXO_BYTES = 10 * 1024 * 1024;
export const MAXIMO_ANEXOS_POR_MENSAGEM = 5;

export interface SetorChamado {
  id: string;
  nome: string;
}

/*
 * Versão enxuta (id + nome) dos setores habilitados para
 * chamados — só os que um admin marcou como "aceita chamados"
 * em Administração → Chamados (ver
 * src/lib/chamados/atendentes.ts) aparecem aqui. Evita importar
 * src/lib/auth/admin.ts (CRUD completo de setores, pensado para
 * a tela de administração) numa página pública.
 */
export async function listarSetoresParaChamado(): Promise<SetorChamado[]> {
  const pool = await getSqlServerPool();

  const result = await pool.request().query<SetorChamado>(`
    SELECT CONVERT(VARCHAR(36), [id]) AS [id], [nome]
    FROM dbo.portal_setores
    WHERE [ativo] = 1 AND [aceita_chamados] = 1
    ORDER BY [nome];
  `);

  return result.recordset;
}

/*
 * Escopo de setor das listas de opções de filtro (fila e dashboard):
 * null = administrador, sem restrição; lista = só chamados dos setores
 * que a pessoa atende -- senão o filtro mostraria empresas/unidades/
 * departamentos que só aparecem em chamados de outro setor.
 */
function aplicarEscopoSetores(
  request: InstanceType<typeof sql.Request>,
  setorIds: string[] | null,
  coluna: string
): string {
  if (setorIds === null) return "";
  if (setorIds.length === 0) return " AND 1 = 0";

  const parametros = setorIds.map((id, indice) => {
    request.input(`escopoSetor${indice}`, sql.UniqueIdentifier, id);
    return `@escopoSetor${indice}`;
  });

  return ` AND ${coluna} IN (${parametros.join(", ")})`;
}

/* Setores (ou itens com setorId) dentro do escopo de quem atende -- null = administrador, todos. */
export function filtrarPorSetoresAtendidos<T>(
  itens: T[],
  setorIds: string[] | null,
  setorDe: (item: T) => string
): T[] {
  if (setorIds === null) return itens;

  const permitidos = new Set(setorIds.map((id) => id.toLowerCase()));
  return itens.filter((item) => permitidos.has(setorDe(item).toLowerCase()));
}

/*
 * O chamado guarda o CÓDIGO da empresa (foto do "Código de empresa" do
 * usuário). Para exibir, o nome vem de portal_empresas pelo mesmo
 * casamento de buscarEmpresaPorCodigo (trim + sem diferenciar
 * maiúsculas); código sem empresa cadastrada continua aparecendo como
 * código. Usar em OUTER APPLY com o alias `c` do chamado.
 */
export const SQL_EMPRESA_DO_CHAMADO = `
  OUTER APPLY (
    SELECT TOP 1 emp.[nome]
    FROM dbo.portal_empresas AS emp
    WHERE LOWER(LTRIM(RTRIM(emp.[codigo]))) = LOWER(LTRIM(RTRIM(c.[empresa])))
    ORDER BY emp.[ativa] DESC
  ) AS empresaCadastro
`;

export interface OpcaoEmpresaFiltro {
  /* Valor do filtro (o que está gravado no chamado). */
  codigo: string;
  /* Nome cadastrado em Administração → Empresas; sem cadastro, o próprio código. */
  nome: string;
}

/*
 * Empresas distintas já usadas em algum chamado — para os filtros de
 * "Empresa" na fila de atendimento e no dashboard (ver
 * src/lib/chamados/dashboard.ts). Lida do próprio portal_chamados (não de
 * portal_usuarios) para só mostrar empresas que realmente têm chamados,
 * evitando um filtro cheio de opções sem nenhum resultado.
 */
export async function listarEmpresasComChamados(
  setorIds: string[] | null
): Promise<OpcaoEmpresaFiltro[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  const escopo = aplicarEscopoSetores(request, setorIds, "c.[setor_id]");

  const result = await request.query<{ empresa: string; nome: string | null }>(`
    SELECT DISTINCT c.[empresa], empresaCadastro.[nome]
    FROM dbo.portal_chamados AS c
    ${SQL_EMPRESA_DO_CHAMADO}
    WHERE c.[empresa] IS NOT NULL AND c.[empresa] <> ''${escopo};
  `);

  return result.recordset
    .map((row) => ({ codigo: row.empresa, nome: row.nome ?? row.empresa }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/*
 * Mesma ideia de listarEmpresasComChamados, mas para o
 * departamento do solicitante — foto do grupo "GRUPO X" do AD no
 * momento da abertura (ver src/lib/auth/ldap.ts,
 * extrairDepartamentoDoMemberOf), usada nos relatórios de
 * chamados por setor de origem.
 */
export async function listarDepartamentosComChamados(
  setorIds: string[] | null
): Promise<string[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  const escopo = aplicarEscopoSetores(request, setorIds, "[setor_id]");

  const result = await request.query<{ solicitante_departamento: string }>(`
    SELECT DISTINCT [solicitante_departamento]
    FROM dbo.portal_chamados
    WHERE [solicitante_departamento] IS NOT NULL AND [solicitante_departamento] <> ''${escopo}
    ORDER BY [solicitante_departamento];
  `);

  return result.recordset.map((row) => row.solicitante_departamento);
}

export interface OpcaoAtendenteFiltro {
  id: string;
  nome: string;
}

/*
 * Quem já foi atendente (responsável ou adicional) de algum chamado do
 * escopo -- para o filtro "Atendente" da fila. Sai do histórico dos
 * chamados, não do cadastro de atendentes: assim entram administradores
 * que atenderam e quem já deixou de ser atendente mas ainda tem chamado.
 */
export async function listarAtendentesComChamados(
  setorIds: string[] | null
): Promise<OpcaoAtendenteFiltro[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  const escopo = aplicarEscopoSetores(request, setorIds, "c.[setor_id]");

  const result = await request.query<OpcaoAtendenteFiltro>(`
    SELECT CONVERT(VARCHAR(36), u.[id]) AS [id], u.[nome_exibicao] AS [nome]
    FROM dbo.portal_usuarios AS u
    WHERE u.[id] IN (
      SELECT c.[atendente_usuario_id]
      FROM dbo.portal_chamados AS c
      WHERE c.[atendente_usuario_id] IS NOT NULL${escopo}
      UNION
      SELECT aa.[usuario_id]
      FROM dbo.portal_chamados_atendentes_adicionais AS aa
      INNER JOIN dbo.portal_chamados AS c ON c.[id] = aa.[chamado_id]
      WHERE 1 = 1${escopo}
    )
    ORDER BY u.[nome_exibicao];
  `);

  return result.recordset;
}

export interface OpcaoUnidadeFiltro {
  id: string;
  rotulo: string;
}

/*
 * Unidades que já aparecem em algum chamado -- para os filtros de
 * "Unidade" (fila e dashboard), mesma ideia de listarEmpresasComChamados.
 * Rótulo com o nome atual da unidade; se duas empresas tiverem unidade
 * com o mesmo nome, entra o código da empresa para diferenciar.
 */
export async function listarUnidadesComChamados(
  setorIds: string[] | null
): Promise<OpcaoUnidadeFiltro[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();
  const escopo = aplicarEscopoSetores(request, setorIds, "c.[setor_id]");

  const result = await request.query<{ id: string; nome: string; empresa_codigo: string | null }>(`
    SELECT
      CONVERT(VARCHAR(36), u.[id]) AS [id],
      u.[nome],
      e.[codigo] AS [empresa_codigo]
    FROM dbo.portal_empresas_unidades AS u
    INNER JOIN dbo.portal_empresas AS e ON e.[id] = u.[empresa_id]
    WHERE EXISTS (SELECT 1 FROM dbo.portal_chamados AS c WHERE c.[unidade_id] = u.[id]${escopo})
    ORDER BY u.[nome];
  `);

  return rotularUnidades(result.recordset);
}

/* Nome da unidade; repetido entre empresas -> "Nome (empresa X)". */
export function rotularUnidades<T extends { id: string; nome: string; empresa_codigo: string | null }>(
  linhas: T[]
): OpcaoUnidadeFiltro[] {
  const contagem = new Map<string, number>();
  for (const linha of linhas) {
    const chave = linha.nome.toLowerCase();
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }

  return linhas.map((linha) => ({
    id: linha.id,
    rotulo:
      (contagem.get(linha.nome.toLowerCase()) ?? 0) > 1 && linha.empresa_codigo
        ? `${linha.nome} (empresa ${linha.empresa_codigo})`
        : linha.nome,
  }));
}

export interface ChamadoAnexo {
  id: string;
  nomeArquivo: string;
  tipoMime: string;
  tamanhoBytes: number;
  criadoEm: string;
}

export interface ChamadoMensagem {
  id: string;
  autorNome: string;
  autorTipo: AutorTipoMensagem;
  interno: boolean;
  texto: string;
  formato: FormatoMensagem;
  criadoEm: string;
  anexos: ChamadoAnexo[];
}

export interface ChamadoResumo {
  id: string;
  numero: number;
  setorId: string;
  setorNome: string;
  titulo: string;
  status: StatusChamado;
  /* Pausado com motivo cadastrado: o nome do motivo, que aparece no lugar de "Pausado". */
  motivoPausa: string | null;
  /* Pausa em aberto (só em chamado pausado) -- vai no tooltip do selo de status. */
  pausaAtual: PausaAtualResumo | null;
  prioridade: PrioridadeChamado;
  solicitanteNome: string;
  atendenteNome: string | null;
  empresa: string | null;
  /* Unidade da empresa (ver src/lib/empresas/unidades.ts) -- id para filtro, nome como estava na abertura. */
  unidadeId: string | null;
  unidade: string | null;
  solicitanteDepartamento: string | null;
  categoriaId: string | null;
  categoriaNome: string | null;
  publico: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface PausaAtualResumo {
  /* "Motivo - observação" com motivo cadastrado; só a observação sem. */
  observacao: string;
  pausadoPorNome: string;
  pausadoEm: string;
}

export interface Chamado extends ChamadoResumo {
  solicitanteUsuarioId: string | null;
  solicitanteContato: string | null;
  atendenteUsuarioId: string | null;
  resolvidoEm: string | null;
  fechadoEm: string | null;
  dataPrevistaConclusao: string | null;
  /* Nº de patrimônio do equipamento, informado (opcionalmente) na abertura. */
  patrimonio: string | null;
  /* Descrição do bem no ERP quando o patrimônio foi informado (foto do momento; null = não achou). */
  patrimonioDescricao: string | null;
  /* Quem de fato abriu, quando diferente do solicitante (delegação/"abrir em nome de") -- null no caso de sempre (abriu para si mesmo). */
  criadoPorUsuarioId: string | null;
  criadoPorNome: string | null;
  /* Nome cadastrado da empresa do chamado (Administração → Empresas); sem cadastro, o próprio código. */
  empresaNome: string | null;
  mensagens: ChamadoMensagem[];
  /* Pausas do chamado, da mais antiga para a mais nova (a aberta, se houver, por último). */
  pausas: ChamadoPausa[];
  /* Atendentes que o responsável incluiu para trabalhar junto (o responsável não entra aqui). */
  atendentesAdicionais: AtendenteAdicionalChamado[];
}

export interface AtendenteAdicionalChamado {
  usuarioId: string;
  nome: string;
  email: string | null;
}

export interface ChamadoPausa {
  id: string;
  pausadoEm: string;
  pausadoPorNome: string;
  /* Nome do motivo cadastrado (foto do momento da pausa); null = pausa só com observação. */
  motivoPausaNome: string | null;
  /* Texto completo: "Motivo - observação" com motivo, só a observação sem. */
  motivo: string;
  retomadoEm: string | null;
  retomadoPorNome: string | null;
  observacaoRetomada: string | null;
  /* Até a retomada; pausa ainda aberta conta até agora. */
  minutos: number;
}

export interface NovoAnexo {
  /* Só para prints colados no texto: o id já vem definido porque o HTML da mensagem aponta para ele (ver mensagem-html.ts). */
  id?: string;
  nomeArquivo: string;
  tipoMime: string;
  tamanhoBytes: number;
  conteudo: Buffer;
}

const colunasChamado = `
  CONVERT(VARCHAR(36), c.[id]) AS [id],
  c.[numero],
  CONVERT(VARCHAR(36), c.[setor_id]) AS [setor_id],
  s.[nome] AS [setor_nome],
  c.[titulo],
  c.[status],
  pausaAberta.[motivo_pausa_nome] AS [motivo_pausa],
  pausaAberta.[motivo] AS [pausa_observacao],
  pausaAberta.[pausado_por_nome] AS [pausa_por_nome],
  CONVERT(VARCHAR(33), pausaAberta.[pausado_em], 126) AS [pausa_em],
  c.[prioridade],
  c.[solicitante_usuario_id],
  c.[solicitante_nome],
  c.[solicitante_contato],
  CONVERT(VARCHAR(36), c.[atendente_usuario_id]) AS [atendente_usuario_id],
  atendente.[nome_exibicao] AS [atendente_nome],
  c.[empresa],
  CONVERT(VARCHAR(36), c.[unidade_id]) AS [unidade_id],
  c.[unidade],
  c.[solicitante_departamento],
  CONVERT(VARCHAR(36), c.[categoria_id]) AS [categoria_id],
  categoria.[nome] AS [categoria_nome],
  CAST(c.[publico] AS BIT) AS [publico],
  CONVERT(VARCHAR(33), c.[criado_em], 126) AS [criado_em],
  CONVERT(VARCHAR(33), c.[atualizado_em], 126) AS [atualizado_em],
  CONVERT(VARCHAR(33), c.[resolvido_em], 126) AS [resolvido_em],
  CONVERT(VARCHAR(33), c.[fechado_em], 126) AS [fechado_em],
  CONVERT(VARCHAR(10), c.[data_prevista_conclusao], 126) AS [data_prevista_conclusao],
  c.[patrimonio],
  c.[patrimonio_descricao],
  CONVERT(VARCHAR(36), c.[criado_por_usuario_id]) AS [criado_por_usuario_id],
  criadoPor.[nome_exibicao] AS [criado_por_nome]
`;

const juncoesChamado = `
  FROM dbo.portal_chamados AS c
  INNER JOIN dbo.portal_setores AS s ON s.[id] = c.[setor_id]
  LEFT JOIN dbo.portal_usuarios AS solicitante ON solicitante.[id] = c.[solicitante_usuario_id]
  LEFT JOIN dbo.portal_usuarios AS atendente ON atendente.[id] = c.[atendente_usuario_id]
  LEFT JOIN dbo.portal_chamados_categorias AS categoria ON categoria.[id] = c.[categoria_id]
  LEFT JOIN dbo.portal_usuarios AS criadoPor ON criadoPor.[id] = c.[criado_por_usuario_id]
  /* Pausa em aberto (só em chamado pausado): motivo para o selo, observação para o tooltip. */
  OUTER APPLY (
    SELECT TOP (1) pa.[motivo_pausa_nome], pa.[motivo], pa.[pausado_por_nome], pa.[pausado_em]
    FROM dbo.portal_chamados_pausas AS pa
    WHERE c.[status] = 'pausado' AND pa.[chamado_id] = c.[id] AND pa.[retomado_em] IS NULL
  ) AS pausaAberta
`;

interface ChamadoRow {
  id: string;
  numero: number;
  setor_id: string;
  setor_nome: string;
  titulo: string;
  status: string;
  motivo_pausa: string | null;
  pausa_observacao: string | null;
  pausa_por_nome: string | null;
  pausa_em: string | null;
  prioridade: string;
  solicitante_usuario_id: string | null;
  solicitante_nome: string | null;
  solicitante_contato: string | null;
  atendente_usuario_id: string | null;
  atendente_nome: string | null;
  empresa: string | null;
  unidade_id: string | null;
  unidade: string | null;
  solicitante_departamento: string | null;
  categoria_id: string | null;
  categoria_nome: string | null;
  publico: boolean;
  criado_em: string;
  atualizado_em: string;
  resolvido_em: string | null;
  fechado_em: string | null;
  data_prevista_conclusao: string | null;
  patrimonio: string | null;
  patrimonio_descricao: string | null;
  criado_por_usuario_id: string | null;
  criado_por_nome: string | null;
  /* Só na busca do chamado (buscarChamadoPorNumero). */
  empresa_nome?: string | null;
}

function mapChamadoRow(row: ChamadoRow): Chamado {
  return {
    id: row.id,
    numero: row.numero,
    setorId: row.setor_id,
    setorNome: row.setor_nome,
    titulo: row.titulo,
    status: row.status as StatusChamado,
    motivoPausa: row.motivo_pausa,
    pausaAtual:
      row.pausa_em && row.pausa_observacao !== null
        ? {
            observacao: descreverObservacaoPausa(row.motivo_pausa, row.pausa_observacao),
            pausadoPorNome: row.pausa_por_nome ?? "",
            pausadoEm: row.pausa_em,
          }
        : null,
    prioridade: row.prioridade as PrioridadeChamado,
    solicitanteNome: row.solicitante_nome ?? "",
    solicitanteUsuarioId: row.solicitante_usuario_id,
    solicitanteContato: row.solicitante_contato,
    atendenteUsuarioId: row.atendente_usuario_id,
    atendenteNome: row.atendente_nome,
    empresa: row.empresa,
    empresaNome: row.empresa_nome ?? row.empresa,
    unidadeId: row.unidade_id,
    unidade: row.unidade,
    solicitanteDepartamento: row.solicitante_departamento,
    categoriaId: row.categoria_id,
    categoriaNome: row.categoria_nome,
    publico: row.publico,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
    resolvidoEm: row.resolvido_em,
    fechadoEm: row.fechado_em,
    dataPrevistaConclusao: row.data_prevista_conclusao,
    patrimonio: row.patrimonio,
    patrimonioDescricao: row.patrimonio_descricao,
    criadoPorUsuarioId: row.criado_por_usuario_id,
    criadoPorNome: row.criado_por_nome,
    mensagens: [],
    pausas: [],
    atendentesAdicionais: [],
  };
}

async function inserirAnexos(
  transaction: InstanceType<typeof sql.Transaction>,
  mensagemId: string,
  anexos: NovoAnexo[]
): Promise<string[]> {
  const idsGerados: string[] = [];

  for (const anexo of anexos) {
    const request = new sql.Request(transaction);

    request.input("id", sql.UniqueIdentifier, anexo.id ?? null);
    request.input("mensagemId", sql.UniqueIdentifier, mensagemId);
    request.input("nomeArquivo", sql.NVarChar(260), anexo.nomeArquivo);
    request.input("tipoMime", sql.NVarChar(150), anexo.tipoMime);
    request.input("tamanhoBytes", sql.Int, anexo.tamanhoBytes);
    request.input("conteudo", sql.VarBinary(sql.MAX), anexo.conteudo);

    const result = await request.query<{ id: string }>(`
      INSERT INTO dbo.portal_chamados_anexos
        ([id], [mensagem_id], [nome_arquivo], [tipo_mime], [tamanho_bytes], [conteudo])
      OUTPUT CONVERT(VARCHAR(36), INSERTED.[id]) AS [id]
      VALUES (ISNULL(@id, NEWID()), @mensagemId, @nomeArquivo, @tipoMime, @tamanhoBytes, @conteudo);
    `);

    idsGerados.push(result.recordset[0].id);
  }

  return idsGerados;
}

export interface CriarChamadoParams {
  setorId: string;
  /* Obrigatório na abertura (ver src/app/api/chamados/route.ts) — null só é aceito para não quebrar chamados antigos, nunca gerado por uma abertura nova. */
  categoriaId: string | null;
  /* Percepção de quem abre o chamado — o atendente pode ajustar depois (ver atualizarPrioridade). */
  prioridade: PrioridadeChamado;
  titulo: string;
  descricao: string;
  descricaoFormato: FormatoMensagem;
  solicitanteUsuarioId: string | null;
  solicitanteNome: string;
  solicitanteContato: string | null;
  /* Foto do codigoEmpresa do usuário no momento da abertura — null se anônimo ou sem empresa cadastrada. */
  empresa: string | null;
  /* Unidade conferida em resolverUnidadeParaChamado -- null se a empresa não tem unidade (ou anônimo). */
  unidade: { id: string; nome: string } | null;
  /* Foto do departamento (grupo "GRUPO X" do AD) do usuário no momento da abertura — null se anônimo ou sem grupo de setor. */
  solicitanteDepartamento: string | null;
  /* Nº de patrimônio do equipamento -- opcional, texto livre (ver 0183_chamados_patrimonio.sql). */
  patrimonio: string | null;
  /* Descrição do bem no ERP (ver bens-erp.ts) -- null se não achou ou sem patrimônio. */
  patrimonioDescricao?: string | null;
  ipOrigem: string | null;
  anexos: NovoAnexo[];
  /* Quem de fato abriu, só quando diferente do solicitante (abertura delegada por um atendente/admin) — null no caso de sempre. */
  criadoPorUsuarioId: string | null;
}

export async function criarChamado(
  params: CriarChamadoParams
): Promise<{ id: string; numero: number }> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);

  await transaction.begin();

  try {
    const insertChamado = new sql.Request(transaction);

    insertChamado.input("setorId", sql.UniqueIdentifier, params.setorId);
    insertChamado.input("categoriaId", sql.UniqueIdentifier, params.categoriaId);
    insertChamado.input("prioridade", sql.VarChar(10), params.prioridade);
    insertChamado.input("titulo", sql.NVarChar(200), params.titulo);
    insertChamado.input(
      "solicitanteUsuarioId",
      sql.UniqueIdentifier,
      params.solicitanteUsuarioId
    );
    insertChamado.input("solicitanteNome", sql.NVarChar(200), params.solicitanteNome);
    insertChamado.input(
      "solicitanteContato",
      sql.NVarChar(200),
      params.solicitanteContato
    );
    insertChamado.input("empresa", sql.NVarChar(30), params.empresa);
    insertChamado.input("unidadeId", sql.UniqueIdentifier, params.unidade?.id ?? null);
    insertChamado.input("unidade", sql.NVarChar(100), params.unidade?.nome ?? null);
    insertChamado.input(
      "solicitanteDepartamento",
      sql.NVarChar(200),
      params.solicitanteDepartamento
    );
    insertChamado.input("patrimonio", sql.NVarChar(50), params.patrimonio);
    insertChamado.input("patrimonioDescricao", sql.NVarChar(1000), params.patrimonioDescricao ?? null);
    insertChamado.input("ipOrigem", sql.VarChar(64), params.ipOrigem);
    insertChamado.input("criadoPorUsuarioId", sql.UniqueIdentifier, params.criadoPorUsuarioId);

    let chamadoResult;

    try {
      chamadoResult = await insertChamado.query<{ id: string; numero: number }>(`
        INSERT INTO dbo.portal_chamados
          ([setor_id], [categoria_id], [prioridade], [titulo], [solicitante_usuario_id], [solicitante_nome], [solicitante_contato], [empresa], [unidade_id], [unidade], [solicitante_departamento], [patrimonio], [patrimonio_descricao], [ip_origem], [criado_por_usuario_id])
        OUTPUT
          CONVERT(VARCHAR(36), INSERTED.[id]) AS [id],
          INSERTED.[numero] AS [numero]
        VALUES (@setorId, @categoriaId, @prioridade, @titulo, @solicitanteUsuarioId, @solicitanteNome, @solicitanteContato, @empresa, @unidadeId, @unidade, @solicitanteDepartamento, @patrimonio, @patrimonioDescricao, @ipOrigem, @criadoPorUsuarioId);
      `);
    } catch (error) {
      if (error instanceof Error && /FK_portal_chamados_setor/i.test(error.message)) {
        throw new ValidationError("O setor selecionado não existe.");
      }
      if (error instanceof Error && /FK_portal_chamados_categoria/i.test(error.message)) {
        throw new ValidationError("A categoria selecionada não existe.");
      }
      throw error;
    }

    const { id: chamadoId, numero } = chamadoResult.recordset[0];

    const insertMensagem = new sql.Request(transaction);
    insertMensagem.input("chamadoId", sql.UniqueIdentifier, chamadoId);
    insertMensagem.input(
      "autorUsuarioId",
      sql.UniqueIdentifier,
      params.solicitanteUsuarioId
    );
    insertMensagem.input("autorNome", sql.NVarChar(200), params.solicitanteNome);
    insertMensagem.input("texto", sql.NVarChar(sql.MAX), params.descricao);
    insertMensagem.input("formato", sql.VarChar(10), params.descricaoFormato);

    const mensagemResult = await insertMensagem.query<{ id: string }>(`
      INSERT INTO dbo.portal_chamados_mensagens
        ([chamado_id], [autor_usuario_id], [autor_nome], [autor_tipo], [texto], [formato])
      OUTPUT CONVERT(VARCHAR(36), INSERTED.[id]) AS [id]
      VALUES (@chamadoId, @autorUsuarioId, @autorNome, 'solicitante', @texto, @formato);
    `);

    await inserirAnexos(transaction, mensagemResult.recordset[0].id, params.anexos);

    await transaction.commit();

    return { id: chamadoId, numero };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function carregarMensagens(chamadoId: string): Promise<ChamadoMensagem[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);

  const mensagensResult = await request.query<{
    id: string;
    autor_nome: string;
    autor_tipo: string;
    interno: boolean;
    texto: string;
    formato: string;
    criado_em: string;
  }>(`
    SELECT
      CONVERT(VARCHAR(36), [id]) AS [id],
      [autor_nome],
      [autor_tipo],
      CAST([interno] AS BIT) AS [interno],
      [texto],
      [formato],
      CONVERT(VARCHAR(33), [criado_em], 126) AS [criado_em]
    FROM dbo.portal_chamados_mensagens
    WHERE [chamado_id] = @chamadoId
    ORDER BY [criado_em];
  `);

  const mensagemIds = mensagensResult.recordset.map((row) => row.id);
  const anexosPorMensagem = new Map<string, ChamadoAnexo[]>();

  if (mensagemIds.length > 0) {
    const anexosRequest = pool.request();
    const parametros = mensagemIds.map((id, indice) => {
      anexosRequest.input(`mensagemId${indice}`, sql.UniqueIdentifier, id);
      return `@mensagemId${indice}`;
    });

    const anexosResult = await anexosRequest.query<{
      mensagem_id: string;
      id: string;
      nome_arquivo: string;
      tipo_mime: string;
      tamanho_bytes: number;
      criado_em: string;
    }>(`
      SELECT
        CONVERT(VARCHAR(36), [mensagem_id]) AS [mensagem_id],
        CONVERT(VARCHAR(36), [id]) AS [id],
        [nome_arquivo],
        [tipo_mime],
        [tamanho_bytes],
        CONVERT(VARCHAR(33), [criado_em], 126) AS [criado_em]
      FROM dbo.portal_chamados_anexos
      WHERE [mensagem_id] IN (${parametros.join(", ")});
    `);

    for (const row of anexosResult.recordset) {
      const lista = anexosPorMensagem.get(row.mensagem_id) ?? [];
      lista.push({
        id: row.id,
        nomeArquivo: row.nome_arquivo,
        tipoMime: row.tipo_mime,
        tamanhoBytes: row.tamanho_bytes,
        criadoEm: row.criado_em,
      });
      anexosPorMensagem.set(row.mensagem_id, lista);
    }
  }

  return mensagensResult.recordset.map((row) => ({
    id: row.id,
    autorNome: row.autor_nome,
    autorTipo: row.autor_tipo as AutorTipoMensagem,
    interno: row.interno,
    /* Limpa de novo na leitura: a tela renderiza esse HTML direto (ver mensagem-html.ts). */
    texto: row.formato === "html" ? limparHtmlMensagem(row.texto) : row.texto,
    formato: row.formato === "html" ? "html" : "texto",
    criadoEm: row.criado_em,
    anexos: anexosPorMensagem.get(row.id) ?? [],
  }));
}

export async function buscarChamadoPorNumero(numero: number): Promise<Chamado | null> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("numero", sql.Int, numero);

  /* `empresa` continua sendo o código (filtra as unidades); `empresa_nome` é para exibir. */
  const result = await request.query<ChamadoRow>(`
    SELECT ${colunasChamado},
      COALESCE(empresaCadastro.[nome], NULLIF(c.[empresa], '')) AS [empresa_nome]
    ${juncoesChamado}
    ${SQL_EMPRESA_DO_CHAMADO}
    WHERE c.[numero] = @numero;
  `);

  const row = result.recordset[0];
  if (!row) return null;

  const chamado = mapChamadoRow(row);
  [chamado.mensagens, chamado.pausas, chamado.atendentesAdicionais] = await Promise.all([
    carregarMensagens(chamado.id),
    carregarPausas(chamado.id),
    listarAtendentesAdicionais(chamado.id),
  ]);

  return chamado;
}

export async function listarAtendentesAdicionais(chamadoId: string): Promise<AtendenteAdicionalChamado[]> {
  const pool = await getSqlServerPool();

  const result = await pool
    .request()
    .input("chamadoId", sql.UniqueIdentifier, chamadoId)
    .query<{ usuario_id: string; nome: string; email: string | null }>(`
      SELECT
        CONVERT(VARCHAR(36), a.[usuario_id]) AS [usuario_id],
        u.[nome_exibicao] AS [nome],
        u.[email]
      FROM dbo.portal_chamados_atendentes_adicionais AS a
      INNER JOIN dbo.portal_usuarios AS u ON u.[id] = a.[usuario_id]
      INNER JOIN dbo.portal_chamados AS c ON c.[id] = a.[chamado_id]
      WHERE a.[chamado_id] = @chamadoId
        /* Quem é o responsável agora não aparece de novo como adicional. */
        AND (c.[atendente_usuario_id] IS NULL OR a.[usuario_id] <> c.[atendente_usuario_id])
      ORDER BY a.[adicionado_em];
    `);

  return result.recordset.map((row) => ({ usuarioId: row.usuario_id, nome: row.nome, email: row.email }));
}

/*
 * Inclui um atendente adicional (quem pode e quem é elegível é checado na
 * rota). false = já estava incluído ou é o próprio responsável. A inclusão
 * fica registrada na conversa como mensagem de sistema.
 */
export async function adicionarAtendenteAdicional(params: {
  chamadoId: string;
  usuarioId: string;
  usuarioNome: string;
  autorUsuarioId: string;
  autorNome: string;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("usuarioId", sql.UniqueIdentifier, params.usuarioId);
    request.input("autorUsuarioId", sql.UniqueIdentifier, params.autorUsuarioId);

    const result = await request.query(`
      INSERT INTO dbo.portal_chamados_atendentes_adicionais ([chamado_id], [usuario_id], [adicionado_por_usuario_id])
      SELECT @chamadoId, @usuarioId, @autorUsuarioId
      WHERE NOT EXISTS (
        SELECT 1 FROM dbo.portal_chamados_atendentes_adicionais
        WHERE [chamado_id] = @chamadoId AND [usuario_id] = @usuarioId
      )
      AND NOT EXISTS (
        SELECT 1 FROM dbo.portal_chamados
        WHERE [id] = @chamadoId AND [atendente_usuario_id] = @usuarioId
      );
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      await registrarMensagemSistema(
        transaction,
        params.chamadoId,
        `${params.autorNome} incluiu ${params.usuarioNome} como atendente do chamado.`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

export async function removerAtendenteAdicional(params: {
  chamadoId: string;
  usuarioId: string;
  usuarioNome: string;
  autorNome: string;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("usuarioId", sql.UniqueIdentifier, params.usuarioId);

    const result = await request.query(`
      DELETE FROM dbo.portal_chamados_atendentes_adicionais
      WHERE [chamado_id] = @chamadoId AND [usuario_id] = @usuarioId;
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      await registrarMensagemSistema(
        transaction,
        params.chamadoId,
        `${params.autorNome} removeu ${params.usuarioNome} dos atendentes do chamado.`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function carregarPausas(chamadoId: string): Promise<ChamadoPausa[]> {
  const pool = await getSqlServerPool();

  const result = await pool
    .request()
    .input("chamadoId", sql.UniqueIdentifier, chamadoId)
    .query<{
      id: string;
      pausado_em: string;
      pausado_por_nome: string;
      motivo_pausa_nome: string | null;
      motivo: string;
      retomado_em: string | null;
      retomado_por_nome: string | null;
      observacao_retomada: string | null;
      minutos: number;
    }>(`
      SELECT
        CONVERT(VARCHAR(36), [id]) AS [id],
        CONVERT(VARCHAR(33), [pausado_em], 126) AS [pausado_em],
        [pausado_por_nome],
        [motivo_pausa_nome],
        [motivo],
        CONVERT(VARCHAR(33), [retomado_em], 126) AS [retomado_em],
        [retomado_por_nome],
        [observacao_retomada],
        CAST(DATEDIFF(SECOND, [pausado_em], ISNULL([retomado_em], SYSDATETIME())) / 60 AS INT) AS [minutos]
      FROM dbo.portal_chamados_pausas
      WHERE [chamado_id] = @chamadoId
      ORDER BY [pausado_em];
    `);

  return result.recordset.map((row) => ({
    id: row.id,
    pausadoEm: row.pausado_em,
    pausadoPorNome: row.pausado_por_nome,
    motivoPausaNome: row.motivo_pausa_nome,
    motivo: descreverObservacaoPausa(row.motivo_pausa_nome, row.motivo),
    retomadoEm: row.retomado_em,
    retomadoPorNome: row.retomado_por_nome,
    observacaoRetomada: row.observacao_retomada,
    minutos: Math.max(0, row.minutos),
  }));
}

export interface ContextoAcessoAnexo {
  chamadoId: string;
  setorId: string;
  solicitanteUsuarioId: string | null;
  solicitanteNome: string;
  mensagemInterna: boolean;
}

/*
 * Usado só para checar acesso antes de servir o download (ver
 * src/app/api/chamados/anexos/[id]/route.ts) — não traz o
 * `conteudo` (blob), que só é buscado depois da checagem passar.
 */
export async function buscarContextoAnexo(
  anexoId: string
): Promise<ContextoAcessoAnexo | null> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("anexoId", sql.UniqueIdentifier, anexoId);

  const result = await request.query<{
    chamado_id: string;
    setor_id: string;
    solicitante_usuario_id: string | null;
    solicitante_nome: string;
    interno: boolean;
  }>(`
    SELECT
      CONVERT(VARCHAR(36), c.[id]) AS [chamado_id],
      CONVERT(VARCHAR(36), c.[setor_id]) AS [setor_id],
      CONVERT(VARCHAR(36), c.[solicitante_usuario_id]) AS [solicitante_usuario_id],
      c.[solicitante_nome],
      CAST(m.[interno] AS BIT) AS [interno]
    FROM dbo.portal_chamados_anexos AS an
    INNER JOIN dbo.portal_chamados_mensagens AS m ON m.[id] = an.[mensagem_id]
    INNER JOIN dbo.portal_chamados AS c ON c.[id] = m.[chamado_id]
    WHERE an.[id] = @anexoId;
  `);

  const row = result.recordset[0];
  if (!row) return null;

  return {
    chamadoId: row.chamado_id,
    setorId: row.setor_id,
    solicitanteUsuarioId: row.solicitante_usuario_id,
    solicitanteNome: row.solicitante_nome,
    mensagemInterna: row.interno,
  };
}

export async function buscarAnexoConteudo(anexoId: string): Promise<{
  nomeArquivo: string;
  tipoMime: string;
  conteudo: Buffer;
} | null> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("anexoId", sql.UniqueIdentifier, anexoId);

  const result = await request.query<{
    nome_arquivo: string;
    tipo_mime: string;
    conteudo: Buffer;
  }>(`
    SELECT [nome_arquivo], [tipo_mime], [conteudo]
    FROM dbo.portal_chamados_anexos
    WHERE [id] = @anexoId;
  `);

  const row = result.recordset[0];
  if (!row) return null;

  return { nomeArquivo: row.nome_arquivo, tipoMime: row.tipo_mime, conteudo: row.conteudo };
}

export async function listarChamadosDoUsuario(
  usuarioId: string
): Promise<ChamadoResumo[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("usuarioId", sql.UniqueIdentifier, usuarioId);

  const result = await request.query<ChamadoRow>(`
    SELECT ${colunasChamado}
    ${juncoesChamado}
    WHERE c.[solicitante_usuario_id] = @usuarioId
    ORDER BY c.[criado_em] DESC;
  `);

  return result.recordset.map(mapChamadoRow);
}

/* Chamados em que o usuário foi adicionado como cópia (ver adicionarUsuarioCopia) -- não é o solicitante, mas acompanha e recebe as iterações por e-mail. */
export async function listarChamadosEmCopia(usuarioId: string): Promise<ChamadoResumo[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("usuarioId", sql.UniqueIdentifier, usuarioId);

  const result = await request.query<ChamadoRow>(`
    SELECT ${colunasChamado}
    ${juncoesChamado}
    INNER JOIN dbo.portal_chamados_copia AS copia ON copia.[chamado_id] = c.[id]
    WHERE copia.[usuario_id] = @usuarioId
    ORDER BY c.[criado_em] DESC;
  `);

  return result.recordset.map(mapChamadoRow);
}

export interface UsuarioCopiaChamado {
  usuarioId: string;
  nome: string;
  email: string | null;
}

export async function listarCopiaDoChamado(chamadoId: string): Promise<UsuarioCopiaChamado[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);

  const result = await request.query<{ usuario_id: string; nome_exibicao: string; email: string | null }>(`
    SELECT
      CONVERT(VARCHAR(36), u.[id]) AS [usuario_id],
      u.[nome_exibicao],
      u.[email]
    FROM dbo.portal_chamados_copia AS copia
    INNER JOIN dbo.portal_usuarios AS u ON u.[id] = copia.[usuario_id]
    WHERE copia.[chamado_id] = @chamadoId
    ORDER BY u.[nome_exibicao];
  `);

  return result.recordset.map((row) => ({
    usuarioId: row.usuario_id,
    nome: row.nome_exibicao,
    email: row.email,
  }));
}

/* Lança ValidationError (via FK do UNIQUE constraint) se o usuário já estiver em cópia -- ver UQ_chamados_copia na migração 0092. */
export async function adicionarUsuarioCopia(
  chamadoId: string,
  usuarioId: string,
  adicionadoPorUsuarioId: string
): Promise<void> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("usuarioId", sql.UniqueIdentifier, usuarioId);
  request.input("adicionadoPorUsuarioId", sql.UniqueIdentifier, adicionadoPorUsuarioId);

  try {
    await request.query(`
      INSERT INTO dbo.portal_chamados_copia ([chamado_id], [usuario_id], [adicionado_por_usuario_id])
      VALUES (@chamadoId, @usuarioId, @adicionadoPorUsuarioId);
    `);
  } catch (error) {
    if (error instanceof Error && /UQ_chamados_copia/i.test(error.message)) {
      throw new ValidationError("Este usuário já está em cópia neste chamado.");
    }
    throw error;
  }
}

export async function removerUsuarioCopia(chamadoId: string, usuarioId: string): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("usuarioId", sql.UniqueIdentifier, usuarioId);

  const result = await request.query(`
    DELETE FROM dbo.portal_chamados_copia
    WHERE [chamado_id] = @chamadoId AND [usuario_id] = @usuarioId;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

export interface FiltrosFila {
  /* null = sem restrição de setor (admin vê tudo) — controla ACESSO, não é o filtro escolhido na tela. */
  setorIds: string[] | null;
  /* Setor escolhido no filtro da tela — sempre aplicado por cima da restrição de acesso acima. */
  setorId?: string;
  empresa?: string;
  unidadeId?: string;
  departamento?: string;
  categoriaId?: string;
  /* Id do usuário (responsável OU adicional) ou "sem" para chamados ainda sem atendente. */
  atendente?: string;
  status?: StatusChamado;
  prioridade?: PrioridadeChamado;
  busca?: string;
  pagina: number;
  porPagina: number;
  /* Quem está pedindo a fila — usado só pra calcular temInteracaoNova (ver abaixo), nunca pra restringir o resultado. */
  usuarioAtualId: string;
}

export interface ChamadoResumoFila extends ChamadoResumo {
  /*
   * true quando existe pelo menos uma mensagem de outra pessoa (não do
   * próprio usuarioAtualId — inclui mensagens de sistema, que têm
   * autor_usuario_id NULL) criada depois da última vez que
   * usuarioAtualId abriu este chamado (ver
   * registrarVisualizacaoChamadoSemFalhar/portal_chamados_visualizacoes).
   * Nunca visto ainda = qualquer mensagem de outra pessoa já conta.
   * Só calculado aqui (fila de atendimento) — as demais listagens
   * (listarChamadosDoUsuario, listarChamadosEmCopia, pesquisarChamados)
   * continuam devolvendo só ChamadoResumo, sem esse campo.
   */
  temInteracaoNova: boolean;
  /* Nomes dos atendentes adicionais (fila mostra "Responsável +N" com a lista no tooltip). */
  atendentesAdicionaisNomes: string[];
  /* Colunas opcionais da fila (o atendente escolhe quais mostrar). */
  patrimonio: string | null;
  patrimonioDescricao: string | null;
  dataPrevistaConclusao: string | null;
  solicitanteContato: string | null;
}

interface ChamadoFilaRow extends ChamadoRow {
  tem_interacao_nova: boolean;
  /* Nomes separados por quebra de linha (STRING_AGG), na ordem em que foram incluídos. */
  atendentes_adicionais: string | null;
}

function mapChamadoFilaRow(row: ChamadoFilaRow): ChamadoResumoFila {
  return {
    ...mapChamadoRow(row),
    temInteracaoNova: row.tem_interacao_nova,
    atendentesAdicionaisNomes: row.atendentes_adicionais ? row.atendentes_adicionais.split("\n") : [],
  };
}

export async function listarFilaAtendimento(
  filtros: FiltrosFila
): Promise<{ itens: ChamadoResumoFila[]; total: number }> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  const condicoes: string[] = [];

  if (filtros.setorIds !== null) {
    if (filtros.setorIds.length === 0) {
      return { itens: [], total: 0 };
    }

    const parametros = filtros.setorIds.map((id, indice) => {
      request.input(`setorId${indice}`, sql.UniqueIdentifier, id);
      return `@setorId${indice}`;
    });

    condicoes.push(`c.[setor_id] IN (${parametros.join(", ")})`);
  }

  if (filtros.setorId) {
    request.input("setorIdFiltro", sql.UniqueIdentifier, filtros.setorId);
    condicoes.push(`c.[setor_id] = @setorIdFiltro`);
  }

  if (filtros.empresa) {
    request.input("empresaFiltro", sql.NVarChar(30), filtros.empresa);
    condicoes.push(`c.[empresa] = @empresaFiltro`);
  }

  if (filtros.unidadeId) {
    request.input("unidadeIdFiltro", sql.UniqueIdentifier, filtros.unidadeId);
    condicoes.push(`c.[unidade_id] = @unidadeIdFiltro`);
  }

  if (filtros.departamento) {
    request.input("departamentoFiltro", sql.NVarChar(200), filtros.departamento);
    condicoes.push(`c.[solicitante_departamento] = @departamentoFiltro`);
  }

  if (filtros.categoriaId) {
    request.input("categoriaIdFiltro", sql.UniqueIdentifier, filtros.categoriaId);
    condicoes.push(`c.[categoria_id] = @categoriaIdFiltro`);
  }

  if (filtros.atendente === "sem") {
    condicoes.push(`c.[atendente_usuario_id] IS NULL`);
  } else if (filtros.atendente) {
    request.input("atendenteFiltro", sql.UniqueIdentifier, filtros.atendente);
    condicoes.push(
      `(c.[atendente_usuario_id] = @atendenteFiltro OR EXISTS (
        SELECT 1 FROM dbo.portal_chamados_atendentes_adicionais AS aaf
        WHERE aaf.[chamado_id] = c.[id] AND aaf.[usuario_id] = @atendenteFiltro
      ))`
    );
  }

  if (filtros.status) {
    request.input("status", sql.VarChar(30), filtros.status);
    condicoes.push(`c.[status] = @status`);
  }

  if (filtros.prioridade) {
    request.input("prioridade", sql.VarChar(10), filtros.prioridade);
    condicoes.push(`c.[prioridade] = @prioridade`);
  }

  if (filtros.busca) {
    request.input("busca", sql.NVarChar(200), `%${filtros.busca}%`);
    condicoes.push(
      `(c.[titulo] LIKE @busca OR c.[solicitante_nome] LIKE @busca OR CAST(c.[numero] AS NVARCHAR(20)) LIKE @busca OR c.[patrimonio] LIKE @busca OR c.[patrimonio_descricao] LIKE @busca)`
    );
  }

  const clausulaWhere = condicoes.length > 0 ? `WHERE ${condicoes.join(" AND ")}` : "";

  const totalResult = await request.query<{ total: number }>(`
    SELECT COUNT(*) AS [total]
    FROM dbo.portal_chamados AS c
    ${clausulaWhere};
  `);

  const total = totalResult.recordset[0]?.total ?? 0;

  const porPagina = filtros.porPagina;
  const offset = (filtros.pagina - 1) * porPagina;

  request.input("offset", sql.Int, offset);
  request.input("porPagina", sql.Int, porPagina);
  request.input("usuarioAtualId", sql.UniqueIdentifier, filtros.usuarioAtualId);

  const itensResult = await request.query<ChamadoFilaRow>(`
    SELECT ${colunasChamado},
      CASE WHEN EXISTS (
        SELECT 1 FROM dbo.portal_chamados_mensagens AS m
        WHERE m.[chamado_id] = c.[id]
          AND (m.[autor_usuario_id] IS NULL OR m.[autor_usuario_id] <> @usuarioAtualId)
          AND m.[criado_em] > ISNULL(
            (SELECT v.[visualizado_em] FROM dbo.portal_chamados_visualizacoes AS v
             WHERE v.[chamado_id] = c.[id] AND v.[usuario_id] = @usuarioAtualId),
            '19000101'
          )
      ) THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS [tem_interacao_nova],
      (
        SELECT STRING_AGG(ua.[nome_exibicao], CHAR(10)) WITHIN GROUP (ORDER BY aa.[adicionado_em])
        FROM dbo.portal_chamados_atendentes_adicionais AS aa
        INNER JOIN dbo.portal_usuarios AS ua ON ua.[id] = aa.[usuario_id]
        WHERE aa.[chamado_id] = c.[id]
          AND (c.[atendente_usuario_id] IS NULL OR aa.[usuario_id] <> c.[atendente_usuario_id])
      ) AS [atendentes_adicionais]
    ${juncoesChamado}
    ${clausulaWhere}
    ORDER BY c.[criado_em] DESC
    OFFSET @offset ROWS FETCH NEXT @porPagina ROWS ONLY;
  `);

  return { itens: itensResult.recordset.map(mapChamadoFilaRow), total };
}

/*
 * Best-effort (nunca lança) -- chamada sempre que um usuário autenticado
 * consegue ver um chamado (ver GET /api/chamados/[numero]), pra alimentar
 * temInteracaoNova acima. UPDATE-primeiro-INSERT-se-não-existir em vez de
 * MERGE (mais simples de acompanhar, e a tabela não tem volume que
 * justifique otimizar isso).
 */
export async function registrarVisualizacaoChamadoSemFalhar(
  chamadoId: string,
  usuarioId: string
): Promise<void> {
  try {
    const pool = await getSqlServerPool();
    const request = pool.request();
    request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
    request.input("usuarioId", sql.UniqueIdentifier, usuarioId);

    const atualizado = await request.query(`
      UPDATE dbo.portal_chamados_visualizacoes
      SET [visualizado_em] = SYSDATETIME()
      WHERE [chamado_id] = @chamadoId AND [usuario_id] = @usuarioId;
    `);

    if ((atualizado.rowsAffected[0] ?? 0) === 0) {
      await pool
        .request()
        .input("chamadoId", sql.UniqueIdentifier, chamadoId)
        .input("usuarioId", sql.UniqueIdentifier, usuarioId)
        .query(`
          INSERT INTO dbo.portal_chamados_visualizacoes ([chamado_id], [usuario_id])
          VALUES (@chamadoId, @usuarioId);
        `);
    }
  } catch (error) {
    console.error("Erro ao registrar visualização de chamado:", error);
  }
}

export interface AdicionarMensagemParams {
  chamadoId: string;
  autorUsuarioId: string | null;
  autorNome: string;
  autorTipo: AutorTipoMensagem;
  interno: boolean;
  texto: string;
  formato: FormatoMensagem;
  anexos: NovoAnexo[];
}

export async function adicionarMensagem(
  params: AdicionarMensagemParams
): Promise<ChamadoMensagem> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);

  await transaction.begin();

  try {
    const insertMensagem = new sql.Request(transaction);
    insertMensagem.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    insertMensagem.input("autorUsuarioId", sql.UniqueIdentifier, params.autorUsuarioId);
    insertMensagem.input("autorNome", sql.NVarChar(200), params.autorNome);
    insertMensagem.input("autorTipo", sql.VarChar(15), params.autorTipo);
    insertMensagem.input("interno", sql.Bit, params.interno);
    insertMensagem.input("texto", sql.NVarChar(sql.MAX), params.texto);
    insertMensagem.input("formato", sql.VarChar(10), params.formato);

    const mensagemResult = await insertMensagem.query<{ id: string; criado_em: string }>(`
      INSERT INTO dbo.portal_chamados_mensagens
        ([chamado_id], [autor_usuario_id], [autor_nome], [autor_tipo], [interno], [texto], [formato])
      OUTPUT
        CONVERT(VARCHAR(36), INSERTED.[id]) AS [id],
        CONVERT(VARCHAR(33), INSERTED.[criado_em], 126) AS [criado_em]
      VALUES (@chamadoId, @autorUsuarioId, @autorNome, @autorTipo, @interno, @texto, @formato);
    `);

    const mensagemId = mensagemResult.recordset[0].id;

    const idsAnexos = await inserirAnexos(transaction, mensagemId, params.anexos);

    const atualizarChamado = new sql.Request(transaction);
    atualizarChamado.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    await atualizarChamado.query(`
      UPDATE dbo.portal_chamados
      SET [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId;
    `);

    await transaction.commit();

    const anexos = params.anexos.map((anexo, indice) => ({
      id: idsAnexos[indice],
      nomeArquivo: anexo.nomeArquivo,
      tipoMime: anexo.tipoMime,
      tamanhoBytes: anexo.tamanhoBytes,
      criadoEm: mensagemResult.recordset[0].criado_em,
    }));

    return {
      id: mensagemId,
      autorNome: params.autorNome,
      autorTipo: params.autorTipo,
      interno: params.interno,
      texto: params.texto,
      formato: params.formato,
      criadoEm: mensagemResult.recordset[0].criado_em,
      anexos,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

export async function atualizarPrioridade(
  chamadoId: string,
  prioridade: PrioridadeChamado
): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("prioridade", sql.VarChar(10), prioridade);

  const result = await request.query(`
    UPDATE dbo.portal_chamados
    SET [prioridade] = @prioridade, [atualizado_em] = SYSDATETIME()
    WHERE [id] = @chamadoId;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

/* Correção feita pelo atendente -- grava o id e o nome atual da unidade (nova "foto"). */
export async function atualizarUnidadeChamado(
  chamadoId: string,
  unidade: { id: string; nome: string }
): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("unidadeId", sql.UniqueIdentifier, unidade.id);
  request.input("unidade", sql.NVarChar(100), unidade.nome);

  const result = await request.query(`
    UPDATE dbo.portal_chamados
    SET [unidade_id] = @unidadeId, [unidade] = @unidade, [atualizado_em] = SYSDATETIME()
    WHERE [id] = @chamadoId;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

/*
 * Nº de patrimônio preenchido/corrigido pelo atendente. A troca fica no
 * histórico do chamado (mensagem de sistema na mesma transação), com o
 * valor anterior, para dar para rastrear quem mudou o quê.
 */
export async function atualizarPatrimonioChamado(params: {
  chamadoId: string;
  patrimonio: string | null;
  patrimonioAnterior: string | null;
  /* Descrição do novo patrimônio no ERP (ver bens-erp.ts) -- null se não achou. */
  patrimonioDescricao?: string | null;
  autorNome: string;
}): Promise<boolean> {
  if ((params.patrimonio ?? null) === (params.patrimonioAnterior ?? null)) {
    return true;
  }

  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const descricao = params.patrimonio ? (params.patrimonioDescricao ?? null) : null;

    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("patrimonio", sql.NVarChar(50), params.patrimonio);
    request.input("patrimonioDescricao", sql.NVarChar(1000), descricao);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET [patrimonio] = @patrimonio, [patrimonio_descricao] = @patrimonioDescricao, [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId;
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      const novo = descricao ? `${params.patrimonio} (${descricao})` : params.patrimonio;
      const texto = !params.patrimonioAnterior
        ? `${params.autorNome} informou o nº de patrimônio ${novo}.`
        : !params.patrimonio
          ? `${params.autorNome} removeu o nº de patrimônio (era ${params.patrimonioAnterior}).`
          : `${params.autorNome} alterou o nº de patrimônio de ${params.patrimonioAnterior} para ${novo}.`;

      await registrarMensagemSistema(transaction, params.chamadoId, texto);
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

/* Só a descrição do bem (patrimônio inalterado) -- ver "atualizarDescricaoPatrimonio" no PATCH do chamado. */
export async function atualizarDescricaoPatrimonioChamado(chamadoId: string, descricao: string): Promise<void> {
  const pool = await getSqlServerPool();
  await pool
    .request()
    .input("chamadoId", sql.UniqueIdentifier, chamadoId)
    .input("descricao", sql.NVarChar(1000), descricao)
    .query(`
      UPDATE dbo.portal_chamados
      SET [patrimonio_descricao] = @descricao
      WHERE [id] = @chamadoId AND [patrimonio] IS NOT NULL;
    `);
}

/*
 * Troca o solicitante de um chamado aberto em nome da pessoa errada. Os
 * dados que são "foto" do solicitante na abertura (nome, contato,
 * empresa, departamento, unidade) passam a ser os da pessoa nova --
 * senão relatório e "Meus chamados" continuariam apontando para a
 * anterior. A troca fica no histórico, na mesma transação.
 */
export async function trocarSolicitanteChamado(params: {
  chamadoId: string;
  solicitanteAnteriorNome: string;
  /* Chamado aberto sem login: aí é "vincular", não "trocar" (muda só o texto do histórico). */
  anteriorSemLogin: boolean;
  novo: {
    id: string;
    nomeExibicao: string;
    email: string | null;
    codigoEmpresa: string | null;
    departamento: string | null;
  };
  unidade: { id: string; nome: string } | null;
  autorNome: string;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("usuarioId", sql.UniqueIdentifier, params.novo.id);
    request.input("nome", sql.NVarChar(200), params.novo.nomeExibicao);
    request.input("contato", sql.NVarChar(200), params.novo.email);
    request.input("empresa", sql.NVarChar(30), params.novo.codigoEmpresa);
    request.input("departamento", sql.NVarChar(200), params.novo.departamento);
    request.input("unidadeId", sql.UniqueIdentifier, params.unidade?.id ?? null);
    request.input("unidade", sql.NVarChar(100), params.unidade?.nome ?? null);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET [solicitante_usuario_id] = @usuarioId,
          [solicitante_nome] = @nome,
          [solicitante_contato] = @contato,
          [empresa] = @empresa,
          [solicitante_departamento] = @departamento,
          [unidade_id] = @unidadeId,
          [unidade] = @unidade,
          [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId;
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      /* Quem vira solicitante sai da cópia: o solicitante nunca fica em cópia do próprio chamado. */
      await new sql.Request(transaction)
        .input("chamadoId", sql.UniqueIdentifier, params.chamadoId)
        .input("usuarioId", sql.UniqueIdentifier, params.novo.id)
        .query(`
          DELETE FROM dbo.portal_chamados_copia
          WHERE [chamado_id] = @chamadoId AND [usuario_id] = @usuarioId;
        `);

      await registrarMensagemSistema(
        transaction,
        params.chamadoId,
        params.anteriorSemLogin
          ? `${params.autorNome} vinculou o chamado ao usuário ${params.novo.nomeExibicao} (aberto sem login como "${params.solicitanteAnteriorNome}").`
          : `${params.autorNome} trocou o solicitante de ${params.solicitanteAnteriorNome} para ${params.novo.nomeExibicao}.`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

/*
 * Chamado aberto sem login (sem usuário vinculado): o atendente
 * preenche à mão empresa, unidade e departamento, para o chamado
 * entrar certo nos relatórios sem precisar vincular a ninguém. Só vale
 * enquanto não há usuário vinculado (o WHERE garante) -- com usuário,
 * esses dados vêm do cadastro dele (ver trocarSolicitanteChamado).
 */
export async function preencherDadosSolicitanteSemLogin(params: {
  chamadoId: string;
  empresa: { codigo: string; nome: string };
  unidade: { id: string; nome: string } | null;
  departamento: string | null;
  autorNome: string;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("empresa", sql.NVarChar(30), params.empresa.codigo);
    request.input("unidadeId", sql.UniqueIdentifier, params.unidade?.id ?? null);
    request.input("unidade", sql.NVarChar(100), params.unidade?.nome ?? null);
    request.input("departamento", sql.NVarChar(200), params.departamento);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET [empresa] = @empresa,
          [unidade_id] = @unidadeId,
          [unidade] = @unidade,
          [solicitante_departamento] = @departamento,
          [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId AND [solicitante_usuario_id] IS NULL;
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      const partes = [
        `empresa ${params.empresa.nome}`,
        params.unidade ? `unidade ${params.unidade.nome}` : null,
        params.departamento ? `departamento ${params.departamento}` : "sem departamento",
      ].filter(Boolean);

      await registrarMensagemSistema(
        transaction,
        params.chamadoId,
        `${params.autorNome} preencheu os dados do solicitante: ${partes.join(" · ")}.`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

export async function atualizarPublico(chamadoId: string, publico: boolean): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("publico", sql.Bit, publico);

  const result = await request.query(`
    UPDATE dbo.portal_chamados
    SET [publico] = @publico, [atualizado_em] = SYSDATETIME()
    WHERE [id] = @chamadoId;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

export async function atualizarDataPrevistaConclusao(
  chamadoId: string,
  dataPrevistaConclusao: string | null
): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("dataPrevistaConclusao", sql.Date, dataPrevistaConclusao);

  const result = await request.query(`
    UPDATE dbo.portal_chamados
    SET [data_prevista_conclusao] = @dataPrevistaConclusao, [atualizado_em] = SYSDATETIME()
    WHERE [id] = @chamadoId;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

/*
 * Busca por palavra-chave usada em /chamados/consultar (pública,
 * sem exigir número+nome) — cada chamado só entra no resultado se
 * for do próprio usuário logado OU tiver sido marcado como
 * `publico` por um atendente (ver atualizarPublico). Sem sessão,
 * só os públicos aparecem. Casa contra o título e a descrição
 * (primeira mensagem da thread — ver criarChamado), sempre com
 * LIKE '%termo%' para achar "Como criar um chamado" ao digitar só
 * "chamado".
 */
export async function pesquisarChamados(
  termo: string,
  usuarioId: string | null
): Promise<ChamadoResumo[]> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("termo", sql.NVarChar(200), `%${termo}%`);
  request.input("usuarioId", sql.UniqueIdentifier, usuarioId);

  const result = await request.query<ChamadoRow>(`
    SELECT TOP (30) ${colunasChamado}
    ${juncoesChamado}
    WHERE
      (c.[publico] = 1 OR (@usuarioId IS NOT NULL AND c.[solicitante_usuario_id] = @usuarioId))
      AND (
        c.[titulo] LIKE @termo
        OR EXISTS (
          SELECT 1 FROM (
            SELECT TOP (1) m.[texto]
            FROM dbo.portal_chamados_mensagens AS m
            WHERE m.[chamado_id] = c.[id]
            ORDER BY m.[criado_em] ASC
          ) AS primeiraMensagem
          WHERE primeiraMensagem.[texto] LIKE @termo
        )
      )
    ORDER BY c.[criado_em] DESC;
  `);

  return result.recordset.map(mapChamadoRow);
}

export async function atribuirAtendente(
  chamadoId: string,
  atendenteUsuarioId: string | null
): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("atendenteUsuarioId", sql.UniqueIdentifier, atendenteUsuarioId);

  /* Quem vira responsável deixa de ser "adicional" (não aparece duas vezes). */
  const result = await request.query(`
    UPDATE dbo.portal_chamados
    SET [atendente_usuario_id] = @atendenteUsuarioId, [atualizado_em] = SYSDATETIME()
    WHERE [id] = @chamadoId;

    DELETE FROM dbo.portal_chamados_atendentes_adicionais
    WHERE [chamado_id] = @chamadoId AND [usuario_id] = @atendenteUsuarioId;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

async function registrarMensagemSistema(
  transaction: InstanceType<typeof sql.Transaction>,
  chamadoId: string,
  texto: string
): Promise<void> {
  const request = new sql.Request(transaction);

  request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
  request.input("texto", sql.NVarChar(sql.MAX), texto);

  await request.query(`
    INSERT INTO dbo.portal_chamados_mensagens
      ([chamado_id], [autor_usuario_id], [autor_nome], [autor_tipo], [texto])
    VALUES (@chamadoId, NULL, 'Sistema', 'sistema', @texto);
  `);
}

/*
 * Fluxo de aceite/confirmação (ver db/schema/0013_chamados_fluxo_aceite.sql):
 * aberto → (aceitarChamado) → em_andamento → (marcarComoResolvidoPendente)
 * → aguardando_confirmacao → (confirmarResolucao) → resolvido →
 * (fecharChamado) → fechado. `reabrirChamado` volta para em_andamento a
 * partir de aguardando_confirmacao, resolvido ou fechado. Cada transição
 * grava uma mensagem de sistema na conversa, para ficar auditável quem
 * fez o quê.
 */

/*
 * Só reivindica um chamado ainda sem atendente — reatribuir um
 * chamado já aceito por outra pessoa é feito por
 * `atribuirAtendente` (o Dropdown "Atendente responsável"), não
 * por aqui.
 */
export async function aceitarChamado(
  chamadoId: string,
  atendenteUsuarioId: string,
  atendenteNome: string
): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
    request.input("atendenteUsuarioId", sql.UniqueIdentifier, atendenteUsuarioId);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET
        [atendente_usuario_id] = @atendenteUsuarioId,
        [status] = CASE WHEN [status] = 'aberto' THEN 'em_andamento' ELSE [status] END,
        [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId
        AND [atendente_usuario_id] IS NULL
        AND [status] IN ('aberto', 'em_andamento');
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      await registrarMensagemSistema(
        transaction,
        chamadoId,
        `${atendenteNome} aceitou o chamado.`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function transicionarStatus(params: {
  chamadoId: string;
  statusPermitidos: StatusChamado[];
  novoStatus: StatusChamado;
  mensagemSistema: string;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("novoStatus", sql.VarChar(30), params.novoStatus);

    const parametrosStatus = params.statusPermitidos.map((status, indice) => {
      request.input(`statusPermitido${indice}`, sql.VarChar(30), status);
      return `@statusPermitido${indice}`;
    });

    /*
     * Cada coluna aparece uma vez só no SET -- o SQL Server recusa a mesma
     * coluna duas vezes (erro 264). Era o que quebrava o reabrir: as datas
     * eram limpas numa segunda atribuição acrescentada no fim.
     * Reabrir (em_andamento) limpa resolvido_em e fechado_em.
     */
    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET
        [status] = @novoStatus,
        [atualizado_em] = SYSDATETIME(),
        [resolvido_em] = CASE
          WHEN @novoStatus = 'resolvido' THEN SYSDATETIME()
          WHEN @novoStatus = 'em_andamento' THEN NULL
          ELSE [resolvido_em]
        END,
        [fechado_em] = CASE
          WHEN @novoStatus = 'fechado' THEN SYSDATETIME()
          WHEN @novoStatus = 'em_andamento' THEN NULL
          ELSE [fechado_em]
        END,
        [aguardando_confirmacao_em] = NULL
      WHERE [id] = @chamadoId
        AND [status] IN (${parametrosStatus.join(", ")});
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      await registrarMensagemSistema(transaction, params.chamadoId, params.mensagemSistema);
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

/*
 * Um atendente pode marcar como resolvido direto de "aberto"
 * (sem passar por aceitarChamado antes) — atalho intencional.
 * Pra não deixar o chamado sem atendente registrado (o que
 * distorce métricas de desempenho), esta função também
 * reivindica o chamado pra quem está resolvendo, caso ainda
 * ninguém tenha aceitado.
 */
export async function marcarComoResolvidoPendente(
  chamadoId: string,
  atendenteUsuarioId: string,
  atendenteNome: string
): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, chamadoId);
    request.input("atendenteUsuarioId", sql.UniqueIdentifier, atendenteUsuarioId);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET
        [status] = 'aguardando_confirmacao',
        [atendente_usuario_id] = ISNULL([atendente_usuario_id], @atendenteUsuarioId),
        [atualizado_em] = SYSDATETIME(),
        [aguardando_confirmacao_em] = SYSDATETIME()
      WHERE [id] = @chamadoId
        AND [status] IN ('aberto', 'em_andamento');
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      await registrarMensagemSistema(
        transaction,
        chamadoId,
        `${atendenteNome} marcou o chamado como resolvido. Aguardando confirmação do solicitante.`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

/* "45 min", "3h 20min", "2d 4h" -- usado na mensagem de sistema da retomada. */
export function descreverDuracaoMinutos(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) {
    const resto = minutos % 60;
    return resto ? `${horas}h ${resto}min` : `${horas}h`;
  }
  const dias = Math.floor(horas / 24);
  const restoHoras = horas % 24;
  return restoHoras ? `${dias}d ${restoHoras}h` : `${dias}d`;
}

/*
 * Pausa: aberto/em_andamento -> pausado, com observação obrigatória. Grava a
 * pausa (quem, quando, por quê) em portal_chamados_pausas e uma mensagem de
 * sistema na conversa. Como em marcarComoResolvidoPendente, quem pausa um
 * chamado ainda sem atendente fica com ele -- pausa sem responsável não
 * teria quem retomar. O tempo pausado sai do tempo do chamado (SQL_TEMPO_PAUSADO).
 */
export async function pausarChamado(params: {
  chamadoId: string;
  usuarioId: string;
  usuarioNome: string;
  /* Observação digitada (obrigatória). */
  motivo: string;
  /* Motivo cadastrado, opcional -- já validado (ativo e do setor do chamado) pela rota. */
  motivoPausa?: { id: string; nome: string } | null;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("usuarioId", sql.UniqueIdentifier, params.usuarioId);

    const motivoPausa = params.motivoPausa ?? null;

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET
        [status] = 'pausado',
        [atendente_usuario_id] = ISNULL([atendente_usuario_id], @usuarioId),
        [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId
        AND [status] IN ('aberto', 'em_andamento');
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      const pausa = new sql.Request(transaction);
      pausa.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
      pausa.input("usuarioId", sql.UniqueIdentifier, params.usuarioId);
      pausa.input("usuarioNome", sql.NVarChar(200), params.usuarioNome);
      pausa.input("motivo", sql.NVarChar(LIMITE_OBSERVACAO_PAUSA), params.motivo);
      pausa.input("motivoPausaId", sql.UniqueIdentifier, motivoPausa?.id ?? null);
      pausa.input("motivoPausaNome", sql.NVarChar(100), motivoPausa?.nome ?? null);

      await pausa.query(`
        INSERT INTO dbo.portal_chamados_pausas
          ([chamado_id], [pausado_por_usuario_id], [pausado_por_nome], [motivo], [motivo_pausa_id], [motivo_pausa_nome])
        VALUES (@chamadoId, @usuarioId, @usuarioNome, @motivo, @motivoPausaId, @motivoPausaNome);
      `);

      await registrarMensagemSistema(
        transaction,
        params.chamadoId,
        `${params.usuarioNome} pausou o chamado.\nMotivo: ${descreverObservacaoPausa(motivoPausa?.nome ?? null, params.motivo)}`
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

/* Retomada: pausado -> em_andamento. Fecha a pausa aberta com quem/quando e a observação (opcional). */
export async function retomarChamado(params: {
  chamadoId: string;
  usuarioId: string;
  usuarioNome: string;
  observacao: string | null;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET [status] = 'em_andamento', [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId
        AND [status] = 'pausado';
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      const pausa = new sql.Request(transaction);
      pausa.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
      pausa.input("usuarioId", sql.UniqueIdentifier, params.usuarioId);
      pausa.input("usuarioNome", sql.NVarChar(200), params.usuarioNome);
      pausa.input("observacao", sql.NVarChar(LIMITE_OBSERVACAO_PAUSA), params.observacao);

      const fechada = await pausa.query<{ minutos: number }>(`
        UPDATE dbo.portal_chamados_pausas
        SET
          [retomado_em] = SYSDATETIME(),
          [retomado_por_usuario_id] = @usuarioId,
          [retomado_por_nome] = @usuarioNome,
          [observacao_retomada] = @observacao
        OUTPUT CAST(DATEDIFF(SECOND, INSERTED.[pausado_em], INSERTED.[retomado_em]) / 60 AS INT) AS [minutos]
        WHERE [chamado_id] = @chamadoId
          AND [retomado_em] IS NULL;
      `);

      const minutos = fechada.recordset[0]?.minutos;
      const duracao = minutos === undefined ? "" : ` (ficou pausado por ${descreverDuracaoMinutos(Math.max(0, minutos))})`;

      await registrarMensagemSistema(
        transaction,
        params.chamadoId,
        `${params.usuarioNome} retomou o chamado${duracao}.` +
          (params.observacao ? `\nObservação: ${params.observacao}` : "")
      );
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

export async function confirmarResolucao(
  chamadoId: string,
  autorNome: string
): Promise<boolean> {
  return transicionarStatus({
    chamadoId,
    statusPermitidos: ["aguardando_confirmacao"],
    novoStatus: "resolvido",
    mensagemSistema: `${autorNome} confirmou a resolução do chamado.`,
  });
}

/* Chamados parados em "aguardando_confirmacao" há mais de diasLimite dias -- usado pelo agendador de auto-resolução (ver src/lib/chamados/scheduler.ts). */
/*
 * Prazo efetivo de cada chamado = o do setor (portal_setores.auto_resolucao_horas,
 * em horas) ou, sem prazo próprio, o padrão geral em dias. Setor com 0 não
 * fecha sozinho; sem prazo próprio e sem padrão geral, também não.
 */
export async function listarChamadosParaAutoResolucao(
  diasPadrao: number | null
): Promise<{ id: string; numero: number; horasLimite: number }[]> {
  const pool = await getSqlServerPool();

  const result = await pool
    .request()
    .input("horasPadrao", sql.Int, diasPadrao ? diasPadrao * 24 : null)
    .query<{ id: string; numero: number; horas_limite: number }>(`
      SELECT
        CONVERT(VARCHAR(36), c.[id]) AS [id],
        c.[numero],
        prazo.[horas] AS [horas_limite]
      FROM dbo.portal_chamados AS c
      INNER JOIN dbo.portal_setores AS s ON s.[id] = c.[setor_id]
      CROSS APPLY (SELECT COALESCE(s.[auto_resolucao_horas], @horasPadrao) AS [horas]) AS prazo
      WHERE c.[status] = 'aguardando_confirmacao'
        AND c.[aguardando_confirmacao_em] IS NOT NULL
        AND prazo.[horas] > 0
        AND c.[aguardando_confirmacao_em] <= DATEADD(HOUR, -prazo.[horas], SYSDATETIME());
    `);

  return result.recordset.map((row) => ({ id: row.id, numero: row.numero, horasLimite: row.horas_limite }));
}

/* "8 hora(s)" / "5 dia(s)" -- prazo redondo em dias aparece em dias. */
export function descreverPrazoAutoResolucao(horas: number): string {
  return horas % 24 === 0 ? `${horas / 24} dia(s)` : `${horas} hora(s)`;
}

/* Mesma transição de confirmarResolucao, disparada pelo agendador em vez de um clique do solicitante -- sem autor humano. */
export async function resolverAutomaticamente(chamadoId: string, horasLimite: number): Promise<boolean> {
  return transicionarStatus({
    chamadoId,
    statusPermitidos: ["aguardando_confirmacao"],
    novoStatus: "resolvido",
    mensagemSistema: `Chamado resolvido automaticamente após ${descreverPrazoAutoResolucao(horasLimite)} sem retorno do solicitante.`,
  });
}

export async function reabrirChamado(chamadoId: string, autorNome: string): Promise<boolean> {
  return transicionarStatus({
    chamadoId,
    statusPermitidos: ["aguardando_confirmacao", "resolvido", "fechado"],
    novoStatus: "em_andamento",
    mensagemSistema: `${autorNome} reabriu o chamado.`,
  });
}

export async function fecharChamado(chamadoId: string, autorNome: string): Promise<boolean> {
  return transicionarStatus({
    chamadoId,
    statusPermitidos: ["resolvido"],
    novoStatus: "fechado",
    mensagemSistema: `${autorNome} fechou o chamado.`,
  });
}

/*
 * Exclusão definitiva — só admin (ver requireAdminApi na rota). Mensagens,
 * anexos e tentativas de nome cascateiam via FK (ON DELETE CASCADE), não
 * precisam de limpeza manual aqui. Diferente das outras transições de
 * status, isso não deixa rastro dentro do próprio chamado (ele deixa de
 * existir) — quem chama essa função é responsável por registrar o log em
 * portal_logs antes ou depois, já que é o único lugar que sobrevive à
 * exclusão.
 */
export async function excluirChamado(chamadoId: string): Promise<boolean> {
  const pool = await getSqlServerPool();
  const request = pool.request();

  request.input("id", sql.UniqueIdentifier, chamadoId);

  const result = await request.query(`
    DELETE FROM dbo.portal_chamados
    WHERE [id] = @id;
  `);

  return (result.rowsAffected[0] ?? 0) > 0;
}

/*
 * Transferir para outro atendente do mesmo setor OU para outro
 * setor inteiro (com ou sem atendente já escolhido lá). Se o setor
 * mudar de fato, a categoria é zerada — categorias pertencem a um
 * setor específico (ver portal_chamados_categorias), então uma
 * categoria do setor antigo não faz sentido no novo.
 */
export async function transferirChamado(params: {
  chamadoId: string;
  novoSetorId: string;
  novoAtendenteUsuarioId: string | null;
  autorNome: string;
  setorAnteriorNome: string;
  setorNovoNome: string;
}): Promise<boolean> {
  const pool = await getSqlServerPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const request = new sql.Request(transaction);
    request.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    request.input("novoSetorId", sql.UniqueIdentifier, params.novoSetorId);
    request.input(
      "novoAtendenteUsuarioId",
      sql.UniqueIdentifier,
      params.novoAtendenteUsuarioId
    );

    /*
     * Atendentes adicionais são do setor do chamado: mudando de setor, saem
     * todos; no mesmo setor, só sai quem virou o responsável. Roda antes do
     * UPDATE (depois dele o setor antigo já foi sobrescrito).
     */
    const limparAdicionais = new sql.Request(transaction);
    limparAdicionais.input("chamadoId", sql.UniqueIdentifier, params.chamadoId);
    limparAdicionais.input("novoSetorId", sql.UniqueIdentifier, params.novoSetorId);
    limparAdicionais.input("novoAtendenteUsuarioId", sql.UniqueIdentifier, params.novoAtendenteUsuarioId);
    await limparAdicionais.query(`
      DELETE a
      FROM dbo.portal_chamados_atendentes_adicionais AS a
      INNER JOIN dbo.portal_chamados AS c ON c.[id] = a.[chamado_id]
      WHERE a.[chamado_id] = @chamadoId
        AND c.[status] <> 'fechado'
        AND (c.[setor_id] <> @novoSetorId OR a.[usuario_id] = @novoAtendenteUsuarioId);
    `);

    const result = await request.query(`
      UPDATE dbo.portal_chamados
      SET
        [categoria_id] = CASE WHEN [setor_id] = @novoSetorId THEN [categoria_id] ELSE NULL END,
        [setor_id] = @novoSetorId,
        [atendente_usuario_id] = @novoAtendenteUsuarioId,
        [atualizado_em] = SYSDATETIME()
      WHERE [id] = @chamadoId
        AND [status] <> 'fechado';
    `);

    const sucesso = (result.rowsAffected[0] ?? 0) > 0;

    if (sucesso) {
      const mensagemSistema =
        params.setorAnteriorNome === params.setorNovoNome
          ? `${params.autorNome} transferiu o chamado para outro atendente.`
          : `${params.autorNome} transferiu o chamado do setor "${params.setorAnteriorNome}" para "${params.setorNovoNome}".`;

      await registrarMensagemSistema(transaction, params.chamadoId, mensagemSistema);
    }

    await transaction.commit();
    return sucesso;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
