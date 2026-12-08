"use client";

import { useEffect, useMemo, useState } from "react";
import { PauseCircle, Pencil, Plus, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormGrid } from "@/components/ui/FormGrid";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { NumberInput } from "@/components/ui/NumberInput";
import { Stack } from "@/components/ui/Stack";
import { Switch } from "@/components/ui/Switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import {
  atualizarMotivoPausaChamados,
  criarMotivoPausaChamados,
  excluirMotivoPausaChamados,
  listarMotivosPausaChamados,
} from "@/modules/chamados/services/chamados.service";
import type { MotivoPausaChamado, SetorAceiteChamados } from "@/modules/chamados/types/chamados.types";

import type { FeedbackHandler } from "../types/toast.types";
import styles from "./AdminPermissoes.module.css";

/* Mesmo limite da coluna (LIMITE_NOME_MOTIVO_PAUSA em src/lib/chamados/motivos-pausa.ts). */
const LIMITE_NOME = 100;

interface MotivosPausaChamadosPainelProps {
  /* Só os setores que aceitam chamados -- os outros não têm chamado para pausar. */
  setores: SetorAceiteChamados[];
  onFeedback: FeedbackHandler;
}

function novoMotivoInicial() {
  return { setorId: "", nome: "", ordem: "0" };
}

/*
 * Motivos de pausa por setor (ver src/lib/chamados/motivos-pausa.ts). Mesmo
 * jeito das categorias: formulário de inclusão e uma tabela por setor.
 */
