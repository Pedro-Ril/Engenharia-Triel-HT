"use client";

import { useState } from "react";
import { AlertTriangle, Boxes, Gauge, Hourglass, ListChecks, Monitor, Server } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Stack } from "@/components/ui/Stack";
import { StatCard } from "@/components/ui/StatCard";
import { Tooltip } from "@/components/ui/Tooltip";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { salvarPlugin } from "../services/plugins3dx.service";
import type {
  Ambiente3dx,
  ModoPlugin3dx,
  NoPlugin3dx,
  Plugin3dx,
  RitmoGerador3dx,
  Versao3dx,
} from "../types/plugins3dx.types";
import {
  AMBIENTE,
  CHAVE_GERADOR,
  ehNoAgente,
  formatarDataHora,
  formatarDataHoraCurta,
  formatarDataLancamento,
  MODO,
  NUCLEO,
  rotuloNo,
  rotuloVersao,
} from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";

const MODOS: ModoPlugin3dx[] = ["DESLIGADO", "SIMULACAO", "ATIVO"];

interface ResumoPluginProps {
  plugin: Plugin3dx;
  /* com filtro no topo, só aquele ambiente; em "Ambos", os dois */
  ambientes: Ambiente3dx[];
  notaDe: (componente: string, versao: string | null) => Versao3dx | undefined;
  onFeedback: FeedbackHandler;
  /* depois de trocar o modo (recarrega os dados do painel) */
  onAlterado: () => void;
}

/*
 * Aba Resumo da página do plugin: modo por ambiente (com confirmação), números das últimas 24 h / 7 dias, a linha
 * própria do plugin (ritmo do gerador ou situação do linkable) e os nós que rodam o plugin.
 */
