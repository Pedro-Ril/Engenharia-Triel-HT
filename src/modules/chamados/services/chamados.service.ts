import type {
  AtendenteAdicionalChamado,
  BemErp,
  CategoriaChamado,
  Chamado,
  ChamadoMensagem,
  ChamadosAtendente,
  ChamadoResumo,
  ChamadoResumoFila,
  EstatisticasChamados,
  EventoNotificacaoChamado,
  MotivoPausaChamado,
  NotificacaoEmailChamado,
  OpcaoMotivoPausa,
  OpcoesUnidadeChamado,
  PainelTvChamados,
  PrioridadeChamado,
  RelatorioChamados,
  SetorAceiteChamados,
  StatusChamado,
  UsuarioCopiaChamado,
  VisualizadorDashboardChamados,
} from "../types/chamados.types";

export interface UsuarioParaSelecao {
  id: string;
  nomeExibicao: string;
  email: string | null;
  departamento: string | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

async function parseResponse<T>(response: Response): Promise<ApiEnvelope<T>> {
  return response.json();
}

export async function abrirChamado(
  formData: FormData
): Promise<ApiEnvelope<{ numero: number }>> {
  const response = await fetch("/api/chamados", {
    method: "POST",
    body: formData,
  });
  return parseResponse(response);
}

/* Unidades que o solicitante pode escolher; com usuarioId, as do alvo do "abrir em nome de". */
export async function buscarOpcoesUnidadeChamado(
  usuarioId?: string
): Promise<ApiEnvelope<OpcoesUnidadeChamado>> {
  const query = usuarioId ? `?usuarioId=${encodeURIComponent(usuarioId)}` : "";
  const response = await fetch(`/api/chamados/unidades${query}`);
  return parseResponse(response);
}

/* Abertura sem login: o nome digitado é de alguém cadastrado? (só sim/não) */
export async function nomeTemCadastro(nome: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/chamados/nome-cadastrado?nome=${encodeURIComponent(nome)}`);
    const body = await parseResponse<{ temCadastro: boolean }>(response);
    return Boolean(body.ok && body.data?.temCadastro);
  } catch {
    return false;
  }
}

export async function buscarChamado(
  numero: number,
  nome?: string
): Promise<ApiEnvelope<Chamado>> {
  const query = nome ? `?nome=${encodeURIComponent(nome)}` : "";
  const response = await fetch(`/api/chamados/${numero}${query}`);
  return parseResponse(response);
}

export async function enviarMensagemChamado(
  numero: number,
  formData: FormData
): Promise<ApiEnvelope<ChamadoMensagem>> {
  const response = await fetch(`/api/chamados/${numero}/mensagens`, {
    method: "POST",
    body: formData,
  });
  return parseResponse(response);
}

export interface ResultadoBuscaUsuarios {
  usuarios: UsuarioParaSelecao[];
  /* Explica uma lista vazia que não é "ninguém com esse nome" -- por
     exemplo, usuário sem setor cadastrado no AD. */
  aviso: string | null;
}

/*
 * `paraCopia` prende a busca ao setor de quem está pesquisando, a
 * menos que a pessoa seja administradora, atendente ou da gerência
 * (ver src/lib/chamados/copia-escopo.ts).
 */
export async function buscarUsuariosParaSelecao(
  termo: string,
  paraCopia = false
): Promise<ResultadoBuscaUsuarios> {
  const query = new URLSearchParams({ q: termo });
  if (paraCopia) query.set("escopo", "copia");

  const response = await fetch(`/api/chamados/usuarios-busca?${query.toString()}`);
  const body = await parseResponse<UsuarioParaSelecao[]>(response);

  return {
    usuarios: body.ok && body.data ? body.data : [],
    aviso: body.ok ? body.message ?? null : null,
  };
}

export async function adicionarUsuarioCopiaChamado(
  numero: number,
  usuarioId: string
): Promise<ApiEnvelope<UsuarioCopiaChamado[]>> {
  const response = await fetch(`/api/chamados/${numero}/copia`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuarioId }),
  });
  return parseResponse(response);
}

export async function removerUsuarioCopiaChamado(
  numero: number,
  usuarioId: string
): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/chamados/${numero}/copia/${usuarioId}`, {
    method: "DELETE",
  });
  return parseResponse(response);
}

/* Atendentes adicionais: só o responsável ou um administrador (a rota confere). */
export async function incluirAtendenteChamado(
  numero: number,
  usuarioId: string
): Promise<ApiEnvelope<AtendenteAdicionalChamado[]>> {
  const response = await fetch(`/api/chamados/${numero}/atendentes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuarioId }),
  });
  return parseResponse(response);
}

export async function removerAtendenteChamado(numero: number, usuarioId: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/chamados/${numero}/atendentes/${usuarioId}`, { method: "DELETE" });
  return parseResponse(response);
}

