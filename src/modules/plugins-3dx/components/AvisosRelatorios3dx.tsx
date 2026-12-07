"use client";

import { Stack } from "@/components/ui/Stack";
import type { PortalUsuarioAdmin } from "@/modules/admin-permissoes/types/adminPermissoes.types";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import type { Ambiente3dx } from "../types/plugins3dx.types";
import { AvisosRecentes3dx } from "./AvisosRecentes3dx";
import { DestinatariosAvisos3dx } from "./DestinatariosAvisos3dx";
import { RelatorioDiario3dx } from "./RelatorioDiario3dx";
import type { DadosPlugins3dx } from "./usePlugins3dx";

/* Avisos e relatórios: os avisos recentes, quem recebe aviso por e-mail e o relatório diário. */
export function AvisosRelatorios3dx({
  ambiente,
  dados,
  usuarios,
  onFeedback,
  onAbrirExecucao,
}: {
  ambiente: Ambiente3dx | null;
  dados: DadosPlugins3dx;
  usuarios: PortalUsuarioAdmin[];
  onFeedback: FeedbackHandler;
  onAbrirExecucao: (id: string) => void;
}) {
  return (
    <Stack gap={20}>
      <AvisosRecentes3dx ambiente={ambiente} onAbrirExecucao={onAbrirExecucao} />
      <DestinatariosAvisos3dx
        plugins={dados.dados?.plugins ?? []}
        ambiente={ambiente}
        usuarios={usuarios}
        onFeedback={onFeedback}
      />
      <RelatorioDiario3dx ambiente={ambiente} onFeedback={onFeedback} />
    </Stack>
  );
}
