import type { OrdemProducaoResumo, RecursoOrdem } from "../types/ordemProducao.types";

const numeroFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const minutosFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function formatarNumero(valor: number | null): string {
  return valor === null ? "-" : numeroFormatter.format(valor);
}

/* Minutos legíveis no chão de fábrica: "17,2 min", "2 h 15 min". */
export function formatarMinutos(minutos: number | null): string {
  if (minutos === null) return "-";
  if (minutos < 60) return `${minutosFormatter.format(minutos)} min`;
  const total = Math.round(minutos);
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  return resto ? `${horas} h ${resto} min` : `${horas} h`;
}

/* Tempo em minutos quando a unidade é de tempo; senão o valor original com a unidade (ex.: "3 UN"). */
export function formatarTempo(minutos: number | null, original: number | null, unidade: string | null): string {
  if (minutos !== null) return formatarMinutos(minutos);
  if (original === null) return "-";
  return `${formatarNumero(original)}${unidade ? ` ${unidade}` : ""}`;
}

/*
 * Datas do ERP chegam como texto ISO local, sem fuso ("2026-11-30T08:06:55").
 * Formata pelo próprio texto, sem passar por Date: "2026-12-01" num Date
 * vira meia-noite UTC e, aqui (UTC-3), o dia anterior.
 */
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/;

export function formatarData(valor: string | null, comHora = false): string {
  if (!valor) return "-";
  const m = ISO.exec(valor);
  if (!m) return valor;
  const data = `${m[3]}/${m[2]}/${m[1]}`;
  if (!comHora || !m[4] || (m[4] === "00" && m[5] === "00")) return data;
  return `${data} ${m[4]}:${m[5]}`;
}

/* "AAAA-MM-DD" de hoje no fuso local, para comparar com as datas do ERP como texto. */
function hojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type VarianteSituacao = "neutral" | "info" | "success" | "warning" | "danger";

/* Códigos de situação da API do ERP (OP, operação do roteiro e demanda). */
const SITUACOES: Record<string, { rotulo: string; variante: VarianteSituacao }> = {
  ABERTA: { rotulo: "Em aberto", variante: "info" },
  ENCERRADA: { rotulo: "Encerrada", variante: "success" },
  NAO_INICIADA: { rotulo: "Não iniciada", variante: "neutral" },
  INICIADA: { rotulo: "Iniciada", variante: "info" },
  CONCLUIDA: { rotulo: "Concluída", variante: "success" },
  PENDENTE: { rotulo: "Pendente", variante: "warning" },
  PARCIAL: { rotulo: "Parcial", variante: "info" },
  ATENDIDA: { rotulo: "Atendida", variante: "success" },
};

export function situacaoInfo(codigo: string | null, descricao?: string | null): { rotulo: string; variante: VarianteSituacao } | null {
  if (!codigo && !descricao) return null;
  const conhecida = codigo ? SITUACOES[codigo.toUpperCase()] : undefined;
  return {
    rotulo: descricao ?? conhecida?.rotulo ?? codigo ?? "",
    variante: conhecida?.variante ?? "neutral",
  };
}

/* Prazo da OP: entrega do pedido, ou o fim previsto quando não há (empresa 2). */
export function prazoOrdem(ordem: OrdemProducaoResumo): string | null {
  return ordem.dtEntrega ?? ordem.dtFimPrev;
}

/* Prazo já passou e a OP continua aberta com saldo. */
export function ordemAtrasada(ordem: OrdemProducaoResumo): boolean {
  const prazo = prazoOrdem(ordem);
  if (!prazo || ordem.situacao === "ENCERRADA") return false;
  if (ordem.qtdeSaldo !== null && ordem.qtdeSaldo <= 0) return false;
  return prazo.slice(0, 10) < hojeIso();
}

export function percentualProduzido(ordem: OrdemProducaoResumo): number | null {
  if (!ordem.qtde || ordem.qtdeProduzida === null) return null;
  return Math.max(0, Math.min(100, Math.round((ordem.qtdeProduzida / ordem.qtde) * 100)));
}

export function formatarRecursos(recursos: RecursoOrdem[]): string {
  return recursos.map((r) => r.descRecurso ?? r.codRecurso).filter(Boolean).join(", ") || "-";
}

export function juntar(...partes: (string | null | undefined)[]): string {
  return partes.filter(Boolean).join(" - ") || "-";
}