export async function atualizarChamado(
  numero: number,
  dados: {
    prioridade?: PrioridadeChamado;
    atendenteUsuarioId?: string | null;
    publico?: boolean;
    dataPrevistaConclusao?: string | null;
    unidadeId?: string;
    patrimonio?: string | null;
    /* Busca de novo no ERP a descrição do patrimônio atual. */
    atualizarDescricaoPatrimonio?: boolean;
    /* Troca do solicitante; a unidade só vai quando a pessoa nova tem mais de uma possível. */
    solicitanteUsuarioId?: string;
    solicitanteUnidadeId?: string;
    /* Só para chamado aberto sem login (sem usuário vinculado). */
    dadosSolicitante?: { empresa: string; unidadeId: string | null; departamento: string | null };
  }
): Promise<ApiEnvelope<Chamado>> {
  const response = await fetch(`/api/chamados/${numero}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

/*
 * Ações de fluxo (aceitar/resolver/confirmar/reabrir/fechar) —
 * ver db/schema/0013_chamados_fluxo_aceite.sql. `nome` só é
 * necessário quando quem age é o solicitante de um chamado
 * aberto sem login (mesma confirmação usada em /chamados/consultar).
 */
async function postAcaoChamado(
  numero: number,
  acao: "aceitar" | "marcar-resolvido" | "confirmar-resolucao" | "reabrir" | "fechar",
  nome?: string | null
): Promise<ApiEnvelope<Chamado>> {
  const response = await fetch(`/api/chamados/${numero}/${acao}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nome: nome ?? undefined }),
  });
  return parseResponse(response);
}

export function aceitarChamado(numero: number, nome?: string | null) {
  return postAcaoChamado(numero, "aceitar", nome);
}

export function marcarChamadoComoResolvido(numero: number, nome?: string | null) {
  return postAcaoChamado(numero, "marcar-resolvido", nome);
}

export function confirmarResolucaoChamado(numero: number, nome?: string | null) {
  return postAcaoChamado(numero, "confirmar-resolucao", nome);
}

export function reabrirChamado(numero: number, nome?: string | null) {
  return postAcaoChamado(numero, "reabrir", nome);
}

export function fecharChamado(numero: number, nome?: string | null) {
  return postAcaoChamado(numero, "fechar", nome);
}

/* Pausa: observação obrigatória (vai para o histórico e para o e-mail do solicitante). */
/* `motivo` = observação (obrigatória); `motivoPausaId` = motivo cadastrado do setor (opcional). */
export async function pausarChamado(
  numero: number,
  motivo: string,
  motivoPausaId?: string | null
): Promise<ApiEnvelope<Chamado>> {
  const response = await fetch(`/api/chamados/${numero}/pausar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ motivo, motivoPausaId: motivoPausaId || undefined }),
  });
  return parseResponse(response);
}

/* Bens patrimoniais no ERP (campo "Nº de patrimônio"); `empresa` = código da empresa do chamado. */
export async function buscarBensErpChamado(termo: string, empresa?: string | null): Promise<ApiEnvelope<BemErp[]>> {
  const query = new URLSearchParams({ q: termo });
  if (empresa) query.set("empresa", empresa);
  const response = await fetch(`/api/chamados/bens?${query.toString()}`);
  return parseResponse(response);
}

/* Motivos de pausa ativos do setor do chamado (tela de pausar). */
export async function listarMotivosPausaDoChamado(numero: number): Promise<ApiEnvelope<OpcaoMotivoPausa[]>> {
  const response = await fetch(`/api/chamados/${numero}/motivos-pausa`);
  return parseResponse(response);
}

/* Retomada: observação opcional. */
export async function retomarChamado(numero: number, observacao: string): Promise<ApiEnvelope<Chamado>> {
  const response = await fetch(`/api/chamados/${numero}/retomar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ observacao }),
  });
  return parseResponse(response);
}

export async function transferirChamado(
  numero: number,
  dados: { setorId: string; atendenteUsuarioId: string | null }
): Promise<ApiEnvelope<Chamado>> {
  const response = await fetch(`/api/chamados/${numero}/transferir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function excluirChamado(numero: number): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/chamados/${numero}`, {
    method: "DELETE",
  });
  return parseResponse(response);
}