export function MotivosPausaChamadosPainel({ setores, onFeedback }: MotivosPausaChamadosPainelProps) {
  const [carregando, setCarregando] = useState(true);
  const [motivos, setMotivos] = useState<MotivoPausaChamado[]>([]);

  const [novo, setNovo] = useState(novoMotivoInicial());
  const [criando, setCriando] = useState(false);
  const [erroCriacao, setErroCriacao] = useState<string | null>(null);
  const [alterandoAtivo, setAlterandoAtivo] = useState<string | null>(null);

  const [editando, setEditando] = useState<MotivoPausaChamado | null>(null);
  const [formEdicao, setFormEdicao] = useState({ nome: "", ordem: "0" });
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [erroEdicao, setErroEdicao] = useState<string | null>(null);

  const [excluindo, setExcluindo] = useState<MotivoPausaChamado | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;

    listarMotivosPausaChamados()
      .then((lista) => {
        if (!cancelado) setMotivos(lista);
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });

    return () => {
      cancelado = true;
    };
  }, []);

  const motivosPorSetor = useMemo(() => {
    const mapa = new Map<string, { setorNome: string; itens: MotivoPausaChamado[] }>();

    for (const motivo of motivos) {
      if (!mapa.has(motivo.setorId)) {
        mapa.set(motivo.setorId, { setorNome: motivo.setorNome, itens: [] });
      }
      mapa.get(motivo.setorId)?.itens.push(motivo);
    }

    return Array.from(mapa.values()).sort((a, b) => a.setorNome.localeCompare(b.setorNome, "pt-BR"));
  }, [motivos]);

  function substituir(motivo: MotivoPausaChamado) {
    setMotivos((atual) => atual.map((item) => (item.id === motivo.id ? motivo : item)));
  }

  async function handleCriar() {
    setErroCriacao(null);
    setCriando(true);

    try {
      const resultado = await criarMotivoPausaChamados({
        setorId: novo.setorId,
        nome: novo.nome,
        ordem: Number(novo.ordem) || 0,
      });

      if (resultado.ok && resultado.data) {
        const criado = resultado.data;
        setMotivos((atual) => [...atual, criado]);
        setNovo((atual) => ({ ...novoMotivoInicial(), setorId: atual.setorId }));
        onFeedback("success", "Motivo criado", `"${criado.nome}" foi cadastrado.`);
      } else {
        setErroCriacao(resultado.message ?? "Não foi possível criar o motivo.");
      }
    } finally {
      setCriando(false);
    }
  }

  async function alternarAtivo(motivo: MotivoPausaChamado, ativo: boolean) {
    setAlterandoAtivo(motivo.id);

    try {
      const resultado = await atualizarMotivoPausaChamados(motivo.id, { ativo });

      if (resultado.ok && resultado.data) {
        substituir(resultado.data);
      } else {
        onFeedback("danger", "Não foi possível atualizar o motivo", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setAlterandoAtivo(null);
    }
  }

  function abrirEdicao(motivo: MotivoPausaChamado) {
    setEditando(motivo);
    setErroEdicao(null);
    setFormEdicao({ nome: motivo.nome, ordem: String(motivo.ordem) });
  }

  async function handleSalvarEdicao() {
    if (!editando) return;

    setErroEdicao(null);
    setSalvandoEdicao(true);

    try {
      const resultado = await atualizarMotivoPausaChamados(editando.id, {
        nome: formEdicao.nome,
        ordem: Number(formEdicao.ordem) || 0,
      });

      if (resultado.ok && resultado.data) {
        substituir(resultado.data);
        onFeedback("success", "Motivo atualizado", `"${resultado.data.nome}" foi atualizado.`);
        setEditando(null);
      } else {
        setErroEdicao(resultado.message ?? "Não foi possível salvar as alterações.");
      }
    } finally {
      setSalvandoEdicao(false);
    }
  }

  async function handleConfirmarExclusao() {
    if (!excluindo) return;

    setErroExclusao(null);
    setConfirmandoExclusao(true);

    try {
      const resultado = await excluirMotivoPausaChamados(excluindo.id);

      if (resultado.ok) {
        setMotivos((atual) => atual.filter((item) => item.id !== excluindo.id));
        onFeedback("success", "Motivo excluído", `"${excluindo.nome}" foi removido.`);
        setExcluindo(null);
      } else {
        setErroExclusao(resultado.message ?? "Não foi possível excluir o motivo.");
      }
    } finally {
      setConfirmandoExclusao(false);
    }
  }

  return (
    <>
      <Card
        title="Motivos de pausa"
        description='Cada setor tem sua própria lista. Ao pausar um chamado, o atendente pode escolher um motivo (opcional): o chamado passa a aparecer com o nome do motivo no lugar de "Pausado", e a observação, que continua obrigatória, fica "Motivo - observação" no histórico. Motivo inativo some da tela de pausar, mas continua no histórico das pausas que já o usaram.'
      >
        {carregando ? (
          <Loader label="Carregando motivos de pausa..." />
        ) : (
          <Stack gap={16}>
            {motivos.length === 0 && (
              <EmptyState
                icon={<PauseCircle size={28} />}
                title="Nenhum motivo de pausa cadastrado"
                description='Sem motivos, os chamados pausados aparecem sempre como "Pausado".'
              />
            )}

            <FormGrid columns={3}>
              <Field label="Setor">
                <Dropdown
                  value={novo.setorId}
                  placeholder="Selecione o setor"
                  options={setores.map((setor) => ({ value: setor.id, label: setor.nome }))}
                  onValueChange={(valor) => setNovo((atual) => ({ ...atual, setorId: valor }))}
                />
              </Field>

              <Field label="Nome" hint='ex.: "Manutenção externa", "Aguardando peça"'>
                <Input
                  value={novo.nome}
                  maxLength={LIMITE_NOME}
                  onChange={(event) => setNovo((atual) => ({ ...atual, nome: event.target.value }))}
                />
              </Field>

              <Field label="Ordem">
                <NumberInput
                  value={novo.ordem}
                  onChange={(event) => setNovo((atual) => ({ ...atual, ordem: event.target.value }))}
                />
              </Field>
            </FormGrid>

            {erroCriacao && <Alert variant="danger">{erroCriacao}</Alert>}

            <Stack direction="row" justify="end">
              <Button
                variant="secondary"
                onClick={handleCriar}
                loading={criando}
                disabled={!novo.setorId || !novo.nome.trim()}
              >
                <Plus size={16} />
                Novo motivo
              </Button>
            </Stack>
          </Stack>
        )}
      </Card>

      {motivosPorSetor.map((grupo) => (
        <Card
          key={grupo.setorNome}
          title={`Motivos de pausa — ${grupo.setorNome}`}
          description={`${grupo.itens.length} motivo(s)`}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Nome</TableHeaderCell>
                <TableHeaderCell align="center">Ordem</TableHeaderCell>
                <TableHeaderCell align="center">Ativo</TableHeaderCell>
                <TableHeaderCell align="center">Ações</TableHeaderCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {grupo.itens.map((motivo) => (
                <TableRow key={motivo.id}>
                  <TableCell>{motivo.nome}</TableCell>
                  <TableCell align="center">{motivo.ordem}</TableCell>
                  <TableCell align="center">
                    <div className={styles.checkboxCentro}>
                      <Switch
                        label=""
                        compact
                        checked={motivo.ativo}
                        disabled={alterandoAtivo === motivo.id}
                        onChange={(event) => alternarAtivo(motivo, event.target.checked)}
                      />
                    </div>
                  </TableCell>
                  <TableCell align="center">
                    <Stack direction="row" gap={6} justify="center">
                      <IconButton
                        icon={<Pencil size={15} />}
                        label={`Editar motivo ${motivo.nome}`}
                        size="small"
                        onClick={() => abrirEdicao(motivo)}
                      />
                      <IconButton
                        icon={<Trash2 size={15} />}
                        label={`Excluir motivo ${motivo.nome}`}
                        size="small"
                        variant="danger"
                        onClick={() => setExcluindo(motivo)}
                      />
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}

      <Modal
        open={editando !== null}
        title="Editar motivo de pausa"
        size="small"
        onClose={() => setEditando(null)}
        footer={
          <Stack direction="row" justify="end" gap={10}>
            <Button variant="secondary" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button onClick={handleSalvarEdicao} loading={salvandoEdicao} disabled={!formEdicao.nome.trim()}>
              Salvar
            </Button>
          </Stack>
        }
      >
        <Stack gap={16}>
          <Field label="Nome" hint="pausas antigas continuam com o nome de quando foram feitas">
            <Input
              value={formEdicao.nome}
              maxLength={LIMITE_NOME}
              onChange={(event) => setFormEdicao((atual) => ({ ...atual, nome: event.target.value }))}
            />
          </Field>

          <Field label="Ordem">
            <NumberInput
              value={formEdicao.ordem}
              onChange={(event) => setFormEdicao((atual) => ({ ...atual, ordem: event.target.value }))}
            />
          </Field>

          {erroEdicao && <Alert variant="danger">{erroEdicao}</Alert>}
        </Stack>
      </Modal>

      <ConfirmDialog
        open={excluindo !== null}
        title="Excluir motivo de pausa?"
        variant="danger"
        message={
          excluindo
            ? erroExclusao ??
              `"${excluindo.nome}" será removido. Se já tiver sido usado em alguma pausa, a exclusão não será possível — desative-o nesse caso.`
            : ""
        }
        confirmLabel="Excluir"
        loading={confirmandoExclusao}
        onConfirm={handleConfirmarExclusao}
        onClose={() => {
          setExcluindo(null);
          setErroExclusao(null);
        }}
      />
    </>
  );
}
