"use client";

import { useState } from "react";
import { Cpu, History } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Stack } from "@/components/ui/Stack";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import type { Ambiente3dx, NoPlugin3dx } from "../types/plugins3dx.types";
import {
  AMBIENTE,
  ehNoAgente,
  formatarDataLancamento,
  NUCLEO,
  rotuloNo,
  rotuloVersao,
  VISUALIZACAO,
} from "../utils/exibicao";
import { AmbienteDassault3dx, PadraoVisualizacao3dx, useVerificacaoAmbiente } from "./AmbienteDassault3dx";
import { HistoricoVersoesModal } from "./HistoricoVersoesModal";
import styles from "./Plugins3dx.module.css";
import type { DadosPlugins3dx } from "./usePlugins3dx";

interface HistoricoAberto {
  titulo: string;
  componente: string;
  nos: NoPlugin3dx[];
}

/* Plugin: versão do jar do plugin; núcleo: versão do triel-3dx-core que o nó carregou. */
function versaoDoNoPara(componente: string) {
  return (no: NoPlugin3dx) => (componente === NUCLEO ? no.coreVersao : no.versao);
}

/*
 * Ambiente 3DX: a infraestrutura em volta dos plugins. A versão da Dassault em cada nó (hotfix aplicado?), o padrão
 * de visualização do "Abrir com" (ajuste por script, sem modo nem fila) e o núcleo comum que todos os plugins usam.
 */
export function Ambiente3dxAba({
  ambiente,
  dados,
  onFeedback,
}: {
  ambiente: Ambiente3dx | null;
  dados: DadosPlugins3dx;
  onFeedback: FeedbackHandler;
}) {
  const verificacao = useVerificacaoAmbiente(onFeedback);
  const [historico, setHistorico] = useState<HistoricoAberto | null>(null);

  /* Nós únicos do 3DSpace (o mesmo nó aparece em cada plugin; o agente de miniaturas não usa o núcleo). */
  const todosNos = [
    ...new Map(
      (dados.dados?.plugins ?? [])
        .flatMap((p) => p.nos)
        .filter((no) => !ehNoAgente(no))
        .map((no) => [no.no, no])
    ).values(),
  ];
  const ultimaNucleo = dados.versoesDe(NUCLEO)[0];

  return (
    <Stack gap={20}>
      <AmbienteDassault3dx ambiente={ambiente} estado={verificacao} />

      <PadraoVisualizacao3dx
        ambiente={ambiente}
        estado={verificacao}
        temVersoes={dados.versoesDe(VISUALIZACAO).length > 0}
        onVerVersoes={() =>
          setHistorico({ titulo: 'Versões: padrão de visualização ("Abrir com")', componente: VISUALIZACAO, nos: [] })
        }
      />

      {ultimaNucleo && (
        <Card
          title="Núcleo comum"
          description="triel-3dx-core: a base que os plugins do 3DSpace usam (fila, configuração vinda do Portal, registro e heartbeat)."
          actions={
            <Button
              variant="secondary"
              onClick={() => setHistorico({ titulo: "Versões: núcleo comum", componente: NUCLEO, nos: todosNos })}
            >
              <History size={15} />
              Versões
            </Button>
          }
        >
          <div className={styles.versaoAtual}>
            <span className={styles.noIcone} aria-hidden="true">
              <Cpu size={16} />
            </span>
            <div className={styles.noInfo}>
              <span className={styles.noNome}>
                Versão mais recente: {rotuloVersao(ultimaNucleo.versao)}
                {ultimaNucleo.lancadaEm && (
                  <span className={styles.textoSecundario}> · {formatarDataLancamento(ultimaNucleo.lancadaEm)}</span>
                )}
              </span>
              <span className={styles.notaVersao}>{ultimaNucleo.notas}</span>
              {todosNos.length > 0 && (
                <span className={styles.textoSecundario}>
                  Em uso:{" "}
                  {todosNos
                    .map(
                      (no) =>
                        `${rotuloNo(no.no)}${no.ambiente ? ` (${AMBIENTE[no.ambiente].label})` : ""} ${
                          no.coreVersao ? rotuloVersao(no.coreVersao) : "?"
                        }`
                    )
                    .join(" · ")}
                </span>
              )}
            </div>
          </div>
        </Card>
      )}

      <HistoricoVersoesModal
        titulo={historico?.titulo ?? null}
        versoes={historico ? dados.versoesDe(historico.componente) : []}
        nos={historico?.nos ?? []}
        versaoDoNo={versaoDoNoPara(historico?.componente ?? NUCLEO)}
        onClose={() => setHistorico(null)}
      />
    </Stack>
  );
}