export async function listarAtendentesDoSetor(setorId: string): Promise<ChamadosAtendente[]> {
  const response = await fetch(`/api/chamados/atendentes?setorId=${encodeURIComponent(setorId)}`);
  const body = await parseResponse<ChamadosAtendente[]>(response);
  return body.data ?? [];
}

/*
 * Busca por título/descrição usada em /chamados/consultar — sem
 * sessão só traz chamados marcados como públicos; logado, também
 * traz os do próprio usuário (ver pesquisarChamados no backend).
 */
export async function pesquisarChamados(
  termo: string
): Promise<ApiEnvelope<ChamadoResumo[]>> {
  const response = await fetch(`/api/chamados/pesquisar?q=${encodeURIComponent(termo)}`);
  return parseResponse(response);
}

export interface FilaAtendimentoData {
  itens: ChamadoResumoFila[];
  total: number;
  pagina: number;
  totalPaginas: number;
}

export async function listarFilaAtendimento(params: {
  status?: StatusChamado;
  prioridade?: PrioridadeChamado;
  busca?: string;
  setorId?: string;
  empresa?: string;
  unidadeId?: string;
  departamento?: string;
  categoriaId?: string;
  /* Id do usuário ou "sem" (chamados sem atendente). */
  atendente?: string;
  pagina?: number;
  porPagina?: number;
}): Promise<ApiEnvelope<FilaAtendimentoData>> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.prioridade) query.set("prioridade", params.prioridade);
  if (params.busca) query.set("busca", params.busca);
  if (params.setorId) query.set("setorId", params.setorId);
  if (params.empresa) query.set("empresa", params.empresa);
  if (params.unidadeId) query.set("unidadeId", params.unidadeId);
  if (params.departamento) query.set("departamento", params.departamento);
  if (params.categoriaId) query.set("categoriaId", params.categoriaId);
  if (params.atendente) query.set("atendente", params.atendente);
  if (params.pagina) query.set("pagina", String(params.pagina));
  if (params.porPagina) query.set("porPagina", String(params.porPagina));

  const response = await fetch(`/api/chamados/fila?${query.toString()}`);
  return parseResponse(response);
}

export interface FiltrosDashboardParams {
  setorId?: string;
  empresa?: string;
  unidadeId?: string;
  departamento?: string;
  categoriaId?: string;
  dataInicial?: string;
  dataFinal?: string;
}

function queryFiltrosDashboard(params: FiltrosDashboardParams): string {
  const query = new URLSearchParams();
  if (params.setorId) query.set("setorId", params.setorId);
  if (params.empresa) query.set("empresa", params.empresa);
  if (params.unidadeId) query.set("unidadeId", params.unidadeId);
  if (params.departamento) query.set("departamento", params.departamento);
  if (params.categoriaId) query.set("categoriaId", params.categoriaId);
  if (params.dataInicial) query.set("dataInicial", params.dataInicial);
  if (params.dataFinal) query.set("dataFinal", params.dataFinal);
  return query.toString();
}

export async function buscarEstatisticasChamados(
  params: FiltrosDashboardParams
): Promise<ApiEnvelope<EstatisticasChamados>> {
  const response = await fetch(`/api/chamados/dashboard?${queryFiltrosDashboard(params)}`);
  return parseResponse(response);
}

/* BI de chamados para TV (rota pública); setor opcional restringe a um setor. */
export async function buscarPainelTvChamados(setor: string | null): Promise<ApiEnvelope<PainelTvChamados>> {
  const query = setor ? `?setor=${encodeURIComponent(setor)}` : "";
  const response = await fetch(`/api/chamados/tv${query}`, { cache: "no-store" });
  return parseResponse(response);
}

/* Lista de chamados do relatório exportado -- mesmos filtros do dashboard. */
export async function buscarRelatorioChamados(
  params: FiltrosDashboardParams
): Promise<ApiEnvelope<RelatorioChamados>> {
  const response = await fetch(`/api/chamados/dashboard/relatorio?${queryFiltrosDashboard(params)}`);
  return parseResponse(response);
}

/* =========================================================
   ADMIN — atendentes de chamados
   ========================================================= */

export async function listarAtendentesChamados(): Promise<ChamadosAtendente[]> {
  const response = await fetch("/api/admin/chamados/atendentes");
  const body = await parseResponse<ChamadosAtendente[]>(response);
  return body.data ?? [];
}

export async function adicionarAtendenteChamados(dados: {
  usuarioId: string;
  setorId: string;
}): Promise<ApiEnvelope<ChamadosAtendente>> {
  const response = await fetch("/api/admin/chamados/atendentes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function removerAtendenteChamados(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/chamados/atendentes/${id}`, {
    method: "DELETE",
  });
  return parseResponse(response);
}

