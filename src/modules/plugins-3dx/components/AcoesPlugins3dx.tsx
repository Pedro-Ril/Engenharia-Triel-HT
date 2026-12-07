"use client";

import { useEffect, useState } from "react";
import { Box, CopyCheck, Image as ImageIcon, Inbox, Play, RefreshCw, ScanSearch, X } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateInput } from "@/components/ui/DateInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberInput } from "@/components/ui/NumberInput";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import {
  cancelarCargaAntiga,
  cancelarExecucao,
  contarCargaAntiga,
  enviarAcao,
  listarExecucoes,
} from "../services/plugins3dx.service";
import type { AcaoManual3dx, Ambiente3dx, CargaAntigaPendente3dx, Execucao3dx } from "../types/plugins3dx.types";
import { AMBIENTES_3DX } from "../types/plugins3dx.types";
import {
  AMBIENTE,
  formatarDataHora,
  nomeCurtoPlugin,
  proximaTentativa,
  rotuloObjeto,
  STATUS_EXECUCAO,
} from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";
import { RelatorioDiario3dx } from "./RelatorioDiario3dx";

interface AcoesProps {
  /* Filtro do topo do painel: vira o ambiente padrão das ações e filtra a fila. */
  ambiente: Ambiente3dx | null;
  onFeedback: FeedbackHandler;
}

const OPCOES_REPROCESSAR = [
  { value: "drawing-config-link", label: "Desenho por configuração" },
  { value: "replace-revision", label: "Revisão nos conjuntos" },
  { value: "thumbnail-discovery", label: "Miniatura (gerar de novo)" },
  { value: "linkable-refresh", label: "Visualização 3D (gerar linkable)" },
];

const OPCOES_AMBIENTE = AMBIENTES_3DX.map((valor) => ({ value: valor, label: AMBIENTE[valor].label }));

