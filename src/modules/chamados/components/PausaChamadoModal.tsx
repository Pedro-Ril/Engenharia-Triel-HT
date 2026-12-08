"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Stack } from "@/components/ui/Stack";
import { Textarea } from "@/components/ui/Textarea";

import { listarMotivosPausaDoChamado, pausarChamado, retomarChamado } from "../services/chamados.service";
import type { OpcaoMotivoPausa } from "../types/chamados.types";

/* Mesmo limite da coluna (LIMITE_OBSERVACAO_PAUSA em src/lib/chamados/chamados.ts). */
const LIMITE_OBSERVACAO = 1000;

interface PausaChamadoModalProps {
  open: boolean;
  numero: number;
  /* "pausar": observação obrigatória; "retomar": opcional. */
  modo: "pausar" | "retomar";
  onClose: () => void;
  onConcluido: () => void;
}

/*
 * Pausa/retomada do chamado. O tempo pausado não conta no tempo do chamado;
 * a observação fica no histórico (conversa + lista de pausas) e vai no
 * e-mail ao solicitante. Ao pausar, o motivo cadastrado do setor é opcional:
 * com ele, o chamado aparece com o nome do motivo no lugar de "Pausado" e o
 * texto da pausa vira "Motivo - observação".
 */
export function PausaChamadoModal({ open, numero, modo, onClose, onConcluido }: PausaChamadoModalProps) {
  const [observacao, setObservacao] = useState("");
  const [motivoPausaId, setMotivoPausaId] = useState("");
  const [motivos, setMotivos] = useState<OpcaoMotivoPausa[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const pausar = modo === "pausar";
  const vazia = !observacao.trim();
  const motivoEscolhido = motivos.find((motivo) => motivo.id === motivoPausaId) ?? null;

  /* Busca na hora de abrir: o setor do chamado pode ter mudado numa transferência. */
  useEffect(() => {
    if (!open || !pausar) return;
    let cancelado = false;

    listarMotivosPausaDoChamado(numero)
      .then((resultado) => {
        if (!cancelado) setMotivos(resultado.ok && resultado.data ? resultado.data : []);
      })
      .catch(() => {
        /* Sem a lista, ainda dá para pausar só com a observação. */
        if (!cancelado) setMotivos([]);
      });

    return () => {
      cancelado = true;
    };
  }, [open, pausar, numero]);

  function fechar() {
    if (salvando) return;
    setObservacao("");
    setMotivoPausaId("");
    setErro(null);
    onClose();
  }

  async function confirmar() {
    if (pausar && vazia) {
      setErro("Informe a observação da pausa.");
      return;
    }

    setErro(null);
    setSalvando(true);

    try {
      const texto = observacao.trim();
      const resultado = pausar
        ? await pausarChamado(numero, texto, motivoPausaId || null)
        : await retomarChamado(numero, texto);

      if (resultado.ok) {
        setObservacao("");
        setMotivoPausaId("");
        onConcluido();
      } else {
        setErro(resultado.message ?? `Não foi possível ${pausar ? "pausar" : "retomar"} o chamado.`);
      }
    } catch {
      setErro(`Não foi possível ${pausar ? "pausar" : "retomar"} o chamado. Tente novamente.`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      open={open}
      title={pausar ? "Pausar chamado" : "Retomar chamado"}
      description={
        pausar
          ? `Enquanto o chamado nº ${numero} estiver pausado, o tempo dele não corre.`
          : `O chamado nº ${numero} volta para "Em andamento" e o tempo volta a contar.`
      }
      size="small"
      onClose={fechar}
      footer={
        <Stack direction="row" justify="end" gap={10}>
          <Button variant="secondary" onClick={fechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={confirmar} loading={salvando} disabled={pausar && vazia}>
            {pausar ? "Pausar" : "Retomar"}
          </Button>
        </Stack>
      }
    >
      <Stack gap={16}>
        {pausar && motivos.length > 0 && (
          <Field
            label="Motivo"
            hint={
              motivoEscolhido
                ? `o chamado vai aparecer como "${motivoEscolhido.nome}"`
                : 'opcional — sem motivo, o chamado aparece como "Pausado"'
            }
          >
            <Dropdown
              value={motivoPausaId}
              disabled={salvando}
              options={[
                { value: "", label: "Sem motivo" },
                ...motivos.map((motivo) => ({ value: motivo.id, label: motivo.nome })),
              ]}
              onValueChange={setMotivoPausaId}
            />
          </Field>
        )}

        <Field
          label="Observação"
          required={pausar}
          hint={
            pausar
              ? motivoEscolhido
                ? `no histórico: "${motivoEscolhido.nome} - " + o que você escrever aqui`
                : "por que o chamado está parado (ex: aguardando peça, retorno de terceiro)"
              : "opcional"
          }
        >
          <Textarea
            value={observacao}
            rows={4}
            maxLength={LIMITE_OBSERVACAO}
            disabled={salvando}
            onChange={(evento) => setObservacao(evento.target.value)}
          />
        </Field>

        <Alert variant="info">
          Fica registrado no histórico com seu nome, data e hora, e o solicitante recebe um e-mail
          com a observação.
        </Alert>

        {erro && <Alert variant="danger">{erro}</Alert>}
      </Stack>
    </Modal>
  );
}