export async function listarVisualizadoresDashboardChamados(): Promise<VisualizadorDashboardChamados[]> {
  const response = await fetch("/api/admin/chamados/visualizadores-dashboard");
  const body = await parseResponse<VisualizadorDashboardChamados[]>(response);
  return body.data ?? [];
}

export async function adicionarVisualizadorDashboardChamados(dados: {
  usuarioId: string;
  setorId: string;
}): Promise<ApiEnvelope<VisualizadorDashboardChamados>> {
  const response = await fetch("/api/admin/chamados/visualizadores-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function removerVisualizadorDashboardChamados(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/chamados/visualizadores-dashboard/${id}`, { method: "DELETE" });
  return parseResponse(response);
}

export async function listarSetoresAceiteChamados(): Promise<SetorAceiteChamados[]> {
  const response = await fetch("/api/admin/chamados/setores");
  const body = await parseResponse<SetorAceiteChamados[]>(response);
  return body.data ?? [];
}

export async function atualizarAceiteChamadosSetor(
  setorId: string,
  aceitaChamados: boolean
): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/chamados/setores/${setorId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aceitaChamados }),
  });
  return parseResponse(response);
}

/* null = volta ao padrão geral; 0 = o setor não fecha sozinho; > 0 = horas. */
export async function atualizarAutoResolucaoSetor(
  setorId: string,
  autoResolucaoHoras: number | null
): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/chamados/setores/${setorId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ autoResolucaoHoras }),
  });
  return parseResponse(response);
}

/* =========================================================
   ADMIN — categorias de chamados
   ========================================================= */

export async function listarCategoriasChamados(): Promise<CategoriaChamado[]> {
  const response = await fetch("/api/admin/chamados/categorias");
  const body = await parseResponse<CategoriaChamado[]>(response);
  return body.data ?? [];
}

export async function criarCategoriaChamados(dados: {
  setorId: string;
  nome: string;
  ordem: number;
}): Promise<ApiEnvelope<CategoriaChamado>> {
  const response = await fetch("/api/admin/chamados/categorias", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function atualizarCategoriaChamados(
  id: string,
  dados: { nome?: string; ordem?: number; ativo?: boolean }
): Promise<ApiEnvelope<CategoriaChamado>> {
  const response = await fetch(`/api/admin/chamados/categorias/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function excluirCategoriaChamados(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/chamados/categorias/${id}`, {
    method: "DELETE",
  });
  return parseResponse(response);
}

/* =========================================================
   ADMIN — motivos de pausa
   ========================================================= */

export async function listarMotivosPausaChamados(): Promise<MotivoPausaChamado[]> {
  const response = await fetch("/api/admin/chamados/motivos-pausa");
  const body = await parseResponse<MotivoPausaChamado[]>(response);
  return body.data ?? [];
}

export async function criarMotivoPausaChamados(dados: {
  setorId: string;
  nome: string;
  ordem: number;
}): Promise<ApiEnvelope<MotivoPausaChamado>> {
  const response = await fetch("/api/admin/chamados/motivos-pausa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function atualizarMotivoPausaChamados(
  id: string,
  dados: { nome?: string; ordem?: number; ativo?: boolean }
): Promise<ApiEnvelope<MotivoPausaChamado>> {
  const response = await fetch(`/api/admin/chamados/motivos-pausa/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse(response);
}

export async function excluirMotivoPausaChamados(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/chamados/motivos-pausa/${id}`, {
    method: "DELETE",
  });
  return parseResponse(response);
}

/* =========================================================
   ADMIN — notificações por e-mail
   ========================================================= */

export async function listarNotificacoesEmailChamados(filtros: {
  chamadoNumero?: number;
  evento?: EventoNotificacaoChamado;
  sucesso?: boolean;
  pagina: number;
  porPagina: number;
}): Promise<{ itens: NotificacaoEmailChamado[]; total: number } | null> {
  const params = new URLSearchParams();
  if (filtros.chamadoNumero !== undefined) params.set("chamadoNumero", String(filtros.chamadoNumero));
  if (filtros.evento) params.set("evento", filtros.evento);
  if (filtros.sucesso !== undefined) params.set("sucesso", String(filtros.sucesso));
  params.set("pagina", String(filtros.pagina));
  params.set("porPagina", String(filtros.porPagina));

  const response = await fetch(`/api/admin/chamados/notificacoes-email?${params.toString()}`);
  const body = await parseResponse<{ itens: NotificacaoEmailChamado[]; total: number }>(response);
  return body.data ?? null;
}
