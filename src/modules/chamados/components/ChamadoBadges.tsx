import { Badge } from "@/components/ui/Badge";
import { Tooltip } from "@/components/ui/Tooltip";

import type { PausaAtualResumo, PrioridadeChamado, StatusChamado } from "../types/chamados.types";
import styles from "./ChamadoBadges.module.css";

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

function formatarDataHora(valorIso: string): string {
  return new Date(valorIso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/*
 * Selo de status. Chamado pausado com `pausa` informada: parar o mouse em
 * cima (ou focar com o teclado) mostra quem pausou, quando e a observação.
 */
export function StatusBadge({
  status,
  motivoPausa,
  pausa,
}: {
  status: StatusChamado;
  motivoPausa?: string | null;
  pausa?: PausaAtualResumo | null;
}) {
  const config = STATUS_CONFIG[status];
  const rotulo = rotuloStatusChamado(status, motivoPausa);

  if (status !== "pausado" || !pausa) {
    return <Badge variant={config.variant}>{rotulo}</Badge>;
  }

  return (
    <Tooltip
      content={
        <span className={styles.tooltipPausa}>
          <span className={styles.tooltipPausaTopo}>
            Pausado por {pausa.pausadoPorNome} em {formatarDataHora(pausa.pausadoEm)}
          </span>
          <span>{pausa.observacao}</span>
        </span>
      }
    >
      <span className={styles.gatilhoPausa} tabIndex={0}>
        <Badge variant={config.variant}>{rotulo}</Badge>
      </span>
    </Tooltip>
  );
}

export function PrioridadeBadge({ prioridade }: { prioridade: PrioridadeChamado }) {
  const config = PRIORIDADE_CONFIG[prioridade];
  return <Badge variant={config.variant}>{config.label}</Badge>;
}

export const STATUS_LABELS = STATUS_CONFIG;
export const PRIORIDADE_LABELS = PRIORIDADE_CONFIG;
