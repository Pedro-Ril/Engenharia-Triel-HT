import type { CategoriaEvento } from "../types/catracas.types";

type VarianteBadge = "neutral" | "success" | "info" | "warning" | "danger" | "primary";

/* Rótulo e cor de cada categoria de evento (aba Eventos e lista de passagens). */
export const CATEGORIAS_EVENTO: { valor: CategoriaEvento; label: string; variant: VarianteBadge }[] = [
  { valor: "entrada", label: "Entrada", variant: "success" },
  { valor: "saida", label: "Saída", variant: "info" },
  { valor: "bloqueado", label: "Bloqueado", variant: "danger" },
  { valor: "funcao", label: "Função", variant: "neutral" },
  { valor: "outro", label: "Outro", variant: "neutral" },
];

export function categoriaEvento(valor: CategoriaEvento | null) {
  return CATEGORIAS_EVENTO.find((categoria) => categoria.valor === valor) ?? null;
}
