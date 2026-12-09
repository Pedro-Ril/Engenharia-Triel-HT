import type { PeriodoWidget, PresetPeriodo } from "../types/paineis-bi.types";

/*
 * Datas dos Painéis BI sempre como "YYYY-MM-DD" no fuso local -- nunca via
 * toISOString(), que em UTC-3 vira o dia seguinte à noite.
 */

export interface IntervaloDatas {
  dtInicio: string;
  dtFim: string;
}

function pad(valor: number): string {
  return String(valor).padStart(2, "0");
}

export function dataIso(data: Date): string {
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`;
}

function primeiroDia(ano: number, mes: number): Date {
  return new Date(ano, mes, 1);
}

function ultimoDia(ano: number, mes: number): Date {
  return new Date(ano, mes + 1, 0);
}

export const ROTULOS_PRESET: Record<PresetPeriodo, string> = {
  mes_atual: "Mês atual",
  mes_anterior: "Mês anterior",
  ano_atual: "Ano atual",
  ultimos_12_meses: "Últimos 12 meses",
  todos: "Tudo em aberto",
  personalizado: "Personalizado",
};

/* null = sem período ("todos") ou personalizado (quem chama usa as datas digitadas). */
export function intervaloDoPreset(preset: PresetPeriodo, hoje = new Date()): IntervaloDatas | null {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();

  switch (preset) {
    case "mes_atual":
      return { dtInicio: dataIso(primeiroDia(ano, mes)), dtFim: dataIso(ultimoDia(ano, mes)) };
    case "mes_anterior":
      return { dtInicio: dataIso(primeiroDia(ano, mes - 1)), dtFim: dataIso(ultimoDia(ano, mes - 1)) };
    case "ano_atual":
      return { dtInicio: dataIso(primeiroDia(ano, 0)), dtFim: dataIso(ultimoDia(ano, 11)) };
    case "ultimos_12_meses":
      /* Os 11 meses fechados anteriores + o mês atual inteiro. */
      return { dtInicio: dataIso(primeiroDia(ano, mes - 11)), dtFim: dataIso(ultimoDia(ano, mes)) };
    default:
      return null;
  }
}

/* Período fixo de um widget/indicador; null = usa o da barra de filtros ou nenhum. */
export function intervaloDoWidget(periodo: PeriodoWidget, hoje = new Date()): IntervaloDatas | null {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();

  switch (periodo) {
    case "mes_atual":
      return intervaloDoPreset("mes_atual", hoje);
    case "ano_atual":
      return intervaloDoPreset("ano_atual", hoje);
    case "proximos_30_dias":
    case "proximos_90_dias": {
      /* De hoje até hoje + N dias (inclui o que vence hoje). */
      const dias = periodo === "proximos_30_dias" ? 30 : 90;
      const fim = new Date(ano, mes, hoje.getDate() + dias);
      return { dtInicio: dataIso(new Date(ano, mes, hoje.getDate())), dtFim: dataIso(fim) };
    }
    case "proximos_12_meses":
      return { dtInicio: dataIso(primeiroDia(ano, mes)), dtFim: dataIso(ultimoDia(ano, mes + 11)) };
    default:
      return null;
  }
}

/*
 * Mesmo período, um ano antes (comparação "vs ano anterior"). 29/02 vira
 * 28/02; o fim de mês continua fim de mês (fev/2025 tem 28 dias).
 */
export function intervaloAnoAnterior(intervalo: IntervaloDatas): IntervaloDatas {
  const deslocar = (iso: string, fimDeMes: boolean) => {
    const [ano, mes, dia] = iso.split("-").map(Number);
    const ultimo = ultimoDia(ano - 1, mes - 1).getDate();
    const ehUltimoDia = dia === ultimoDia(ano, mes - 1).getDate();
    return dataIso(new Date(ano - 1, mes - 1, fimDeMes && ehUltimoDia ? ultimo : Math.min(dia, ultimo)));
  };
  return { dtInicio: deslocar(intervalo.dtInicio, false), dtFim: deslocar(intervalo.dtFim, true) };
}

/* "2026-03" -> intervalo do mês inteiro; null se o texto não for um mês válido. */
export function intervaloDoMes(anoMes: string): IntervaloDatas | null {
  const casamento = /^(\d{4})-(\d{2})$/.exec(anoMes.trim());
  if (!casamento) return null;
  const ano = Number(casamento[1]);
  const mes = Number(casamento[2]) - 1;
  if (mes < 0 || mes > 11) return null;
  return { dtInicio: dataIso(primeiroDia(ano, mes)), dtFim: dataIso(ultimoDia(ano, mes)) };
}

export function dataIsoValida(valor: string | null | undefined): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [ano, mes, dia] = valor.split("-").map(Number);
  const data = new Date(ano, mes - 1, dia);
  return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
}

/* Meses entre duas datas ISO, contando os dois extremos (jan a dez = 12). */
export function mesesNoIntervalo(dtInicio: string, dtFim: string): number {
  const [anoI, mesI] = dtInicio.split("-").map(Number);
  const [anoF, mesF] = dtFim.split("-").map(Number);
  return (anoF - anoI) * 12 + (mesF - mesI) + 1;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/* "2026-03" -> "mar/26"; "2026" -> "2026"; "2026-03-15" -> "15/03". */
export function rotuloTempo(valor: string, curto = true): string {
  const mes = /^(\d{4})-(\d{2})$/.exec(valor);
  if (mes) {
    const nome = MESES[Number(mes[2]) - 1] ?? mes[2];
    return `${nome}/${curto ? mes[1].slice(2) : mes[1]}`;
  }
  const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (dia) return curto ? `${dia[3]}/${dia[2]}` : `${dia[3]}/${dia[2]}/${dia[1]}`;
  return valor;
}

/* "2026-01-01" -> "01/01/2026". */
export function dataBr(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

export function descreverIntervalo(dtInicio: string | null, dtFim: string | null): string {
  if (!dtInicio || !dtFim) return "Tudo em aberto (sem período)";
  return `${dataBr(dtInicio)} a ${dataBr(dtFim)}`;
}
