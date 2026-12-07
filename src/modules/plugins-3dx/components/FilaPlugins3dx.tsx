"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Inbox, RefreshCw, X } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { cancelarExecucao, listarExecucoes } from "../services/plugins3dx.service";
import type { Ambiente3dx, Execucao3dx } from "../types/plugins3dx.types";
import {
  AMBIENTE,
  formatarDataHora,
  nomeCurtoPlugin,
  proximaTentativa,
  rotuloObjeto,
  STATUS_EXECUCAO,
} from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";

/* Linhas mostradas antes de "Mostrar todos" (a carga antiga do gerador enche a fila e empurraria as execuções). */
const LINHAS_RECOLHIDA = 5;

/* Trabalhos esperando ou em processamento (cada ambiente tem a sua fila); o pendente pode ser cancelado. */
export function FilaPlugins3dx({ ambiente, onFeedback }: { ambiente: Ambiente3dx | null; onFeedback: FeedbackHandler }) {
  const [fila, setFila] = useState<Execucao3dx[]>([]);
  /* total real em cada status (a lista traz só a primeira página de cada um) */
  const [totais, setTotais] = useState({ pendentes: 0, processando: 0 });
  const [expandida, setExpandida] = useState(false);
  const [recarregar, setRecarregar] = useState(0);
  const [cancelar, setCancelar] = useState<Execucao3dx | null>(null);

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      listarExecucoes({ ambiente, status: "pendente", pagina: 1 }),
      listarExecucoes({ ambiente, status: "processando", pagina: 1 }),
    ]).then(([pendentes, processando]) => {
      if (cancelado) return;
      setFila([...(processando.data?.execucoes ?? []), ...(pendentes.data?.execucoes ?? [])]);
      setTotais({ pendentes: pendentes.data?.total ?? 0, processando: processando.data?.total ?? 0 });
    });
    return () => {
      cancelado = true;
    };
  }, [ambiente, recarregar]);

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

  const visiveis = expandida ? fila : fila.slice(0, LINHAS_RECOLHIDA);
  const totalFila = totais.pendentes + totais.processando;

  return (
    <Card
      title="Fila agora"
      description={
        totalFila > 0
          ? `${totais.processando} em processamento e ${totais.pendentes} esperando, nos nós do 3DSpace e no gerador de miniaturas (cada ambiente tem a sua fila).`
          : "Trabalhos esperando ou em processamento nos nós do 3DSpace e no gerador de miniaturas (cada ambiente tem a sua fila)."
      }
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
        <Stack gap={12}>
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
              {visiveis.map((execucao) => (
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
          {fila.length > LINHAS_RECOLHIDA && (
            <div className={styles.rodapeFila}>
              <Button variant="secondary" onClick={() => setExpandida((v) => !v)}>
                {expandida ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                {expandida
                  ? "Mostrar menos"
                  : totalFila > fila.length
                    ? `Mostrar os ${fila.length} primeiros`
                    : `Mostrar todos (${fila.length})`}
              </Button>
              {expandida && totalFila > fila.length && (
                <span className={styles.textoSecundario}>
                  Aqui vão os primeiros de cada status; o resto aparece na lista abaixo com o filtro de status.
                </span>
              )}
            </div>
          )}
        </Stack>
      )}

      <ConfirmDialog
        open={cancelar !== null}
        title="Cancelar trabalho"
        variant="danger"
        message="O trabalho sai da fila e não será processado."
        confirmLabel="Cancelar trabalho"
        onConfirm={confirmarCancelamento}
        onClose={() => setCancelar(null)}
      />
    </Card>
  );
}
