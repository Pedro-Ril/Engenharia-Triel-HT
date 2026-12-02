import type { BuscaEquipamento, OrdemProducaoDetalhe, OrdensAbertas } from "../types/ordemProducao.types";

interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

async function parseResponse<T>(response: Response): Promise<ApiEnvelope<T>> {
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!json) return { ok: false, message: `Resposta inválida do servidor (HTTP ${response.status}).` };
  return json;
}

/* A empresa não vai daqui: o servidor usa a do cadastro do usuário. */
export async function listarOrdensAbertas(codItem: string): Promise<ApiEnvelope<OrdensAbertas>> {
  const response = await fetch(`/api/ordem-producao/abertas?codItem=${encodeURIComponent(codItem)}`);
  return parseResponse(response);
}

export async function buscarItemNoEquipamento(
  numEquipamento: string,
  codItem: string
): Promise<ApiEnvelope<BuscaEquipamento>> {
  const response = await fetch(
    `/api/ordem-producao/equipamento/${encodeURIComponent(numEquipamento)}?codItem=${encodeURIComponent(codItem)}`
  );
  return parseResponse(response);
}

export async function buscarOrdemProducao(numOrdem: string): Promise<ApiEnvelope<OrdemProducaoDetalhe>> {
  const response = await fetch(`/api/ordem-producao/${encodeURIComponent(numOrdem)}`);
  return parseResponse(response);
}
