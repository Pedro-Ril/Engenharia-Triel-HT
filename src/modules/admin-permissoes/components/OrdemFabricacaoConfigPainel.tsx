"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { Stack } from "@/components/ui/Stack";
import { Switch } from "@/components/ui/Switch";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { TipoProdutoOfAdmin } from "@/modules/consulta-ordem-fabricacao/types/ordemFabricacao.types";

import {
  criarTipoOrdemFabricacao,
  excluirTipoOrdemFabricacao,
  listarTiposOrdemFabricacao,
  salvarTipoOrdemFabricacao,
} from "../services/adminPermissoes.service";
import type { FeedbackHandler } from "../types/toast.types";
import styles from "./OrdemFabricacaoConfigPainel.module.css";

const PASTA_EXEMPLO = "\\\\SERVIDORGERAL\\Triel\\Administrativo\\07_ORDENS DE FABRICAÇÃO\\M - ORDENS SILO GRANELEIRO";

/*
 * As pastas começam todas igual (\\SERVIDORGERAL\Triel\Administrativo\...):
 * na tabela mostra só as duas últimas partes, que é o que diferencia um tipo
 * do outro. O caminho inteiro fica no title.
 */
function pastaResumida(pasta: string): string {
  const partes = pasta.split("\\").filter(Boolean);
  return partes.length > 2 ? `…\\${partes.slice(-2).join("\\")}` : pasta;
}

/* Edição aberta: null = fechada; tipo null = novo. */
type Edicao = { tipo: TipoProdutoOfAdmin | null } | null;

/*
 * Tipos de produto da Consulta Ordem de Fabricação: o que aparece na lista
 * da consulta e a pasta onde cada um procura a planilha (com subpastas). A
 * pasta é conferida pelo servidor ao salvar. Desativar tira o tipo da
 * consulta sem perder o cadastro.
 */
