import type {
  Catraca,
  ExecucaoCatraca,
  CategoriaEvento,
  FuncionarioSiaCatraca,
  MapaEventos,
  PassagensExportacao,
  PassagensPaginadas,
  PessoaCatraca,
  ResultadoTesteCatraca,
  ResumoExecucao,
} from "../types/catracas.types";

export interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

async function parseResponse<T>(response: Response): Promise<ApiEnvelope<T>> {
  try {
    return (await response.json()) as ApiEnvelope<T>;
  } catch {
    return { ok: false, message: "Resposta inválida do servidor." };
  }
}

function enviarJson(url: string, method: string, dados?: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: dados === undefined ? undefined : { "Content-Type": "application/json" },
    body: dados === undefined ? undefined : JSON.stringify(dados),
  });
}

export interface DadosCatraca {
  nome: string;
  host: string;
  usuario: string;
  senha: string | null;
  intervaloMinutos: number | null;
  intervaloPassagensMinutos: number | null;
  empresas: string[];
}

export async function listarCatracasAdmin(): Promise<ApiEnvelope<Catraca[]>> {
  return parseResponse(await fetch("/api/admin/catracas", { cache: "no-store" }));
}

export async function criarCatracaAdmin(dados: DadosCatraca): Promise<ApiEnvelope<Catraca>> {
  return parseResponse(await enviarJson("/api/admin/catracas", "POST", dados));
}

export async function atualizarCatracaAdmin(
  id: string,
  dados: Partial<DadosCatraca> & { ativo?: boolean }
): Promise<ApiEnvelope<Catraca>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/${id}`, "PUT", dados));
}

export async function excluirCatracaAdmin(id: string): Promise<ApiEnvelope<void>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/${id}`, "DELETE"));
}

export async function testarConexaoCatracaAdmin(dados: {
  id?: string;
  host: string;
  usuario: string;
  senha?: string;
}): Promise<ApiEnvelope<ResultadoTesteCatraca>> {
  return parseResponse(await enviarJson("/api/admin/catracas/testar-conexao", "POST", dados));
}

export async function sincronizarCatracaAdmin(id: string): Promise<ApiEnvelope<void>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/${id}/sincronizar`, "POST"));
}

export async function buscarColaboradoresCatracaAdmin(
  id: string,
  busca: string
): Promise<ApiEnvelope<FuncionarioSiaCatraca[]>> {
  return parseResponse(
    await fetch(`/api/admin/catracas/${id}/colaboradores?busca=${encodeURIComponent(busca)}`, { cache: "no-store" })
  );
}

/* Só as pessoas escolhidas; espera terminar e devolve o resumo. */
export async function sincronizarPessoasCatracaAdmin(
  id: string,
  pessoas: { codEmpresa: string; codFuncionario: number; nome: string }[]
): Promise<ApiEnvelope<ResumoExecucao>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/${id}/sincronizar`, "POST", { pessoas }));
}

/* Só as passagens (eventos), sem mexer em pessoas. */
export async function coletarPassagensCatracaAdmin(id: string): Promise<ApiEnvelope<{ novas: number }>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/${id}/coletar-passagens`, "POST"));
}

export async function cancelarSincronizacaoCatracaAdmin(id: string): Promise<ApiEnvelope<void>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/${id}/sincronizar`, "DELETE"));
}

export async function listarPessoasCatracaAdmin(id: string): Promise<ApiEnvelope<PessoaCatraca[]>> {
  return parseResponse(await fetch(`/api/admin/catracas/${id}/pessoas`, { cache: "no-store" }));
}

export async function listarExecucoesCatracasAdmin(catracaId?: string): Promise<ApiEnvelope<ExecucaoCatraca[]>> {
  const query = catracaId ? `?catracaId=${encodeURIComponent(catracaId)}` : "";
  return parseResponse(await fetch(`/api/admin/catracas/execucoes${query}`, { cache: "no-store" }));
}

export async function listarPassagensAdmin(filtros: {
  catracaId?: string;
  busca?: string;
  de?: string;
  ate?: string;
  evento?: CategoriaEvento | "sem_descricao";
  pagina?: number;
}): Promise<ApiEnvelope<PassagensPaginadas>> {
  const params = new URLSearchParams();
  if (filtros.catracaId) params.set("catracaId", filtros.catracaId);
  if (filtros.busca) params.set("busca", filtros.busca);
  if (filtros.de) params.set("de", filtros.de);
  if (filtros.ate) params.set("ate", filtros.ate);
  if (filtros.evento) params.set("evento", filtros.evento);
  params.set("pagina", String(filtros.pagina ?? 1));
  return parseResponse(await fetch(`/api/admin/catracas/passagens?${params.toString()}`, { cache: "no-store" }));
}

export async function listarEventosCatracasAdmin(): Promise<ApiEnvelope<MapaEventos>> {
  return parseResponse(await fetch("/api/admin/catracas/eventos", { cache: "no-store" }));
}

export async function salvarEventoCatracaAdmin(
  codigo: number,
  dados: { descricao: string; categoria: CategoriaEvento }
): Promise<ApiEnvelope<void>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/eventos/${codigo}`, "PUT", dados));
}

export async function excluirEventoCatracaAdmin(codigo: number): Promise<ApiEnvelope<void>> {
  return parseResponse(await enviarJson(`/api/admin/catracas/eventos/${codigo}`, "DELETE"));
}

/* Mesmos filtros da lista, sem paginação (até o teto do servidor), para o PDF/Excel. */
export async function listarPassagensExportacaoAdmin(filtros: {
  catracaId?: string;
  busca?: string;
  de?: string;
  ate?: string;
  evento?: CategoriaEvento | "sem_descricao";
}): Promise<ApiEnvelope<PassagensExportacao>> {
  const params = new URLSearchParams({ exportar: "1" });
  if (filtros.catracaId) params.set("catracaId", filtros.catracaId);
  if (filtros.busca) params.set("busca", filtros.busca);
  if (filtros.de) params.set("de", filtros.de);
  if (filtros.ate) params.set("ate", filtros.ate);
  if (filtros.evento) params.set("evento", filtros.evento);
  return parseResponse(await fetch(`/api/admin/catracas/passagens?${params.toString()}`, { cache: "no-store" }));
}

/* Empresas do portal (o código é o FUN_CODEMP do SIA). */
export async function listarEmpresasParaCatraca(): Promise<{ codigo: string; nome: string }[]> {
  const resposta = await parseResponse<{ codigo: string | null; nome: string; ativa: boolean }[]>(
    await fetch("/api/admin/empresas", { cache: "no-store" })
  );
  return (resposta.data ?? [])
    .filter((empresa) => empresa.ativa && empresa.codigo)
    .map((empresa) => ({ codigo: String(empresa.codigo).trim(), nome: empresa.nome }));
}
