"use client";

import { useEffect, useState } from "react";
import { Clock3, Pencil } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dropdown } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormGrid } from "@/components/ui/FormGrid";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { NumberInput } from "@/components/ui/NumberInput";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Stack } from "@/components/ui/Stack";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { atualizarAutoResolucaoSetor } from "@/modules/chamados/services/chamados.service";
import type { SetorAceiteChamados } from "@/modules/chamados/types/chamados.types";

import { buscarConfigChamados } from "../services/adminPermissoes.service";
import type { FeedbackHandler } from "../types/toast.types";

type Modo = "padrao" | "proprio" | "nunca";
type Unidade = "horas" | "dias";

const HORAS_MAXIMAS = 365 * 24;

function descreverHoras(horas: number): string {
  if (horas % 24 === 0) {
    const dias = horas / 24;
    return `${dias} ${dias === 1 ? "dia" : "dias"}`;
  }
  return `${horas} ${horas === 1 ? "hora" : "horas"}`;
}

interface PrazosFechamentoChamadosPainelProps {
  setores: SetorAceiteChamados[];
  onSetorAtualizado: (setorId: string, autoResolucaoHoras: number | null) => void;
  onFeedback: FeedbackHandler;
}

/*
 * Prazo de fechamento automático por setor: chamado marcado como
 * resolvido pelo atendente que fica esperando a confirmação do
 * solicitante vira "resolvido" sozinho depois desse prazo. Sem prazo
 * próprio, o setor segue o padrão geral (card "Configurações", em dias).
 */
export function PrazosFechamentoChamadosPainel({
  setores,
  onSetorAtualizado,
  onFeedback,
}: PrazosFechamentoChamadosPainelProps) {
  const [diasPadrao, setDiasPadrao] = useState<number | null>(null);

  const [editando, setEditando] = useState<SetorAceiteChamados | null>(null);
  const [modo, setModo] = useState<Modo>("padrao");
  const [quantidade, setQuantidade] = useState("");
  const [unidade, setUnidade] = useState<Unidade>("dias");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    buscarConfigChamados()
      .then((config) => setDiasPadrao(config?.diasAutoResolucao ?? null))
      .catch(() => setDiasPadrao(null));
  }, []);

  const textoPadrao = diasPadrao ? `Padrão geral (${descreverHoras(diasPadrao * 24)})` : "Padrão geral (desligado)";

  function abrir(setor: SetorAceiteChamados) {
    setEditando(setor);
    setErro(null);

    if (setor.autoResolucaoHoras === null) {
      setModo("padrao");
      setQuantidade("");
      setUnidade("dias");
    } else if (setor.autoResolucaoHoras === 0) {
      setModo("nunca");
      setQuantidade("");
      setUnidade("dias");
    } else {
      setModo("proprio");
      const emDias = setor.autoResolucaoHoras % 24 === 0;
      setUnidade(emDias ? "dias" : "horas");
      setQuantidade(String(emDias ? setor.autoResolucaoHoras / 24 : setor.autoResolucaoHoras));
    }
  }

  async function salvar() {
    if (!editando) return;

    let horas: number | null = null;
    if (modo === "nunca") horas = 0;
    if (modo === "proprio") {
      const numero = Number(quantidade);
      if (!Number.isInteger(numero) || numero < 1) {
        setErro("Informe um número inteiro maior que zero.");
        return;
      }
      horas = unidade === "dias" ? numero * 24 : numero;
      if (horas > HORAS_MAXIMAS) {
        setErro("O prazo máximo é de 365 dias.");
        return;
      }
    }

    setErro(null);
    setSalvando(true);

    try {
      const resultado = await atualizarAutoResolucaoSetor(editando.id, horas);

      if (resultado.ok) {
        onSetorAtualizado(editando.id, horas);
        onFeedback(
          "success",
          "Prazo salvo",
          horas === null
            ? `${editando.nome} segue o padrão geral.`
            : horas === 0
              ? `Chamados de ${editando.nome} não fecham mais sozinhos.`
              : `Chamados de ${editando.nome} fecham sozinhos após ${descreverHoras(horas)}.`
        );
        setEditando(null);
      } else {
        setErro(resultado.message ?? "Não foi possível salvar o prazo.");
      }
    } catch {
      setErro("Não foi possível salvar o prazo. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card
      title="Fechamento automático por setor"
      description="Chamado marcado como resolvido pelo atendente que fica esperando a confirmação do solicitante vira 'resolvido' sozinho depois deste prazo. Sem prazo próprio, o setor segue o padrão geral do card Configurações."
    >
      {setores.length === 0 ? (
        <EmptyState
          icon={<Clock3 size={28} />}
          title="Nenhum setor aceita chamados"
          description="Habilite um setor no card acima para definir o prazo dele."
        />
      ) : (
        <Table minWidth={480}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Setor</TableHeaderCell>
              <TableHeaderCell>Fecha sozinho após</TableHeaderCell>
              <TableHeaderCell align="center">Ações</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {setores.map((setor) => (
              <TableRow key={setor.id}>
                <TableCell>{setor.nome}</TableCell>
                <TableCell>
                  {setor.autoResolucaoHoras === null ? (
                    <span style={{ color: "var(--text-muted)" }}>{textoPadrao}</span>
                  ) : setor.autoResolucaoHoras === 0 ? (
                    <Badge variant="neutral">Não fecha sozinho</Badge>
                  ) : (
                    <Badge variant="info">{descreverHoras(setor.autoResolucaoHoras)}</Badge>
                  )}
                </TableCell>
                <TableCell align="center">
                  <IconButton
                    icon={<Pencil size={15} />}
                    label="Editar prazo"
                    size="small"
                    onClick={() => abrir(setor)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Modal
        open={editando !== null}
        onClose={() => setEditando(null)}
        title="Prazo de fechamento automático"
        description={editando?.nome}
        footer={
          <Stack direction="row" justify="end" gap={10}>
            <Button variant="secondary" onClick={() => setEditando(null)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={() => void salvar()} loading={salvando}>
              Salvar
            </Button>
          </Stack>
        }
      >
        <Stack gap={16}>
          <RadioGroup
            name="modoPrazoFechamento"
            value={modo}
            onValueChange={(valor) => {
              setModo(valor as Modo);
              setErro(null);
            }}
            options={[
              { value: "padrao", label: textoPadrao },
              { value: "proprio", label: "Prazo próprio deste setor" },
              { value: "nunca", label: "Não fechar sozinho", description: "O chamado espera a confirmação indefinidamente." },
            ]}
          />

          {modo === "proprio" && (
            <FormGrid columns={2}>
              <Field label="Prazo" htmlFor="prazoFechamentoQuantidade" error={erro ?? undefined}>
                <NumberInput
                  id="prazoFechamentoQuantidade"
                  min={1}
                  value={quantidade}
                  placeholder="Ex: 8"
                  onChange={(event) => setQuantidade(event.target.value)}
                />
              </Field>
              <Field label="Unidade">
                <Dropdown
                  value={unidade}
                  options={[
                    { value: "horas", label: "Horas" },
                    { value: "dias", label: "Dias" },
                  ]}
                  onValueChange={(valor) => setUnidade(valor as Unidade)}
                />
              </Field>
            </FormGrid>
          )}

          {modo !== "proprio" && erro && <span style={{ color: "var(--danger-text)" }}>{erro}</span>}
        </Stack>
      </Modal>
    </Card>
  );
}