export function OrdemFabricacaoConfigPainel({ onFeedback }: { onFeedback: FeedbackHandler }) {
  const [tipos, setTipos] = useState<TipoProdutoOfAdmin[] | null>(null);
  const [erroCarga, setErroCarga] = useState(false);
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [excluindo, setExcluindo] = useState<TipoProdutoOfAdmin | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [alternando, setAlternando] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    listarTiposOrdemFabricacao().then((dados) => {
      if (!ativo) return;
      if (dados) setTipos(dados);
      else setErroCarga(true);
    });
    return () => {
      ativo = false;
    };
  }, []);

  function substituir(atualizado: TipoProdutoOfAdmin) {
    setTipos((atual) => {
      const lista = atual ?? [];
      const existe = lista.some((t) => t.id === atualizado.id);
      const nova = existe ? lista.map((t) => (t.id === atualizado.id ? atualizado : t)) : [...lista, atualizado];
      return nova.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    });
  }

  async function alternarAtivo(tipo: TipoProdutoOfAdmin) {
    setAlternando(tipo.id);
    try {
      const resultado = await salvarTipoOrdemFabricacao(tipo.id, { nome: tipo.nome, pasta: tipo.pasta, ativo: !tipo.ativo });
      if (resultado.ok && resultado.data) {
        substituir(resultado.data);
      } else {
        onFeedback("danger", "Não foi possível salvar", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setAlternando(null);
    }
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    setConfirmandoExclusao(true);
    try {
      const resultado = await excluirTipoOrdemFabricacao(excluindo.id);
      if (resultado.ok) {
        setTipos((atual) => (atual ?? []).filter((t) => t.id !== excluindo.id));
        onFeedback("success", "Tipo excluído", `${excluindo.nome} saiu da Consulta Ordem de Fabricação.`);
        setExcluindo(null);
      } else {
        onFeedback("danger", "Não foi possível excluir", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setConfirmandoExclusao(false);
    }
  }

  if (erroCarga) {
    return <Alert variant="danger">Não foi possível carregar os tipos de produto.</Alert>;
  }

  if (!tipos) {
    return <Loader label="Carregando tipos de produto..." />;
  }

  return (
    <Stack gap={20}>
      <Alert variant="info">
        Cada tipo de produto aparece na Consulta Ordem de Fabricação e procura a planilha na pasta indicada, incluindo
        as subpastas. O número do equipamento é reconhecido pelo nome do arquivo (&quot;n. 2984&quot;, &quot;N.11509&quot;,
        &quot;nº 1113&quot;, &quot;OSI-6942&quot;...).
      </Alert>

      <Card
        title="Tipos de produto"
        description={`${tipos.filter((t) => t.ativo).length} ativo(s) de ${tipos.length}.`}
        actions={
          <Button onClick={() => setEdicao({ tipo: null })}>
            <Plus size={16} />
            Novo tipo
          </Button>
        }
      >
        {tipos.length === 0 ? (
          <EmptyState title="Nenhum tipo cadastrado" description="Cadastre o primeiro tipo de produto." />
        ) : (
          <Table minWidth={760}>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Tipo de produto</TableHeaderCell>
                <TableHeaderCell>Pasta</TableHeaderCell>
                <TableHeaderCell align="center">Ativo</TableHeaderCell>
                <TableHeaderCell align="right">Ações</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {tipos.map((tipo) => (
                <TableRow key={tipo.id}>
                  <TableCell>
                    <strong>{tipo.nome}</strong>
                  </TableCell>
                  <TableCell>
                    <span className={styles.pasta} title={tipo.pasta}>
                      {pastaResumida(tipo.pasta)}
                    </span>
                  </TableCell>
                  <TableCell align="center">
                    <Switch
                      compact
                      label=""
                      aria-label={tipo.ativo ? `Desativar ${tipo.nome}` : `Ativar ${tipo.nome}`}
                      checked={tipo.ativo}
                      disabled={alternando === tipo.id}
                      onChange={() => void alternarAtivo(tipo)}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <div className={styles.acoes}>
                      <IconButton
                        icon={<Pencil size={16} />}
                        label={`Editar ${tipo.nome}`}
                        size="small"
                        onClick={() => setEdicao({ tipo })}
                      />
                      <IconButton
                        icon={<Trash2 size={16} />}
                        label={`Excluir ${tipo.nome}`}
                        size="small"
                        variant="danger"
                        onClick={() => setExcluindo(tipo)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {edicao && (
        <TipoModal
          tipo={edicao.tipo}
          onFechar={() => setEdicao(null)}
          onSalvo={(salvo) => {
            substituir(salvo);
            setEdicao(null);
            onFeedback("success", "Tipo salvo", `${salvo.nome} já vale para a próxima consulta.`);
          }}
        />
      )}

      <ConfirmDialog
        open={excluindo !== null}
        title="Excluir tipo de produto"
        variant="danger"
        message={
          <>
            <strong>{excluindo?.nome}</strong> sai da Consulta Ordem de Fabricação. As planilhas na pasta não são
            tocadas. Se for só por um tempo, prefira desativar.
          </>
        }
        confirmLabel="Excluir"
        loading={confirmandoExclusao}
        onConfirm={confirmarExclusao}
        onClose={() => setExcluindo(null)}
      />
    </Stack>
  );
}

function TipoModal({
  tipo,
  onFechar,
  onSalvo,
}: {
  tipo: TipoProdutoOfAdmin | null;
  onFechar: () => void;
  onSalvo: (tipo: TipoProdutoOfAdmin) => void;
}) {
  const [nome, setNome] = useState(tipo?.nome ?? "");
  const [pasta, setPasta] = useState(tipo?.pasta ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const dados = { nome: nome.trim(), pasta: pasta.trim() };
      const resultado = tipo
        ? await salvarTipoOrdemFabricacao(tipo.id, { ...dados, ativo: tipo.ativo })
        : await criarTipoOrdemFabricacao(dados);

      if (resultado.ok && resultado.data) onSalvo(resultado.data);
      else setErro(resultado.message ?? "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      open
      size="medium"
      title={tipo ? "Editar tipo de produto" : "Novo tipo de produto"}
      onClose={onFechar}
      footer={
        <>
          <Button variant="secondary" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} loading={salvando} disabled={!nome.trim() || !pasta.trim()}>
            Salvar
          </Button>
        </>
      }
    >
      <Stack gap={16}>
        <Field label="Nome" htmlFor="of-tipo-nome" hint="Como aparece na lista da consulta.">
          <Input id="of-tipo-nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} />
        </Field>
        <Field label="Pasta" htmlFor="of-tipo-pasta" hint={`Caminho de rede completo. Ex.: ${PASTA_EXEMPLO}`}>
          <Input id="of-tipo-pasta" value={pasta} maxLength={400} onChange={(e) => setPasta(e.target.value)} />
        </Field>
        {erro && <Alert variant="danger">{erro}</Alert>}
      </Stack>
    </Modal>
  );
}
