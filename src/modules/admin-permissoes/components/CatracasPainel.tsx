"use client";

import { useState } from "react";
import { BookOpenText, DoorOpen, History, ListChecks } from "lucide-react";

import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Stack } from "@/components/ui/Stack";
import { CatracasCadastro } from "@/modules/catracas/components/CatracasCadastro";
import { CatracasEventos } from "@/modules/catracas/components/CatracasEventos";
import { CatracasHistorico } from "@/modules/catracas/components/CatracasHistorico";
import { CatracasPassagens } from "@/modules/catracas/components/CatracasPassagens";

import type { FeedbackHandler } from "../types/toast.types";

type Aba = "catracas" | "historico" | "passagens" | "eventos";

const ABAS: { valor: Aba; label: string; icon: typeof DoorOpen }[] = [
  { valor: "catracas", label: "Catracas", icon: DoorOpen },
  { valor: "historico", label: "Sincronizações", icon: History },
  { valor: "passagens", label: "Passagens", icon: ListChecks },
  { valor: "eventos", label: "Eventos", icon: BookOpenText },
];

interface CatracasPainelProps {
  onFeedback: FeedbackHandler;
}

/* Integração SIA -> catracas Topdata (colaboradores, cartões, digitais) e coleta das passagens. */
export function CatracasPainel({ onFeedback }: CatracasPainelProps) {
  const [aba, setAba] = useState<Aba>("catracas");

  return (
    <Stack gap={20}>
      <SegmentedTabs
        itens={ABAS.map((item) => ({ valor: item.valor, label: item.label, icon: <item.icon size={15} /> }))}
        ativo={aba}
        onSelecionar={setAba}
      />

      {aba === "catracas" && <CatracasCadastro onFeedback={onFeedback} />}
      {aba === "historico" && <CatracasHistorico />}
      {aba === "passagens" && <CatracasPassagens onFeedback={onFeedback} />}
      {aba === "eventos" && <CatracasEventos onFeedback={onFeedback} />}
    </Stack>
  );
}