/* AAAA-MM-DD -> DD/MM/AAAA (sem fuso: é só uma data) */
function formatarDia(iso: string): string {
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
 * Ações manuais: cada uma vira um trabalho pendente na fila do ambiente escolhido; o próximo nó livre do 3DSpace
 * daquele ambiente pega em segundos e o resultado aparece em Execuções. Respeita o modo do plugin naquele ambiente
 * (em Simulação só registra). Sem filtro no topo, o padrão é Teste: produção só por escolha explícita.
 */
export function AcoesPlugins3dx({ ambiente, onFeedback }: AcoesProps) {
  const ambientePadrao: Ambiente3dx = ambiente ?? "TESTE";
  const [ambienteReprocessar, setAmbienteReprocessar] = useState<Ambiente3dx>(ambientePadrao);
  const [ambienteVarredura, setAmbienteVarredura] = useState<Ambiente3dx>(ambientePadrao);
  const [pluginReprocessar, setPluginReprocessar] = useState("drawing-config-link");
  const [nome, setNome] = useState("");
  const [limite, setLimite] = useState("0");
  const [ambienteVigia, setAmbienteVigia] = useState<Ambiente3dx>(ambientePadrao);
  const [diasVigia, setDiasVigia] = useState("30");
  const [ambienteCarga, setAmbienteCarga] = useState<Ambiente3dx>(ambientePadrao);
  const [cargaDe, setCargaDe] = useState("");
  const [cargaAte, setCargaAte] = useState("");
  const [cargaMax, setCargaMax] = useState("5000");
  const [ambienteLinkable, setAmbienteLinkable] = useState<Ambiente3dx>(ambientePadrao);
  const [linkableDe, setLinkableDe] = useState("");
  const [linkableAte, setLinkableAte] = useState("");
  const [confirmar, setConfirmar] = useState<AcaoManual3dx | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fila, setFila] = useState<Execucao3dx[]>([]);
  const [recarregar, setRecarregar] = useState(0);
  const [cancelar, setCancelar] = useState<Execucao3dx | null>(null);
  const [cargaPendente, setCargaPendente] = useState<CargaAntigaPendente3dx | null>(null);
  const [cancelarCarga, setCancelarCarga] = useState(false);
  const [cancelandoCarga, setCancelandoCarga] = useState(false);

  /* Trocar o filtro do topo leva as duas ações para o mesmo ambiente (ajuste durante o render, sem efeito). */
  const [ambienteAnterior, setAmbienteAnterior] = useState(ambiente);
  if (ambiente !== ambienteAnterior) {
    setAmbienteAnterior(ambiente);
    setAmbienteReprocessar(ambientePadrao);
    setAmbienteVarredura(ambientePadrao);
    setAmbienteVigia(ambientePadrao);
    setAmbienteCarga(ambientePadrao);
    setAmbienteLinkable(ambientePadrao);
  }

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      listarExecucoes({ ambiente, status: "pendente", pagina: 1 }),
      listarExecucoes({ ambiente, status: "processando", pagina: 1 }),
    ]).then(([pendentes, processando]) => {
      if (cancelado) return;
      setFila([...(processando.data?.execucoes ?? []), ...(pendentes.data?.execucoes ?? [])]);
    });
    return () => {
      cancelado = true;
    };
  }, [ambiente, recarregar]);

  useEffect(() => {
    let cancelado = false;
    contarCargaAntiga(ambienteCarga).then((resposta) => {
      if (!cancelado) setCargaPendente(resposta.ok ? (resposta.data ?? null) : null);
    });
    return () => {
      cancelado = true;
    };
  }, [ambienteCarga, recarregar]);

  async function confirmarCancelamentoCarga() {
    setCancelandoCarga(true);
    const resposta = await cancelarCargaAntiga(ambienteCarga);
    setCancelandoCarga(false);
    setCancelarCarga(false);
    if (resposta.ok) {
      onFeedback("success", "Carga antiga cancelada", resposta.message ?? "");
      setRecarregar((v) => v + 1);
    } else {
      onFeedback("danger", "Não foi possível cancelar", resposta.message ?? "");
    }
  }

  async function executar() {
    if (!confirmar) return;
    setEnviando(true);
    const resposta = await enviarAcao(confirmar);
    setEnviando(false);
    setConfirmar(null);
    if (resposta.ok) {
      onFeedback("success", "Enviado", resposta.message ?? "");
      setNome("");
      setRecarregar((v) => v + 1);
    } else {
      onFeedback("danger", "Não foi possível enviar", resposta.message ?? "");
    }
  }

  async function confirmarCancelamento() {
    if (!cancelar) return;
    const resposta = await cancelarExecucao(cancelar.id);
    setCancelar(null);
    if (resposta.ok) {
      onFeedback("success", "Cancelado", resposta.message ?? "");
      setRecarregar((v) => v + 1);
    } else {
      onFeedback("danger", "Não foi possível cancelar", resposta.message ?? "");
    }
  }

  const reprocessar: AcaoManual3dx | null = nome.trim()
    ? pluginReprocessar === "replace-revision"
      ? { ambiente: ambienteReprocessar, plugin: "replace-revision", acao: "reprocessar", nome: nome.trim() }
      : pluginReprocessar === "thumbnail-discovery"
        ? { ambiente: ambienteReprocessar, plugin: "thumbnail-discovery", acao: "gerar", nome: nome.trim() }
        : pluginReprocessar === "linkable-refresh"
          ? { ambiente: ambienteReprocessar, plugin: "linkable-refresh", acao: "gerar", nome: nome.trim() }
          : { ambiente: ambienteReprocessar, plugin: "drawing-config-link", acao: "reprocessar", nome: nome.trim() }
    : null;
  const ehDesenho = pluginReprocessar === "drawing-config-link";

  const cargaAntiga: AcaoManual3dx | null =
    cargaDe && cargaAte && cargaAte >= cargaDe
      ? {
          ambiente: ambienteCarga,
          plugin: "thumbnail-discovery",
          acao: "carga_antiga",
          de: cargaDe,
          ate: cargaAte,
          maxItens: Math.max(1, Math.trunc(Number(cargaMax) || 5000)),
        }
      : null;

  /* sem datas = base inteira; com as duas datas = só as peças alteradas no período */
  const periodoLinkable = Boolean(linkableDe || linkableAte);
  const varreduraLinkable: AcaoManual3dx | null =
    !periodoLinkable || (linkableDe && linkableAte && linkableAte >= linkableDe)
      ? {
          ambiente: ambienteLinkable,
          plugin: "linkable-refresh",
          acao: "varredura",
          de: linkableDe || null,
          ate: linkableAte || null,
        }
      : null;

  const emProducao = confirmar?.ambiente === "PRODUCAO";
  const rotuloAmbienteConfirmar = confirmar ? AMBIENTE[confirmar.ambiente].label : "";

  return (
    <Stack gap={20}>
      <Card
        title="Reprocessar um item"
        description="Roda o plugin de novo para um desenho (última revisão liberada) ou uma peça (última revisão); só trata o que faltou. Miniatura: manda a última revisão do item para o gerador, mesmo que já tenha miniatura (para refazer uma errada). Visualização 3D: pede o linkable da peça ao conversor, mesmo que já esteja em dia (aceita prd-, xcadmodel-, 3sh- ou o título)."
      >
        <div className={`${styles.formLinha} ${styles.formReprocessar}`}>
          <Field label="Ambiente">
            <Dropdown
              value={ambienteReprocessar}
              options={OPCOES_AMBIENTE}
              onValueChange={(valor) => setAmbienteReprocessar(valor as Ambiente3dx)}
            />
          </Field>
          <Field label="Plugin">
            <Dropdown value={pluginReprocessar} options={OPCOES_REPROCESSAR} onValueChange={setPluginReprocessar} />
          </Field>
          <Field
            label={
              ehDesenho
                ? "Nome do desenho no 3DEXPERIENCE"
                : pluginReprocessar === "thumbnail-discovery"
                  ? "Nome do item no 3DEXPERIENCE"
                  : pluginReprocessar === "linkable-refresh"
                    ? "Nome ou título da peça SOLIDWORKS"
                    : "Nome da peça no 3DEXPERIENCE"
            }
          >
            <Input
              value={nome}
              placeholder={ehDesenho ? "ex.: drw-52114233-00057908" : "ex.: prd-52114233-00105710"}
              onChange={(e) => setNome(e.target.value)}
            />
          </Field>
          <Button disabled={!reprocessar} onClick={() => reprocessar && setConfirmar(reprocessar)}>
            <Play size={15} />
            Reprocessar
          </Button>
        </div>
      </Card>

      <Card
        title="Varredura dos desenhos liberados"
        description="Confere todos os desenhos liberados e cria os vínculos com configurações que faltarem (a mesma da rotina noturna). Pode levar dezenas de minutos."
      >
        <div className={`${styles.formLinha} ${styles.formVarredura}`}>
          <Field label="Ambiente">
            <Dropdown
              value={ambienteVarredura}
              options={OPCOES_AMBIENTE}
              onValueChange={(valor) => setAmbienteVarredura(valor as Ambiente3dx)}
            />
          </Field>
          <Field label="Limite de desenhos (0 = todos)">
            <NumberInput value={limite} onChange={(e) => setLimite(e.target.value)} min={0} step={1} />
          </Field>
          <Button
            variant="secondary"
            onClick={() =>
              setConfirmar({
                ambiente: ambienteVarredura,
                plugin: "drawing-config-link",
                acao: "varredura",
                limite: Math.max(0, Math.trunc(Number(limite) || 0)),
              })
            }
          >
            <ScanSearch size={15} />
            Iniciar varredura
          </Button>
        </div>
      </Card>

      <Card
        title="Conjuntos com componente duplicado"
        description="Confere os conjuntos que tiveram a revisão trocada pelo plugin no período e procura o componente trocado mais de uma vez na mesma posição (salvamento do SOLIDWORKS com a sessão aberta antes da troca). Só leitura; a vigia automática faz o mesmo a cada hora e avisa por e-mail as novas."
      >
        <div className={`${styles.formLinha} ${styles.formVarredura}`}>
          <Field label="Ambiente">
            <Dropdown
              value={ambienteVigia}
              options={OPCOES_AMBIENTE}
              onValueChange={(valor) => setAmbienteVigia(valor as Ambiente3dx)}
            />
          </Field>
          <Field label="Conjuntos atualizados nos últimos (dias)">
            <NumberInput value={diasVigia} onChange={(e) => setDiasVigia(e.target.value)} min={1} max={400} step={1} />
          </Field>
          <Button
            variant="secondary"
            onClick={() =>
              setConfirmar({
                ambiente: ambienteVigia,
                plugin: "replace-revision",
                acao: "vigia",
                dias: Math.min(400, Math.max(1, Math.trunc(Number(diasVigia) || 30))),
              })
            }
          >
            <CopyCheck size={15} />
            Verificar
          </Button>
        </div>
      </Card>

      <Card
        allowOverflow /* o calendário do DateInput abre para fora do cartão */
        title="Miniaturas: carga antiga"
        description="Procura, dia a dia no período, os itens SOLIDWORKS (última revisão) sem miniatura e manda para o gerador. A busca periódica só olha o que mudou recentemente; use isto para o histórico, um mês por vez."
      >
        <Stack gap={16}>
          <div className={`${styles.formLinha} ${styles.formCargaAntiga}`}>
            <Field label="Ambiente">
              <Dropdown
                value={ambienteCarga}
                options={OPCOES_AMBIENTE}
                onValueChange={(valor) => setAmbienteCarga(valor as Ambiente3dx)}
              />
            </Field>
            <Field label="De">
              <DateInput value={cargaDe} max={cargaAte || undefined} onValueChange={setCargaDe} />
            </Field>
            <Field label="Até">
              <DateInput value={cargaAte} min={cargaDe || undefined} onValueChange={setCargaAte} />
            </Field>
            <Field label="Limite de itens">
              <NumberInput
                value={cargaMax}
                onChange={(e) => setCargaMax(e.target.value)}
                min={1}
                max={20000}
                step={1}
              />
            </Field>
            <Button
              variant="secondary"
              disabled={!cargaAntiga}
              onClick={() => cargaAntiga && setConfirmar(cargaAntiga)}
            >
              <ImageIcon size={15} />
              Iniciar carga
            </Button>
          </div>
          {cargaPendente && (
            <div className={styles.linhaCargaPendente}>
              <span className={styles.textoSecundario}>
                Esperando na fila de {AMBIENTE[ambienteCarga].label.toLowerCase()}:{" "}
                <strong>{cargaPendente.itens}</strong> item(ns) da carga antiga
                {cargaPendente.buscas > 0 && ` e ${cargaPendente.buscas} busca(s) de carga ainda não iniciada(s)`}
                {cargaPendente.buscasRodando > 0 && `; ${cargaPendente.buscasRodando} busca(s) em andamento`}.
              </span>
              {cargaPendente.itens + cargaPendente.buscas > 0 && (
                <Button variant="danger" onClick={() => setCancelarCarga(true)}>
                  <X size={15} />
                  Cancelar pendentes
                </Button>
              )}
            </div>
          )}
        </Stack>
      </Card>

      <Card
        allowOverflow /* o calendário do DateInput abre para fora do cartão */
        title="Visualização 3D: varredura do linkable"
        description="Confere as peças SOLIDWORKS (última versão) sem linkable ou com o linkable desatualizado e refaz a lista da aba Visualização 3D. Sem datas, confere a base inteira (a mesma da varredura noturna); com período, só as peças alteradas nele. Não cria job: a busca periódica manda as famílias ao conversor aos poucos."
      >
        <div className={`${styles.formLinha} ${styles.formLinkable}`}>
          <Field label="Ambiente">
            <Dropdown
              value={ambienteLinkable}
              options={OPCOES_AMBIENTE}
              onValueChange={(valor) => setAmbienteLinkable(valor as Ambiente3dx)}
            />
          </Field>
          <Field label="De (opcional)">
            <DateInput value={linkableDe} max={linkableAte || undefined} onValueChange={setLinkableDe} />
          </Field>
          <Field label="Até (opcional)">
            <DateInput value={linkableAte} min={linkableDe || undefined} onValueChange={setLinkableAte} />
          </Field>
          <Button
            variant="secondary"
            disabled={!varreduraLinkable}
            onClick={() => varreduraLinkable && setConfirmar(varreduraLinkable)}
          >
            <Box size={15} />
            Iniciar varredura
          </Button>
        </div>
      </Card>

      <Card
        title="Fila"
        description="Trabalhos esperando ou em processamento nos nós do 3DSpace e no gerador de miniaturas (cada ambiente tem a sua fila)."
        actions={
          <Button variant="secondary" onClick={() => setRecarregar((v) => v + 1)}>
            <RefreshCw size={15} />
            Atualizar
          </Button>
        }
      >
        {fila.length === 0 ? (
          <EmptyState icon={<Inbox size={26} />} title="Fila vazia" description="Nenhum trabalho esperando." />
        ) : (
          <Table minWidth={820}>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Entrou</TableHeaderCell>
                <TableHeaderCell>Ambiente</TableHeaderCell>
                <TableHeaderCell>Plugin</TableHeaderCell>
                <TableHeaderCell>Objeto</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell align="center">Ações</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {fila.map((execucao) => (
                <TableRow key={execucao.id}>
                  <TableCell style={{ whiteSpace: "nowrap" }}>{formatarDataHora(execucao.enfileiradoEm)}</TableCell>
                  <TableCell>
                    <Badge variant={AMBIENTE[execucao.ambiente].variante}>{AMBIENTE[execucao.ambiente].label}</Badge>
                  </TableCell>
                  <TableCell>{nomeCurtoPlugin(execucao.pluginChave)}</TableCell>
                  <TableCell>
                    <div className={styles.celulaObjeto}>
                      <span className={styles.nomeObjeto}>
                        {rotuloObjeto(execucao.objetoNome, execucao.objetoRevisao, execucao.objetoTitulo)}
                      </span>
                      {/* ex.: "Aguardando RELEASED (estado IN_WORK; 2ª conferência, próxima em 10 s)" */}
                      {execucao.resumo && (
                        <span className={styles.resumoLinha} title={execucao.resumo}>
                          {execucao.resumo}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell style={{ whiteSpace: "nowrap" }}>
                    <div className={styles.celulaObjeto}>
                      <span>
                        <Badge variant={STATUS_EXECUCAO[execucao.status].variante}>
                          {STATUS_EXECUCAO[execucao.status].label}
                        </Badge>
                      </span>
                      {proximaTentativa(execucao) && (
                        <span className={styles.resumoLinha}>Próxima conferência às {proximaTentativa(execucao)}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell align="center">
                    {execucao.status === "pendente" && (
                      <IconButton
                        icon={<X size={15} />}
                        label="Cancelar trabalho"
                        variant="danger"
                        size="small"
                        onClick={() => setCancelar(execucao)}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <RelatorioDiario3dx ambiente={ambiente} onFeedback={onFeedback} />

      <ConfirmDialog
        open={confirmar !== null}
        title={confirmar ? `${tituloConfirmacao(confirmar)} em ${rotuloAmbienteConfirmar}` : ""}
        variant={emProducao ? "danger" : "warning"}
        message={confirmar ? mensagemConfirmacao(confirmar) : ""}
        confirmLabel="Enviar"
        loading={enviando}
        onConfirm={executar}
        onClose={() => setConfirmar(null)}
      />

      <ConfirmDialog
        open={cancelar !== null}
        title="Cancelar trabalho"
        variant="danger"
        message="O trabalho sai da fila e não será processado."
        confirmLabel="Cancelar trabalho"
        onConfirm={confirmarCancelamento}
        onClose={() => setCancelar(null)}
      />

      <ConfirmDialog
        open={cancelarCarga}
        title={`Cancelar a carga antiga em ${AMBIENTE[ambienteCarga].label}`}
        variant="danger"
        message={
          `${cargaPendente?.itens ?? 0} item(ns) da carga antiga saem da fila do gerador` +
          (cargaPendente?.buscas ? ` e ${cargaPendente.buscas} busca(s) de carga não começam` : "") +
          ". O lote que já está gerando termina normalmente; os itens novos (busca periódica) não são afetados." +
          (cargaPendente?.buscasRodando
            ? " Uma busca de carga em andamento continua mandando itens até terminar: cancele de novo depois."
            : "")
        }
        confirmLabel="Cancelar pendentes"
        loading={cancelandoCarga}
        onConfirm={confirmarCancelamentoCarga}
        onClose={() => setCancelarCarga(false)}
      />
    </Stack>
  );
}