export function ResumoPlugin3dx({ plugin, ambientes, notaDe, onFeedback, onAlterado }: ResumoPluginProps) {
  const [mudanca, setMudanca] = useState<{ ambiente: Ambiente3dx; modo: ModoPlugin3dx } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const est = plugin.estatisticas;
  const versoes = new Set(plugin.nos.map((n) => `${n.ambiente}|${n.versao}|${n.jarMd5}`));
  const porAmbiente = new Set(plugin.nos.map((n) => n.ambiente));
  /* Só faz sentido comparar versões dentro do mesmo ambiente (dev costuma estar à frente da produção). */
  const divergente = plugin.nos.length > 1 && versoes.size > porAmbiente.size;
  const soAgentes = plugin.chave === CHAVE_GERADOR || (plugin.nos.length > 0 && plugin.nos.every(ehNoAgente));
  const ativandoProducao = mudanca?.ambiente === "PRODUCAO" && mudanca.modo === "ATIVO";

  async function confirmarMudanca() {
    if (!mudanca) return;
    setSalvando(true);
    const resposta = await salvarPlugin(plugin.chave, { ambiente: mudanca.ambiente, modo: mudanca.modo });
    setSalvando(false);
    if (resposta.ok) {
      onFeedback("success", "Modo alterado", resposta.message ?? "");
      setMudanca(null);
      onAlterado();
    } else {
      onFeedback("danger", "Não foi possível alterar", resposta.message ?? "");
    }
  }

  return (
    <Stack gap={20}>
      <Card title="Modo" description="Desligado não faz nada; Simulação só registra o que faria; Ativo altera o 3DEXPERIENCE.">
        <div className={styles.modosAmbiente}>
          {ambientes.map((amb) => {
            const config = plugin.ambientes[amb];
            return (
              <div key={amb} className={styles.linhaModo}>
                <div className={styles.ambienteInfo}>
                  <span className={styles.ambienteNome}>
                    <span className={styles[`ponto_${amb}`]} aria-hidden="true" />
                    {AMBIENTE[amb].label}
                  </span>
                  <span
                    className={styles.textoSecundario}
                    title={
                      config.atualizadoEm
                        ? `Alterado por ${config.atualizadoPorNome ?? "—"} em ${formatarDataHora(config.atualizadoEm)}`
                        : undefined
                    }
                  >
                    {config.atualizadoEm
                      ? `${config.atualizadoPorNome ?? "—"} · ${formatarDataHoraCurta(config.atualizadoEm)}`
                      : "sem alteração pela tela"}
                  </span>
                </div>
                <div className={styles.grupoOpcoes} role="group" aria-label={`Modo de ${plugin.nome} em ${AMBIENTE[amb].label}`}>
                  {MODOS.map((modo) => (
                    <button
                      key={modo}
                      type="button"
                      className={`${styles.opcao} ${config.modo === modo ? styles[`modoAtivo_${modo}`] : ""}`}
                      disabled={config.modo === modo}
                      aria-pressed={config.modo === modo}
                      title={MODO[modo].descricao}
                      onClick={() => setMudanca({ ambiente: amb, modo })}
                    >
                      {MODO[modo].label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Atividade">
        <Stack gap={16}>
          <div className={styles.estatisticas}>
            <StatCard
              label="Execuções 24 h"
              value={est.execucoes24h}
              description={`${est.execucoes7d} em 7 dias`}
              icon={<ListChecks size={18} />}
            />
            <StatCard
              label="Objetos tratados 24 h"
              value={est.itens24h}
              description={`${est.itens7d} em 7 dias`}
              icon={<Boxes size={18} />}
            />
            <StatCard
              label="Falhas 24 h"
              value={est.falhas24h}
              description={`${est.falhas7d} em 7 dias`}
              variant={est.falhas24h > 0 ? "danger" : "neutral"}
              icon={<AlertTriangle size={18} />}
            />
            <StatCard
              label="Na fila"
              value={est.pendentes}
              description={est.ultimaExecucaoEm ? `última: ${formatarDataHora(est.ultimaExecucaoEm)}` : "sem execução"}
              variant={est.pendentes > 20 ? "warning" : "neutral"}
              icon={<Hourglass size={18} />}
            />
          </div>
          {plugin.ritmo && <LinhaRitmo ritmo={plugin.ritmo} pendentes={est.pendentes} />}
        </Stack>
      </Card>

      <Card
        title={soAgentes ? "Máquinas do gerador (Windows)" : "Nós do 3DSpace"}
        actions={divergente ? <Badge variant="warning">versões diferentes entre os nós</Badge> : undefined}
      >
        {plugin.nos.length === 0 ? (
          <span className={styles.textoSecundario}>
            {plugin.chave === CHAVE_GERADOR
              ? "Nenhum agente informou presença ainda (agente parado ou sem acesso ao banco)."
              : "Nenhum nó informou presença ainda (plugin não instalado ou sem acesso ao banco)."}
          </span>
        ) : (
          <div className={styles.nos}>
            {plugin.nos.map((no) => (
              <LinhaNo
                key={no.no}
                no={no}
                plugin={plugin}
                notaPlugin={notaDe(plugin.chave, no.versao)}
                notaNucleo={notaDe(NUCLEO, no.coreVersao)}
              />
            ))}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={mudanca !== null}
        title={ativandoProducao ? "Ativar em produção" : "Alterar o modo do plugin"}
        variant={ativandoProducao ? "danger" : mudanca?.modo === "ATIVO" ? "warning" : "default"}
        message={
          mudanca && (
            <>
              <strong>{plugin.nome}</strong> em <strong>{AMBIENTE[mudanca.ambiente].label}</strong>:{" "}
              {MODO[plugin.ambientes[mudanca.ambiente].modo].label} → {MODO[mudanca.modo].label}.
              <br />
              {MODO[mudanca.modo].descricao} Os nós do 3DSpace de {AMBIENTE[mudanca.ambiente].label.toLowerCase()}{" "}
              aplicam em até 1 minuto, sem reiniciar.
              {ativandoProducao && (
                <>
                  <br />
                  <strong>A partir daí o plugin altera o 3DEXPERIENCE de produção.</strong>
                </>
              )}
            </>
          )
        }
        confirmLabel={ativandoProducao ? "Ativar em produção" : "Alterar"}
        loading={salvando}
        onConfirm={confirmarMudanca}
        onClose={() => setMudanca(null)}
      />
    </Stack>
  );
}

/* "1 h 05 min", "3 dias 4 h": previsão aproximada, sem segundos. */
function formatarDuracao(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 48) return `${horas} h ${String(minutos % 60).padStart(2, "0")} min`;
  return `${Math.floor(horas / 24)} dias ${horas % 24} h`;
}

/* Gerador de miniaturas: ritmo enquanto gerava (24 h) e quando a fila atual acaba nesse ritmo. */
function LinhaRitmo({ ritmo, pendentes }: { ritmo: RitmoGerador3dx; pendentes: number }) {
  if (ritmo.lotes24h === 0) {
    return (
      <div className={styles.linhaRitmo}>
        <Gauge size={16} aria-hidden="true" />
        Nenhum lote terminou nas últimas 24 h{pendentes > 0 ? `; ${pendentes} item(ns) esperando` : ""}.
      </div>
    );
  }
  const media = (ritmo.itens24h / ritmo.lotes24h).toFixed(1).replace(".", ",");
  return (
    <div className={styles.linhaRitmo}>
      <Gauge size={16} aria-hidden="true" />
      <span>
        Últimas 24 h: {ritmo.lotes24h} lote(s), {ritmo.geradas24h} de {ritmo.itens24h} item(ns) gerado(s) ({media} por
        lote)
        {ritmo.itensPorHora !== null &&
          ` · ritmo de ${String(ritmo.itensPorHora).replace(".", ",")} itens/h enquanto gerava`}
        {ritmo.minutosParaEsvaziar !== null &&
          ` · a fila atual (${pendentes}) acaba em ~${formatarDuracao(ritmo.minutosParaEsvaziar)}`}
        .
      </span>
    </div>
  );
}

/* Versão com a nota no tooltip; sem nota (ou notas indisponíveis), só o texto. */
export function VersaoComNota({ texto, nota }: { texto: string; nota: Versao3dx | undefined }) {
  if (!nota) return <>{texto}</>;
  return (
    <Tooltip
      content={
        <>
          <strong>{rotuloVersao(nota.versao)}</strong>
          {nota.lancadaEm && ` · ${formatarDataLancamento(nota.lancadaEm)}`}
          <br />
          {nota.notas}
        </>
      }
    >
      <span className={styles.versaoComNota} tabIndex={0}>
        {texto}
      </span>
    </Tooltip>
  );
}

export function LinhaNo({
  no,
  plugin,
  notaPlugin,
  notaNucleo,
}: {
  no: NoPlugin3dx;
  plugin: Plugin3dx;
  notaPlugin: Versao3dx | undefined;
  notaNucleo: Versao3dx | undefined;
}) {
  /* Nó sem ambiente desliga todos os plugins (fail-safe do núcleo): o esperado nele é DESLIGADO. */
  const modoEsperado = no.ambiente ? plugin.ambientes[no.ambiente].modo : "DESLIGADO";
  /* Agente de miniaturas (Windows): sem núcleo do 3DSpace; o autoteste dele confere a máquina, não a Dassault. */
  const agente = ehNoAgente(no);

  return (
    <div className={styles.no}>
      <div className={styles.noIdentificacao}>
        <span className={styles.noIcone} aria-hidden="true">
          {agente ? <Monitor size={16} /> : <Server size={16} />}
        </span>
        <div className={styles.noInfo}>
          <span className={styles.noNome}>{rotuloNo(no.no)}</span>
          <span className={styles.textoSecundario}>
            <VersaoComNota texto={`v${no.versao ?? "?"}`} nota={notaPlugin} /> ·{" "}
            {agente ? (
              "agente Windows"
            ) : (
              <VersaoComNota texto={`núcleo ${no.coreVersao ?? "?"}`} nota={notaNucleo} />
            )}{" "}
            · <span className={styles.mono}>{no.jarMd5 ? no.jarMd5.slice(0, 8) : "md5 ?"}</span> · no ar desde{" "}
            {formatarDataHora(no.iniciadoEm)}
          </span>
          {!no.ambiente &&
            (agente ? (
              <span className={styles.noErro}>
                Agente sem ambiente: não pega trabalhos. Informe ambiente=TESTE ou PRODUCAO no agente.properties da
                pasta do agente.
              </span>
            ) : (
              <span className={styles.noErro}>
                Nó sem ambiente: plugins desligados. Informe ambiente=TESTE ou PRODUCAO em
                /App/triel/triel-plugins.properties.
              </span>
            ))}
          {no.autoteste === "falha" &&
            (agente ? (
              <span className={styles.noErro}>
                Autoteste do agente falhou (não gera enquanto isso):{" "}
                <span className={styles.mono}>{no.autotesteDetalhe ?? "sem detalhe"}</span>
              </span>
            ) : (
              <span className={styles.noErro}>
                Autoteste falhou: o 3DSpace não tem mais{" "}
                {no.autotesteDetalhe ? <span className={styles.mono}>{no.autotesteDetalhe}</span> : "partes que o plugin usa"}
                . O plugin vai falhar até ser ajustado para esta versão da Dassault.
              </span>
            ))}
          {no.ultimoErro && (
            <span className={styles.noErro}>
              Último erro ({formatarDataHora(no.ultimoErroEm)}): {no.ultimoErro}
            </span>
          )}
        </div>
      </div>
      <div className={styles.noStatus}>
        {no.ambiente ? (
          <Badge variant={AMBIENTE[no.ambiente].variante}>{AMBIENTE[no.ambiente].label}</Badge>
        ) : (
          <Badge variant="danger">Sem ambiente</Badge>
        )}
        {no.autoteste === "ok" && (
          <Badge
            variant="success"
            title={
              agente
                ? `Máquina pronta para gerar${no.autotesteDetalhe ? ` (${no.autotesteDetalhe})` : ""}.`
                : "As partes internas da Dassault que o plugin usa existem neste 3DSpace."
            }
          >
            Autoteste OK
          </Badge>
        )}
        {no.autoteste === "falha" && <Badge variant="danger">Autoteste falhou</Badge>}
        {no.modoEmUso && no.modoEmUso !== modoEsperado && (
          <Badge variant="warning">usando {MODO[no.modoEmUso].label}</Badge>
        )}
        <Badge variant={no.atrasado ? "danger" : "success"}>
          {no.atrasado ? "Sem contato" : "Online"} · {formatarDataHora(no.ultimoContato)}
        </Badge>
      </div>
    </div>
  );
}
