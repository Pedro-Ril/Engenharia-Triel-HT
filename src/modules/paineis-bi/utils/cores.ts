import type { CorRgb } from "@/lib/pdf/padrao-portal";

/*
 * Cores dos gráficos dos Painéis BI.
 *
 * Paleta categórica validada (scripts do dataviz) para claro (#ffffff) e
 * escuro (#1f2124): faixa de luminosidade e croma OK nos dois, separação
 * para daltonismo entre vizinhas >= 10,7 (ΔE OKLab) e visão normal >= 22.
 * Laranja/âmbar (claro) e roxo (escuro) ficam abaixo de 3:1 contra o
 * fundo -- por isso todo gráfico tem legenda com o nome e a visão em
 * tabela (menu do widget).
 *
 * A cor segue a ENTIDADE (empresa X é sempre a mesma cor no painel), nunca
 * a posição: ver corDaSerie.
 */
export const PALETA_CATEGORICA = ["#257de0", "#f47230", "#00a888", "#6a4ce2", "#e24d8b", "#d28e05"] as const;

/* A partir da 7ª série a cor se repetiria: vira "Outros" (cinza neutro). */
export const COR_OUTROS = "#7b8494";

/* Barra de uma série só (ranking, UF, portador): a cor principal. */
export const COR_SERIE_UNICA = PALETA_CATEGORICA[0];

export const COR_TEXTO_GRAFICO = "var(--text-soft)";
export const COR_GRADE_GRAFICO = "var(--border-soft)";

/*
 * Empresa sempre com a mesma cor em qualquer painel (pelo código do ERP),
 * para "Usitec é verde" valer no Faturamento e no Contas a receber.
 */
const COR_FIXA_EMPRESA: Record<string, string> = {
  "2": PALETA_CATEGORICA[0],
  "10": PALETA_CATEGORICA[1],
  "25": PALETA_CATEGORICA[4],
  "30": PALETA_CATEGORICA[2],
  "40": PALETA_CATEGORICA[3],
};

export function corDaSerie(dimensao: string, codigo: string, indice: number): string {
  if (dimensao === "empresa" && COR_FIXA_EMPRESA[codigo]) return COR_FIXA_EMPRESA[codigo];
  return indice < PALETA_CATEGORICA.length ? PALETA_CATEGORICA[indice] : COR_OUTROS;
}

export function hexParaRgb(hex: string): CorRgb {
  const limpo = hex.replace("#", "");
  return [
    parseInt(limpo.slice(0, 2), 16),
    parseInt(limpo.slice(2, 4), 16),
    parseInt(limpo.slice(4, 6), 16),
  ];
}
