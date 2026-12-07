"use client";

import { useState } from "react";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { enviarAcao } from "../../services/plugins3dx.service";
import type { AcaoManual3dx, Ambiente3dx } from "../../types/plugins3dx.types";
import { AMBIENTES_3DX } from "../../types/plugins3dx.types";
import { AMBIENTE } from "../../utils/exibicao";

export const OPCOES_AMBIENTE = AMBIENTES_3DX.map((valor) => ({ value: valor, label: AMBIENTE[valor].label }));

/* Sem filtro no topo, o padrão das ações é Teste: produção só por escolha explícita. */
export function ambientePadrao(ambiente: Ambiente3dx | null): Ambiente3dx {
  return ambiente ?? "TESTE";
}

/* AAAA-MM-DD -> DD/MM/AAAA (sem fuso: é só uma data) */
export function formatarDia(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

function tituloConfirmacao(acao: AcaoManual3dx): string {
  if (acao.plugin === "linkable-refresh") return acao.acao === "varredura" ? "Varredura do linkable" : "Gerar linkable";
  if (acao.acao === "varredura") return "Iniciar varredura";
  if (acao.acao === "vigia") return "Verificar componentes duplicados";
  if (acao.acao === "carga_antiga") return "Carga antiga de miniaturas";
  if (acao.acao === "gerar") return "Gerar miniatura";
  return "Reprocessar item";
}

function mensagemConfirmacao(acao: AcaoManual3dx): string {
  const ambiente = AMBIENTE[acao.ambiente].label.toLowerCase();
  const deProducao = acao.ambiente === "PRODUCAO" ? " de produção" : "";
  if (acao.plugin === "linkable-refresh") {
    if (acao.acao === "gerar") {
      return `Pedir ao conversor o linkable (3D na web) da família de ${acao.nome} no 3DSpace de ${ambiente}, mesmo que já esteja em dia. No modo Ativo, cria um job de saída derivada no 3DEXPERIENCE${deProducao}; em Simulação, só registra.`;
    }
    const alvo =
      acao.de && acao.ate
        ? `as peças SOLIDWORKS alteradas de ${formatarDia(acao.de)} a ${formatarDia(acao.ate)}`
        : "a base inteira de peças SOLIDWORKS";
    return `Conferir ${alvo} no 3DSpace de ${ambiente} e refazer a lista de pendências do linkable. Não cria job; só leitura no 3DEXPERIENCE.`;
  }
  if (acao.acao === "varredura") {
    return `Varredura de ${acao.limite > 0 ? `até ${acao.limite}` : "todos os"} desenho(s) liberado(s) no 3DSpace de ${ambiente}. No modo Ativo, cria os vínculos que faltarem.`;
  }
  if (acao.acao === "vigia") {
    return `Conferir os conjuntos atualizados pelo plugin nos últimos ${acao.dias} dia(s) no 3DSpace de ${ambiente}. Só leitura: nada é alterado no 3DEXPERIENCE; o resultado aparece em Execuções.`;
  }
  if (acao.acao === "carga_antiga") {
    return `Procurar itens sem miniatura alterados de ${formatarDia(acao.de)} a ${formatarDia(acao.ate)} (até ${acao.maxItens}) no 3DSpace de ${ambiente}. No modo Ativo, eles vão para a fila do gerador (depois dos itens novos).`;
  }
  if (acao.acao === "gerar") {
    return `Mandar a última revisão de ${acao.nome} para o gerador de miniaturas de ${ambiente}, mesmo que já tenha miniatura. Com a busca e o gerador em Ativo, a miniatura é refeita no 3DEXPERIENCE${deProducao}.`;
  }
  return `Reprocessar ${acao.nome} no 3DSpace de ${ambiente}. No modo Ativo, o plugin altera o 3DEXPERIENCE${deProducao}.`;
}

/*
 * Ação manual com confirmação: pedir(acao) abre o ConfirmDialog; ao confirmar, a ação vira um trabalho pendente na
 * fila do ambiente escolhido (o próximo nó livre daquele ambiente pega em segundos; resultado em Execuções).
 * Respeita o modo do plugin naquele ambiente (em Simulação só registra).
 */
export function useAcaoManual(onFeedback: FeedbackHandler, onEnviada?: () => void) {
  const [confirmar, setConfirmar] = useState<AcaoManual3dx | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function executar() {
    if (!confirmar) return;
    setEnviando(true);
    const resposta = await enviarAcao(confirmar);
    setEnviando(false);
    setConfirmar(null);
    if (resposta.ok) {
      onFeedback("success", "Enviado", resposta.message ?? "");
      onEnviada?.();
    } else {
      onFeedback("danger", "Não foi possível enviar", resposta.message ?? "");
    }
  }

  const dialogo = (
    <ConfirmDialog
      open={confirmar !== null}
      title={confirmar ? `${tituloConfirmacao(confirmar)} em ${AMBIENTE[confirmar.ambiente].label}` : ""}
      variant={confirmar?.ambiente === "PRODUCAO" ? "danger" : "warning"}
      message={confirmar ? mensagemConfirmacao(confirmar) : ""}
      confirmLabel="Enviar"
      loading={enviando}
      onConfirm={executar}
      onClose={() => setConfirmar(null)}
    />
  );

  return { pedir: setConfirmar, dialogo };
}
