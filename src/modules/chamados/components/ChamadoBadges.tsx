import { Badge } from "@/components/ui/Badge";
import type { PrioridadeChamado, StatusChamado } from "../types/chamados.types";

const STATUS_CONFIG: Record<
  StatusChamado,
  { label: string; variant: "neutral" | "success" | "warning" | "danger" | "info" }
> = {
  aberto: { label: "Aberto", variant: "info" },
  em_andamento: { label: "Em andamento", variant: "warning" },
  pausado: { label: "Pausado", variant: "neutral" },
  aguardando_confirmacao: { label: "Aguardando confirmação", variant: "warning" },
  resolvido: { label: "Resolvido", variant: "success" },
  fechado: { label: "Fechado", variant: "neutral" },
};

const PRIORIDADE_CONFIG: Record<
  PrioridadeChamado,
  { label: string; variant: "neutral" | "success" | "warning" | "danger" | "info" }
> = {
  baixa: { label: "Baixa", variant: "neutral" },
  media: { label: "Média", variant: "info" },
  alta: { label: "Alta", variant: "warning" },
  urgente: { label: "Urgente", variant: "danger" },
};

/* Rótulo do status; pausado com motivo cadastrado mostra o motivo no lugar de "Pausado". */
export function rotuloStatusChamado(status: StatusChamado, motivoPausa?: string | null): string {
  return status === "pausado" && motivoPausa ? motivoPausa : STATUS_CONFIG[status].label;
}

export function StatusBadge({ status, motivoPausa }: { status: StatusChamado; motivoPausa?: string | null }) {
  const config = STATUS_CONFIG[status];
  return <Badge variant={config.variant}>{rotuloStatusChamado(status, motivoPausa)}</Badge>;
}

export function PrioridadeBadge({ prioridade }: { prioridade: PrioridadeChamado }) {
  const config = PRIORIDADE_CONFIG[prioridade];
  return <Badge variant={config.variant}>{config.label}</Badge>;
}

export const STATUS_LABELS = STATUS_CONFIG;
export const PRIORIDADE_LABELS = PRIORIDADE_CONFIG;
