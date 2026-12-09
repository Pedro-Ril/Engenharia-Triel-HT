import type { PeriodoWidget } from "../types/paineis-bi.types";

/* Texto que aparece no card/gráfico quando o período dele é fixo (não segue a barra de filtros). */
export const ROTULOS_PERIODO_FIXO: Record<PeriodoWidget, string | null> = {
  filtro: null,
  mes_atual: "mês atual",
  ano_atual: "ano atual",
  proximos_30_dias: "próximos 30 dias",
  proximos_90_dias: "próximos 90 dias",
  proximos_12_meses: "próximos 12 meses",
  nenhum: "tudo em aberto",
};
