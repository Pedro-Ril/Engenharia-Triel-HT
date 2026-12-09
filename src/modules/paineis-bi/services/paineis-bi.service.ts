import type {
  DadosWidget,
  EmpresasUsuarioBi,
  ExportacaoBi,
  FiltrosPainel,
  MetaBi,
  PainelAdmin,
  PermissaoPainelBi,
  ResultadoDetalhe,
} from "../types/paineis-bi.types";

export interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

async function parseResponse<T>(response: Response): Promise<ApiEnvelope<T>> {
  try {
    return (await response.json()) as ApiEnvelope<T>;
  } catch {
    return { ok: false, message: `O servidor respondeu ${response.status}.` };
  }
}

export async function buscarDadosWidget(
  painelChave: string,
  widgetId: string,
  filtros: FiltrosPainel,
  atualizar: boolean,
  signal?: AbortSignal,
  itens?: string[]
): Promise<ApiEnvelope<DadosWidget>> {
  const response = await fetch(
    `/api/paineis-bi/${encodeURIComponent(painelChave)}/widgets/${encodeURIComponent(widgetId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filtros, atualizar, ...(itens ? { itens } : {}) }),
      signal,
    }
  );
  return parseResponse(response);
}

export async function buscarDetalheWidget(
  painelChave: string,
  widgetId: string,
  filtros: FiltrosPainel,
  dimensao: string,
  codigo: string
): Promise<ApiEnvelope<ResultadoDetalhe>> {
  const response = await fetch(
    `/api/paineis-bi/${encodeURIComponent(painelChave)}/widgets/${encodeURIComponent(widgetId)}/detalhe`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filtros, dimensao, codigo }),
    }
  );
  return parseResponse(response);
}

/* Nunca atrapalha a exportação: falha só vai para o console. */
export async function registrarExportacaoPainel(painelChave: string, formato: "pdf" | "excel", filtros: string): Promise<void> {
  try {
    await fetch(`/api/paineis-bi/${encodeURIComponent(painelChave)}/exportacoes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formato, filtros: filtros.slice(0, 2000) }),
    });
  } catch (erro) {
    console.error("Exportação não registrada:", erro);
  }
}

/* ---- Administração ---- */

export async function listarEmpresasUsuariosBi(): Promise<ApiEnvelope<EmpresasUsuarioBi[]>> {
  return parseResponse(await fetch("/api/admin/paineis-bi/empresas-usuarios", { cache: "no-store" }));
}

export async function salvarEmpresasUsuarioBi(usuarioId: string, empresas: number[]): Promise<ApiEnvelope<void>> {
  return parseResponse(
    await fetch("/api/admin/paineis-bi/empresas-usuarios", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId, empresas }),
    })
  );
}

export async function listarMetasBi(ano: number): Promise<ApiEnvelope<MetaBi[]>> {
  return parseResponse(await fetch(`/api/admin/paineis-bi/metas?ano=${ano}`, { cache: "no-store" }));
}

export async function salvarMetasBi(
  ano: number,
  metas: { mes: number; codEmp: number; valor: number | null }[]
): Promise<ApiEnvelope<void>> {
  return parseResponse(
    await fetch("/api/admin/paineis-bi/metas", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ano, metas }),
    })
  );
}

export async function listarExportacoesBi(): Promise<ApiEnvelope<ExportacaoBi[]>> {
  return parseResponse(await fetch("/api/admin/paineis-bi/exportacoes", { cache: "no-store" }));
}

export async function listarPaineisBiAdmin(): Promise<
  ApiEnvelope<{ paineis: PainelAdmin[]; permissoes: PermissaoPainelBi[] }>
> {
  return parseResponse(await fetch("/api/admin/paineis-bi", { cache: "no-store" }));
}

export async function alterarAtivoPainelBi(chave: string, ativo: boolean): Promise<ApiEnvelope<void>> {
  return parseResponse(
    await fetch(`/api/admin/paineis-bi/${encodeURIComponent(chave)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ativo }),
    })
  );
}

export async function reordenarPaineisBi(chaves: string[]): Promise<ApiEnvelope<void>> {
  return parseResponse(
    await fetch("/api/admin/paineis-bi/ordem", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chaves }),
    })
  );
}

export async function concederPainelBi(painelChave: string, usuarioId: string): Promise<ApiEnvelope<PermissaoPainelBi>> {
  return parseResponse(
    await fetch("/api/admin/paineis-bi/permissoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ painelChave, usuarioId }),
    })
  );
}

export async function revogarPainelBi(id: string): Promise<ApiEnvelope<void>> {
  return parseResponse(
    await fetch(`/api/admin/paineis-bi/permissoes/${encodeURIComponent(id)}`, { method: "DELETE" })
  );
}
