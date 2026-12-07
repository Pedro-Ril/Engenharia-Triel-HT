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

/*
 * Ordem do status no fluxo; fechado é o cinza neutro de propósito (encerrado).
 * Pausado (rosa) fica entre laranja e roxo -- validado contra os dois vizinhos.
 */
export const CORES_STATUS: Record<string, string> = {
  aberto: "#257de0",
  em_andamento: "#f47230",
  pausado: "#e24d8b",
  aguardando_confirmacao: "#6a4ce2",
  resolvido: "#00a888",
  fechado: "#5b6472",
};

/*
 * Prioridade vai do frio ao quente (baixa → urgente), para a gravidade
 * saltar aos olhos. Validada: vizinhas separadas para daltonismo e visão
 * normal; o nome de cada prioridade fica no eixo.
 */
export const CORES_PRIORIDADE: Record<string, string> = {
  baixa: "#6aabf1",
  media: "#2370cd",
  alta: "#f47230",
  urgente: "#b3261e",
};

/*
 * Gráficos de barras de uma série só: cada gráfico com a sua cor da paleta
 * categórica (todos no mesmo azul ficava monótono). Dentro de um gráfico é
 * uma cor só -- quem identifica cada barra é o eixo.
 */
export const CORES_BARRAS = {
  setor: "#257de0",
  atendente: "#6a4ce2",
  empresa: "#00a888",
  unidade: "#f47230",
  departamento: "#e24d8b",
  categoria: "#d28e05",
} as const;

export const COR_TEXTO_GRAFICO = "var(--text-soft)";
