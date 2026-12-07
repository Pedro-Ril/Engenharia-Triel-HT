"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Stack } from "@/components/ui/Stack";
import { Textarea } from "@/components/ui/Textarea";

import { pausarChamado, retomarChamado } from "../services/chamados.service";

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
 * e-mail ao solicitante.
 */
export function PausaChamadoModal({ open, numero, modo, onClose, onConcluido }: PausaChamadoModalProps) {
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const pausar = modo === "pausar";
  const vazia = !observacao.trim();

  function fechar() {
    if (salvando) return;
    setObservacao("");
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
      const resultado = pausar ? await pausarChamado(numero, texto) : await retomarChamado(numero, texto);

      if (resultado.ok) {
        setObservacao("");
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
        <Field
          label="Observação"
          required={pausar}
          hint={
            pausar
              ? "por que o chamado está parado (ex: aguardando peça, retorno de terceiro)"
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
