/*
 * Cores dos gráficos de chamados (Dashboard e visão "Gráfico" da fila).
 *
 * Validadas para claro (#ffffff) e escuro (#1f2124): separação para
 * daltonismo e visão normal entre fatias vizinhas, faixa de luminosidade
 * que funciona nos dois temas. Os tons antigos (verde-escuro, ferrugem)
 * ficavam apagados e o verde x laranja se confundiam para daltônicos.
 *
 * Texto (legenda, rótulos) nunca usa a cor da série -- fica nos tokens
 * de texto (ver COR_TEXTO_GRAFICO).
 */

/* Ordem do status no fluxo; fechado é o cinza neutro de propósito (encerrado). */
export const CORES_STATUS: Record<string, string> = {
  aberto: "#257de0",
  em_andamento: "#f47230",
  aguardando_confirmacao: "#6a4ce2",
  resolvido: "#00a888",
  fechado: "#5b6472",
};

/*
 * Prioridade é ordenada (baixa → urgente): rampa de um tom só, do claro
 * ao escuro. O nome da prioridade já está no eixo, a cor só reforça a escala.
 */
export const CORES_PRIORIDADE: Record<string, string> = {
  baixa: "#84b9f3",
  media: "#519ced",
  alta: "#2370cd",
  urgente: "#1757ac",
};

/* Barras de uma série só (por setor, atendente, empresa...): uma cor, o eixo identifica cada barra. */
export const COR_SERIE_UNICA = "#257de0";

export const COR_TEXTO_GRAFICO = "var(--text-soft)";
