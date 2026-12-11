"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";

import { buscarColaboradoresCatracaAdmin, sincronizarPessoasCatracaAdmin } from "../services/catracas-admin.service";
import type { Catraca, FuncionarioSiaCatraca, ResumoExecucao } from "../types/catracas.types";
import styles from "./Catracas.module.css";

const MAX_PESSOAS = 20;

interface CatracasSincronizarPessoasProps {
  catraca: Catraca;
  onClose: () => void;
  onConcluido: () => void;
}

function chave(funcionario: { codEmpresa: string; codFuncionario: number }) {
  return `${funcionario.codEmpresa}-${funcionario.codFuncionario}`;
}

/*
 * Período de testes: sincroniza só as pessoas escolhidas (até 20).
 * Entra/atualiza quem está ativo com crachá; sai quem o portal tinha
 * colocado e não está mais. O resto da catraca não é tocado.
 */
export function CatracasSincronizarPessoas({ catraca, onClose, onConcluido }: CatracasSincronizarPessoasProps) {
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<FuncionarioSiaCatraca[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState<string | null>(null);
  const [escolhidas, setEscolhidas] = useState<Map<string, FuncionarioSiaCatraca>>(new Map());

  const [confirmando, setConfirmando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [resumo, setResumo] = useState<ResumoExecucao | null>(null);
  const [erroSincronizacao, setErroSincronizacao] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setBusca(buscaDigitada.trim()), 400);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  useEffect(() => {
    if (busca.length < 2) return;
    let cancelado = false;
    setBuscando(true);
    buscarColaboradoresCatracaAdmin(catraca.id, busca).then((resposta) => {
      if (cancelado) return;
      setResultados(resposta.ok && resposta.data ? resposta.data : []);
      setErroBusca(resposta.ok ? null : resposta.message ?? "Não foi possível buscar no SIA.");
      setBuscando(false);
    });
    return () => {
      cancelado = true;
    };
  }, [busca, catraca.id]);

  function alternar(funcionario: FuncionarioSiaCatraca, marcado: boolean) {
    setEscolhidas((atual) => {
      const nova = new Map(atual);
      if (marcado) nova.set(chave(funcionario), funcionario);
      else nova.delete(chave(funcionario));
      return nova;
    });
  }

  async function sincronizar() {
    setConfirmando(false);
    setSincronizando(true);
    setResumo(null);
    setErroSincronizacao(null);
    try {
      const resposta = await sincronizarPessoasCatracaAdmin(
        catraca.id,
        [...escolhidas.values()].map((funcionario) => ({
          codEmpresa: funcionario.codEmpresa,
          codFuncionario: funcionario.codFuncionario,
          nome: funcionario.nome,
        }))
      );
      if (resposta.ok && resposta.data) {
        setResumo(resposta.data);
        setEscolhidas(new Map());
        setResultados(null);
        setBuscaDigitada("");
        onConcluido();
      } else {
        setErroSincronizacao(resposta.message ?? "Não foi possível sincronizar.");
      }
    } finally {
      setSincronizando(false);
    }
  }

  const quantidade = escolhidas.size;
  const mostrarResultados = busca.length >= 2;

  return (
    <>
      <Modal
        open
        size="large"
        title={`Sincronizar pessoas em "${catraca.nome}"`}
        description={`Envia, atualiza ou tira da catraca só as pessoas escolhidas (até ${MAX_PESSOAS}). O resto da catraca não é tocado.`}
        onClose={sincronizando ? () => undefined : onClose}
        footer={
          <Stack direction="row" justify="end" gap={10}>
            <Button variant="secondary" onClick={onClose} disabled={sincronizando}>
              Fechar
            </Button>
            <Button onClick={() => setConfirmando(true)} loading={sincronizando} loadingLabel="Sincronizando..." disabled={quantidade === 0}>
              {quantidade === 0 ? "Sincronizar" : `Sincronizar ${quantidade} pessoa(s)`}
            </Button>
          </Stack>
        }
      >
        <Stack gap={16}>
          {resumo && (
            <Alert variant={resumo.avisos.length > 0 ? "warning" : "success"} title="Sincronização concluída">
              {resumo.incluidos} incluída(s), {resumo.atualizados} atualizada(s), {resumo.removidos} removida(s),{" "}
              {resumo.digitaisEnviadas} com digitais enviadas, {resumo.passagensColetadas} passagem(ns) nova(s).
              {resumo.avisos.length > 0 && (
                <ul className={styles.avisos}>
                  {resumo.avisos.map((aviso, indice) => (
                    <li key={indice}>{aviso}</li>
                  ))}
                </ul>
              )}
            </Alert>
          )}
          {erroSincronizacao && <Alert variant="danger">{erroSincronizacao}</Alert>}

          <Field label="Buscar no SIA" hint="nome, código do funcionário ou número do crachá">
            <Input
              value={buscaDigitada}
              onChange={(event) => setBuscaDigitada(event.target.value)}
              placeholder="Digite pelo menos 2 caracteres"
              disabled={sincronizando}
            />
          </Field>

          {quantidade > 0 && (
            <Stack direction="row" gap={6} align="center" className={styles.numeros}>
              <span className={styles.resumoRodape}>Escolhidas:</span>
              {[...escolhidas.values()].map((funcionario) => (
                <Badge key={chave(funcionario)} variant="primary">
                  {funcionario.nome}
                </Badge>
              ))}
              <Button variant="secondary" onClick={() => setEscolhidas(new Map())} disabled={sincronizando}>
                Limpar
              </Button>
            </Stack>
          )}

          {mostrarResultados &&
            (buscando && !resultados ? (
              <Loader label="Buscando no SIA..." />
            ) : erroBusca ? (
              <Alert variant="danger">{erroBusca}</Alert>
            ) : !resultados || resultados.length === 0 ? (
              <EmptyState icon={<Search size={28} />} title="Ninguém encontrado nas empresas desta catraca" />
            ) : (
              <Table minWidth={720}>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell> </TableHeaderCell>
                    <TableHeaderCell>Nome</TableHeaderCell>
                    <TableHeaderCell>Situação no SIA</TableHeaderCell>
                    <TableHeaderCell>Crachá</TableHeaderCell>
                    <TableHeaderCell align="center">Digitais</TableHeaderCell>
                    <TableHeaderCell>Catraca</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {resultados.map((funcionario) => {
                    const marcado = escolhidas.has(chave(funcionario));
                    return (
                      <TableRow key={chave(funcionario)}>
                        <TableCell>
                          <div className={styles.centro}>
                            <Checkbox
                              label=""
                              aria-label={`Escolher ${funcionario.nome}`}
                              checked={marcado}
                              disabled={sincronizando || (!marcado && quantidade >= MAX_PESSOAS)}
                              onChange={(event) => alternar(funcionario, event.target.checked)}
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>{funcionario.nome}</div>
                          <div className={styles.textoSecundario}>
                            Empresa {funcionario.codEmpresa} · código {funcionario.codFuncionario}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={funcionario.ativo ? "success" : "neutral"}>
                            {funcionario.ativo ? "Ativo" : "Demitido"}
                          </Badge>
                        </TableCell>
                        <TableCell>{funcionario.cartao ?? "—"}</TableCell>
                        <TableCell align="center">{funcionario.qtdDigitais}</TableCell>
                        <TableCell>
                          {funcionario.naCatraca ? <Badge variant="info">Na catraca</Badge> : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            ))}
        </Stack>
      </Modal>

      <ConfirmDialog
        open={confirmando}
        title={`Sincronizar ${quantidade} pessoa(s)?`}
        message={`Quem está ativo com crachá no SIA entra (ou é atualizado) em "${catraca.nome}", com as digitais. Quem o portal tinha colocado e não está mais ativo é tirado da catraca. Ninguém além das escolhidas é alterado.`}
        confirmLabel="Sincronizar"
        onConfirm={sincronizar}
        onClose={() => setConfirmando(false)}
      />
    </>
  );
}
