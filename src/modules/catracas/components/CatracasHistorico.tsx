"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, History, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Loader } from "@/components/ui/Loader";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";

import { listarExecucoesCatracasAdmin } from "../services/catracas-admin.service";
import type { ExecucaoCatraca, StatusExecucao } from "../types/catracas.types";
import styles from "./Catracas.module.css";

const STATUS: Record<StatusExecucao, { label: string; variant: "neutral" | "success" | "info" | "warning" | "danger" }> = {
  em_andamento: { label: "Em andamento", variant: "info" },
  sucesso: { label: "Sucesso", variant: "success" },
  parcial: { label: "Com avisos", variant: "warning" },
  erro: { label: "Erro", variant: "danger" },
  cancelado: { label: "Cancelada", variant: "neutral" },
};

function duracao(execucao: ExecucaoCatraca): string {
  if (!execucao.finalizadoEm) return "—";
  const segundos = Math.round((new Date(execucao.finalizadoEm).getTime() - new Date(execucao.iniciadoEm).getTime()) / 1000);
  return segundos < 60 ? `${segundos} s` : `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
}

export function CatracasHistorico() {
  const [execucoes, setExecucoes] = useState<ExecucaoCatraca[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const resposta = await listarExecucoesCatracasAdmin();
    setExecucoes(resposta.ok && resposta.data ? resposta.data : []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial da lista
    carregar();
  }, [carregar]);

  const algumaEmAndamento = execucoes?.some((execucao) => execucao.status === "em_andamento") ?? false;
  useEffect(() => {
    if (!algumaEmAndamento) return;
    const timer = setInterval(carregar, 3000);
    return () => clearInterval(timer);
  }, [algumaEmAndamento, carregar]);

  return (
    <Card
      title="Histórico de sincronizações"
      description="Últimas 50 execuções de todas as catracas. Coletas automáticas só de passagens aparecem quando trazem passagem nova ou dão erro."
      actions={
        <IconButton variant="neutral" icon={<RefreshCw size={15} />} label="Atualizar" onClick={carregar} />
      }
    >
      <Stack gap={16}>
        {execucoes === null ? (
          <Loader label="Carregando histórico..." />
        ) : execucoes.length === 0 ? (
          <EmptyState icon={<History size={28} />} title="Nenhuma sincronização ainda" />
        ) : (
          <Table minWidth={900}>
            <TableHead>
              <TableRow>
                <TableHeaderCell> </TableHeaderCell>
                <TableHeaderCell>Início</TableHeaderCell>
                <TableHeaderCell>Catraca</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Cadastro</TableHeaderCell>
                <TableHeaderCell align="center">Digitais</TableHeaderCell>
                <TableHeaderCell align="center">Passagens</TableHeaderCell>
                <TableHeaderCell>Duração</TableHeaderCell>
                <TableHeaderCell>Disparada por</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {execucoes.map((execucao) => {
                const temDetalhe = execucao.avisos.length > 0 || Boolean(execucao.mensagemErro);
                const expandida = aberta === execucao.id;
                return (
                  <Fragment key={execucao.id}>
                    <TableRow>
                      <TableCell>
                        {temDetalhe && (
                          <IconButton
                            size="small"
                            variant="neutral"
                            icon={expandida ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            label={expandida ? "Esconder detalhes" : "Ver detalhes"}
                            onClick={() => setAberta(expandida ? null : execucao.id)}
                          />
                        )}
                      </TableCell>
                      <TableCell>{new Date(execucao.iniciadoEm).toLocaleString("pt-BR")}</TableCell>
                      <TableCell>{execucao.catracaNome}</TableCell>
                      <TableCell>
                        <div className={styles.numeros}>
                          <Badge variant={STATUS[execucao.status].variant}>{STATUS[execucao.status].label}</Badge>
                          {execucao.tipo === "pessoas" && (
                            <Badge variant="neutral">Só {execucao.pessoasEscolhidas ?? "algumas"} pessoa(s)</Badge>
                          )}
                          {execucao.tipo === "passagens" && <Badge variant="neutral">Só passagens</Badge>}
                        </div>
                        {execucao.avisos.length > 0 && (
                          <div className={styles.textoSecundario}>{execucao.avisos.length} aviso(s)</div>
                        )}
                      </TableCell>
                      {execucao.tipo === "passagens" ? (
                        <>
                          <TableCell>—</TableCell>
                          <TableCell align="center">—</TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell>
                            +{execucao.incluidos} · ~{execucao.atualizados} · −{execucao.removidos}
                            <div className={styles.textoSecundario}>incluídos · atualizados · removidos</div>
                          </TableCell>
                          <TableCell align="center">{execucao.digitaisEnviadas}</TableCell>
                        </>
                      )}
                      <TableCell align="center">{execucao.passagensColetadas}</TableCell>
                      <TableCell>{duracao(execucao)}</TableCell>
                      <TableCell>{execucao.disparadoPor ?? "Automática"}</TableCell>
                    </TableRow>
                    {expandida && (
                      <TableRow>
                        <TableCell colSpan={9}>
                          {execucao.mensagemErro && <p className={styles.textoErro}>{execucao.mensagemErro}</p>}
                          {execucao.avisos.length > 0 && (
                            <ul className={styles.avisos}>
                              {execucao.avisos.map((aviso, indice) => (
                                <li key={indice}>{aviso}</li>
                              ))}
                            </ul>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Stack>
    </Card>
  );
}
