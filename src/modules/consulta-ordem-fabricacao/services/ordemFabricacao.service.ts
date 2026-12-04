import type { OrdensDoTipo } from "../types/ordemFabricacao.types";

const API_BASE = "/api/consulta-ordem-fabricacao";

interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

/* Planilhas do número em todos os tipos de produto, agrupadas por tipo. */
export async function buscarOrdensFabricacao(numero: string): Promise<OrdensDoTipo[]> {
  const params = new URLSearchParams({ numero });
  const response = await fetch(`${API_BASE}/buscar?${params}`, { cache: "no-store" });
  const corpo = (await response.json().catch(() => null)) as ApiEnvelope<OrdensDoTipo[]> | null;

  if (!response.ok || !corpo?.ok) {
    throw new Error(corpo?.message || "Não foi possível buscar a ordem de fabricação.");
  }

  return corpo.data ?? [];
}

/* Bytes do PDF gerado agora a partir da planilha (o servidor converte a cada exibição). */
export async function buscarPdfOrdemFabricacao(tipoId: string, arquivo: string): Promise<ArrayBuffer> {
  const params = new URLSearchParams({ tipo: tipoId, arquivo });
  const response = await fetch(`${API_BASE}/pdf?${params}`, { cache: "no-store" });

  if (!response.ok) {
    const corpo = (await response.json().catch(() => null)) as ApiEnvelope<never> | null;
    throw new Error(corpo?.message || "Não foi possível gerar o PDF da ordem.");
  }

  return response.arrayBuffer();
}
