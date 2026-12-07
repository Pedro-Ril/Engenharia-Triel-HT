"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ListChecks } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tabs } from "@/components/ui/Tabs";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import type { Ambiente3dx, NoPlugin3dx, Plugin3dx } from "../types/plugins3dx.types";
import { AMBIENTES_3DX } from "../types/plugins3dx.types";
import { AMBIENTE, grupoDoPlugin, MODO } from "../utils/exibicao";
import { AcoesPlugin3dx, temAcoes } from "./acoes/AcoesPlugin3dx";
import { LinhaTempoVersoes } from "./HistoricoVersoesModal";
import { Linkable3dx } from "./Linkable3dx";
import { ParametrosPlugin3dx, temParametros } from "./ParametrosPlugin3dx";
import styles from "./Plugins3dx.module.css";
import { ResumoPlugin3dx } from "./ResumoPlugin3dx";
import type { DadosPlugins3dx } from "./usePlugins3dx";

type AbaPlugin = "resumo" | "linkable" | "acoes" | "parametros" | "versoes";

interface PaginaPluginProps {
  plugin: Plugin3dx;
  ambiente: Ambiente3dx | null;
  dados: DadosPlugins3dx;
  onFeedback: FeedbackHandler;
  onVoltar: () => void;
  onVerExecucoes: () => void;
}

/*
 * Tudo de um plugin num lugar só: modo, atividade e nós (Resumo), a lista própria do linkable, as ações manuais,
 * os parâmetros e o histórico de versões. Cada aba só aparece se o plugin tiver aquele conteúdo.
 */
export function PaginaPlugin3dx({ plugin, ambiente, dados, onFeedback, onVoltar, onVerExecucoes }: PaginaPluginProps) {
  const [aba, setAba] = useState<AbaPlugin>("resumo");
  const topo = useRef<HTMLDivElement>(null);
  /* Abre no topo: o clique vem de uma linha lá embaixo na visão geral (a página remonta a cada plugin). */
  useEffect(() => {
    topo.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);
  const ambientes = ambiente ? [ambiente] : AMBIENTES_3DX;
  const { grupo } = grupoDoPlugin(plugin.chave);
  const versoes = dados.versoesDe(plugin.chave);
  const versaoDoNo = (no: NoPlugin3dx) => no.versao;
  const recarregar = () => void dados.recarregar();

  const abas = [
    {
      value: "resumo",
      label: "Resumo",
      content: (
        <ResumoPlugin3dx
          plugin={plugin}
          ambientes={ambientes}
          notaDe={dados.notaDe}
          onFeedback={onFeedback}
          onAlterado={recarregar}
        />
      ),
    },
    ...(plugin.chave === "linkable-refresh"
      ? [
          {
            value: "linkable",
            label: "Pendências",
            content: <Linkable3dx ambiente={ambiente} onFeedback={onFeedback} onIrParaAcoes={() => setAba("acoes")} />,
          },
        ]
      : []),
    ...(temAcoes(plugin.chave)
      ? [
          {
            value: "acoes",
            label: "Ações",
            content: <AcoesPlugin3dx chave={plugin.chave} ambiente={ambiente} onFeedback={onFeedback} />,
          },
        ]
      : []),
    ...(temParametros(plugin.chave)
      ? [
          {
            value: "parametros",
            label: "Parâmetros",
            content: (
              <ParametrosPlugin3dx plugin={plugin} ambientes={ambientes} onFeedback={onFeedback} onSalvo={recarregar} />
            ),
          },
        ]
      : []),
    {
      value: "versoes",
      label: `Versões${versoes.length > 0 ? ` (${versoes.length})` : ""}`,
      content: (
        <Card
          title="Versões"
          description="O que mudou em cada versão, da mais nova para a mais antiga. A versão que cada nó roda fica destacada."
        >
          {versoes.length === 0 ? (
            <EmptyState
              icon={<ListChecks size={26} />}
              title="Sem notas de versão"
              description="Os nós gravam as notas na subida; este plugin ainda não registrou nenhuma."
            />
          ) : (
            <LinhaTempoVersoes versoes={versoes} nos={plugin.nos} versaoDoNo={versaoDoNo} />
          )}
        </Card>
      ),
    },
  ];

  return (
    <div ref={topo} className={styles.paginaPlugin}>
      <div className={styles.cabecalhoPlugin}>
        <button type="button" className={styles.voltar} onClick={onVoltar}>
          <ArrowLeft size={15} aria-hidden="true" />
          Plugins 3DX
        </button>
        <div className={styles.tituloPluginLinha}>
          <div className={styles.tituloPluginInfo}>
            <span className={styles.grupoPlugin}>{grupo}</span>
            <h3 className={styles.tituloPlugin}>{plugin.nome}</h3>
            {plugin.descricao && <p className={styles.descricaoPlugin}>{plugin.descricao}</p>}
          </div>
          <div className={styles.cabecalhoPluginAcoes}>
            {ambientes.map((amb) => (
              <Badge key={amb} variant={MODO[plugin.ambientes[amb].modo].variante}>
                {AMBIENTE[amb].label}: {MODO[plugin.ambientes[amb].modo].label}
              </Badge>
            ))}
            <Button variant="secondary" onClick={onVerExecucoes}>
              <ListChecks size={15} />
              Ver execuções
            </Button>
          </div>
        </div>
      </div>

      <Tabs
        items={abas}
        value={abas.some((item) => item.value === aba) ? aba : "resumo"}
        onValueChange={(valor) => setAba(valor as AbaPlugin)}
        ariaLabel={`Seções de ${plugin.nome}`}
      />
    </div>
  );
}
