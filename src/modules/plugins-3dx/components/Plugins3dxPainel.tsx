"use client";

import { useState } from "react";
import { Bell, LayoutDashboard, ListChecks, Server } from "lucide-react";

import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Stack } from "@/components/ui/Stack";
import type { PortalUsuarioAdmin } from "@/modules/admin-permissoes/types/adminPermissoes.types";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import type { Ambiente3dx } from "../types/plugins3dx.types";
import { AMBIENTES_3DX } from "../types/plugins3dx.types";
import { AMBIENTE } from "../utils/exibicao";
import { Ambiente3dxAba } from "./Ambiente3dxAba";
import { AvisosRelatorios3dx } from "./AvisosRelatorios3dx";
import { ExecucoesPlugins3dx } from "./ExecucoesPlugins3dx";
import { PaginaPlugin3dx } from "./PaginaPlugin3dx";
import styles from "./Plugins3dx.module.css";
import { usePlugins3dx } from "./usePlugins3dx";
import { VisaoGeralPlugins3dx } from "./VisaoGeralPlugins3dx";

interface Plugins3dxPainelProps {
  usuarios: PortalUsuarioAdmin[];
  onFeedback: FeedbackHandler;
}

type AbaPlugins = "visao-geral" | "execucoes" | "ambiente" | "avisos";

const ABAS: { valor: AbaPlugins; label: string; icon: typeof LayoutDashboard }[] = [
  { valor: "visao-geral", label: "Visão geral", icon: LayoutDashboard },
  { valor: "execucoes", label: "Execuções", icon: ListChecks },
  { valor: "ambiente", label: "Ambiente 3DX", icon: Server },
  { valor: "avisos", label: "Avisos e relatórios", icon: Bell },
];

const OPCOES_AMBIENTE: { valor: Ambiente3dx | null; label: string }[] = [
  { valor: null, label: "Ambos" },
  ...AMBIENTES_3DX.map((valor) => ({ valor, label: AMBIENTE[valor].label })),
];

/*
 * Administração > Plugins 3DX. A visão geral responde "está tudo bem?" e cada plugin tem a sua página (modo,
 * pendências, ações, parâmetros e versões). Execuções traz a fila e o histórico; Ambiente 3DX, a infraestrutura
 * (versão da Dassault, padrão de visualização, núcleo comum); Avisos e relatórios, quem recebe aviso e o relatório
 * diário. O filtro de ambiente (dev = Teste, Produção ou os dois) vale para tudo.
 */
export function Plugins3dxPainel({ usuarios, onFeedback }: Plugins3dxPainelProps) {
  const [aba, setAba] = useState<AbaPlugins>("visao-geral");
  const [ambiente, setAmbiente] = useState<Ambiente3dx | null>(null);
  /* Página do plugin aberta (a partir da visão geral); some ao trocar de aba. */
  const [pluginAberto, setPluginAberto] = useState<string | null>(null);
  /* Clicar num aviso abre a execução na aba Execuções. */
  const [execucaoAberta, setExecucaoAberta] = useState<string | null>(null);
  /* "Ver execuções" da página do plugin abre Execuções já filtrada por ele. */
  const [execucoesPlugin, setExecucoesPlugin] = useState("");
  const dados = usePlugins3dx(ambiente);

  const plugin = pluginAberto ? dados.dados?.plugins.find((p) => p.chave === pluginAberto) : undefined;

  function irPara(valor: AbaPlugins) {
    setAba(valor);
    setPluginAberto(null);
    if (valor !== "execucoes") setExecucoesPlugin("");
  }

  return (
    <Stack gap={20}>
      <SegmentedTabs
        itens={ABAS.map((item) => ({ valor: item.valor, label: item.label, icon: <item.icon size={15} /> }))}
        ativo={aba}
        onSelecionar={(valor) => irPara(valor as AbaPlugins)}
      />

      <div className={styles.barraAmbiente}>
        <span className={styles.barraAmbienteRotulo}>Ambiente</span>
        <div className={styles.grupoOpcoes} role="group" aria-label="Filtrar por ambiente">
          {OPCOES_AMBIENTE.map((opcao) => (
            <button
              key={opcao.label}
              type="button"
              className={`${styles.opcao} ${ambiente === opcao.valor ? styles.opcaoAtiva : ""}`}
              aria-pressed={ambiente === opcao.valor}
              onClick={() => setAmbiente(opcao.valor)}
            >
              {opcao.label}
            </button>
          ))}
        </div>
        <span className={styles.textoSecundario}>
          Teste = 3DSpace de desenvolvimento (dev-plm). Os dois gravam no mesmo banco, cada um com a sua fila.
        </span>
      </div>

      <div>
        {aba === "visao-geral" &&
          (plugin ? (
            <PaginaPlugin3dx
              key={plugin.chave}
              plugin={plugin}
              ambiente={ambiente}
              dados={dados}
              onFeedback={onFeedback}
              onVoltar={() => setPluginAberto(null)}
              onVerExecucoes={() => {
                setExecucoesPlugin(plugin.chave);
                irPara("execucoes");
              }}
            />
          ) : (
            <VisaoGeralPlugins3dx ambiente={ambiente} dados={dados} onAbrirPlugin={setPluginAberto} />
          ))}
        {aba === "execucoes" && (
          <ExecucoesPlugins3dx
            ambiente={ambiente}
            onFeedback={onFeedback}
            execucaoInicial={execucaoAberta}
            onFecharInicial={() => setExecucaoAberta(null)}
            pluginInicial={execucoesPlugin}
          />
        )}
        {aba === "ambiente" && <Ambiente3dxAba ambiente={ambiente} dados={dados} onFeedback={onFeedback} />}
        {aba === "avisos" && (
          <AvisosRelatorios3dx
            ambiente={ambiente}
            dados={dados}
            usuarios={usuarios}
            onFeedback={onFeedback}
            onAbrirExecucao={(id) => {
              setExecucaoAberta(id);
              irPara("execucoes");
            }}
          />
        )}
      </div>
    </Stack>
  );
}
