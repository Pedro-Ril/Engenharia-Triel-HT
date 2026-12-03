import type {
  EnvioHome,
  ResumoAcessosTransferencia,
  SituacaoHome,
  Transferencia,
  TransferenciaCriada,
} from "../types/transferencia.types";

interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

export async function listarMinhasTransferencias(): Promise<Transferencia[]> {
  const response = await fetch("/api/transferencia-arquivos/minhas");
  const body: ApiEnvelope<Transferencia[]> = await response.json();
  return body.data ?? [];
}

export async function excluirTransferencia(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/transferencia-arquivos/minhas/${id}`, { method: "DELETE" });
  return response.json();
}

export async function editarExpiracaoTransferencia(
  id: string,
  dados: { duracaoQuantidade: number; duracaoUnidade: "horas" | "dias" }
): Promise<ApiEnvelope<Transferencia>> {
  const response = await fetch(`/api/transferencia-arquivos/minhas/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return response.json();
}

export async function expirarTransferenciaAgora(id: string): Promise<ApiEnvelope<Transferencia>> {
  const response = await fetch(`/api/transferencia-arquivos/minhas/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expirarAgora: true }),
  });
  return response.json();
}

export async function reenviarLinkTransferencia(id: string): Promise<ApiEnvelope<Transferencia>> {
  const response = await fetch(`/api/transferencia-arquivos/minhas/${id}/reenviar`, {
    method: "POST",
  });
  return response.json();
}

export async function buscarAcessosTransferencia(
  id: string
): Promise<ResumoAcessosTransferencia | null> {
  const response = await fetch(`/api/transferencia-arquivos/minhas/${id}/acessos`);
  const body: ApiEnvelope<ResumoAcessosTransferencia> = await response.json();
  return body.data ?? null;
}

export interface DadosEnvioTransferencia {
  arquivos: File[];
  duracaoQuantidade: number;
  duracaoUnidade: "horas" | "dias";
  mensagem: string;
  enviarEmail: boolean;
  destinatarioEmail: string;
  onProgresso?: (percentual: number) => void;
}

/*
 * Único upload do portal feito via `XMLHttpRequest` em vez de
 * `fetch` — é o único jeito padrão de ter progresso real de upload no
 * navegador (fetch não expõe isso), necessário aqui porque os arquivos
 * podem ser bem grandes. Os campos de metadado são anexados ao
 * FormData ANTES dos arquivos de propósito: a ordem de `append()` é
 * preservada na codificação multipart, e a rota do servidor só começa
 * a gravar o primeiro arquivo depois de já ter lido (e validado) os
 * campos anteriores.
 */
export function enviarTransferencia(
  dados: DadosEnvioTransferencia
): Promise<ApiEnvelope<TransferenciaCriada>> {
  const formData = new FormData();
  formData.append("duracaoQuantidade", String(dados.duracaoQuantidade));
  formData.append("duracaoUnidade", dados.duracaoUnidade);
  formData.append("mensagem", dados.mensagem);
  formData.append("enviarEmail", String(dados.enviarEmail));
  formData.append("destinatarioEmail", dados.destinatarioEmail);
  for (const arquivo of dados.arquivos) {
    formData.append("arquivo", arquivo);
  }

  return enviarComProgresso("/api/transferencia-arquivos/upload", formData, dados.onProgresso);
}

export async function buscarSituacaoHome(): Promise<SituacaoHome | null> {
  const response = await fetch("/api/transferencia-arquivos/home");
  const body: ApiEnvelope<SituacaoHome> = await response.json();
  return body.data ?? null;
}

export async function salvarPreferenciaHome(salvarNaHome: boolean): Promise<ApiEnvelope<SituacaoHome>> {
  const response = await fetch("/api/transferencia-arquivos/home", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ salvarNaHome }),
  });
  return response.json();
}

/* Sem link: os arquivos vão direto para a pasta pessoal do usuário logado. */
export function enviarParaHome(
  arquivos: File[],
  onProgresso?: (percentual: number) => void
): Promise<ApiEnvelope<EnvioHome>> {
  const formData = new FormData();
  for (const arquivo of arquivos) {
    formData.append("arquivo", arquivo);
  }
  return enviarComProgresso("/api/transferencia-arquivos/home/upload", formData, onProgresso);
}

function enviarComProgresso<T>(
  url: string,
  formData: FormData,
  onProgresso?: (percentual: number) => void
): Promise<ApiEnvelope<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgresso?.(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener("load", () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        resolve({ ok: false, message: "Resposta inválida do servidor." });
      }
    });

    xhr.addEventListener("error", () => {
      resolve({ ok: false, message: "Falha de conexão durante o envio." });
    });

    xhr.send(formData);
  });
}
