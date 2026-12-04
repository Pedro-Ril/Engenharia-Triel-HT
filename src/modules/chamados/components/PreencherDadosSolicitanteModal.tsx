"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Stack } from "@/components/ui/Stack";

import { atualizarChamado } from "../services/chamados.service";
import type { OpcoesDadosSemLogin } from "../types/chamados.types";

interface PreencherDadosSolicitanteModalProps {
  numero: number;
  solicitanteNome: string;
  empresaAtual: string | null;
  unidadeAtualId: string | null;
  departamentoAtual: string | null;
  opcoes: OpcoesDadosSemLogin;
  onClose: () => void;
  onSalvo: () => void;
}

/*
 * Chamado aberto sem login: em vez de vincular a um usuário, o atendente
 * só completa empresa, unidade e departamento -- é o que os relatórios
 * usam. Quem usa monta este modal só enquanto ele está aberto, então
 * cada abertura parte dos valores atuais do chamado.
 */
export function PreencherDadosSolicitanteModal({
  numero,
  solicitanteNome,
  empresaAtual,
  unidadeAtualId,
  departamentoAtual,
  opcoes,
  onClose,
  onSalvo,
}: PreencherDadosSolicitanteModalProps) {
  const empresaInicial = opcoes.empresas.some((empresa) => empresa.codigo === empresaAtual) ? (empresaAtual ?? "") : "";
  const [empresa, setEmpresa] = useState(empresaInicial);
  const [unidadeId, setUnidadeId] = useState(() =>
    (opcoes.unidadesPorEmpresa[empresaInicial] ?? []).some((unidade) => unidade.id === unidadeAtualId)
      ? (unidadeAtualId ?? "")
      : ""
  );
  const [departamento, setDepartamento] = useState(departamentoAtual ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const unidadesDaEmpresa = empresa ? (opcoes.unidadesPorEmpresa[empresa] ?? []) : [];
  const faltaUnidade = unidadesDaEmpresa.length > 0 && !unidadeId;

  /* O departamento atual (texto de antes) continua na lista mesmo que não exista mais no AD. */
  const departamentos =
    departamentoAtual && !opcoes.departamentos.includes(departamentoAtual)
      ? [departamentoAtual, ...opcoes.departamentos]
      : opcoes.departamentos;

  function fechar() {
    if (!salvando) onClose();
  }

  async function salvar() {
    if (!empresa) {
      setErro("Selecione a empresa.");
      return;
    }
    if (faltaUnidade) {
      setErro("Selecione a unidade.");
      return;
    }

    setErro(null);
    setSalvando(true);

    try {
      const resultado = await atualizarChamado(numero, {
        dadosSolicitante: { empresa, unidadeId: unidadeId || null, departamento: departamento || null },
      });

      if (resultado.ok) {
        onSalvo();
      } else {
        setErro(resultado.message ?? "Não foi possível salvar os dados.");
      }
    } catch {
      setErro("Não foi possível salvar os dados. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      open
      title="Preencher dados do solicitante"
      description={`Chamado aberto sem login por "${solicitanteNome}".`}
      onClose={fechar}
      footer={
        <Stack direction="row" justify="end" gap={10}>
          <Button variant="secondary" onClick={fechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={salvar} loading={salvando} disabled={!empresa || faltaUnidade}>
            Salvar dados
          </Button>
        </Stack>
      }
    >
      <Stack gap={16}>
        <Field label="Empresa" required>
          <Dropdown
            value={empresa}
            placeholder="Selecione a empresa"
            disabled={salvando}
            onValueChange={(valor) => {
              setEmpresa(valor);
              setUnidadeId("");
            }}
            options={opcoes.empresas.map((item) => ({ value: item.codigo, label: item.nome }))}
          />
        </Field>

        {unidadesDaEmpresa.length > 0 && (
          <Field label="Unidade" required>
            <Dropdown
              value={unidadeId}
              placeholder="Selecione a unidade"
              disabled={salvando}
              onValueChange={setUnidadeId}
              options={unidadesDaEmpresa.map((unidade) => ({ value: unidade.id, label: unidade.nome }))}
            />
          </Field>
        )}

        <Field label="Departamento" hint="os departamentos cadastrados no AD">
          <Dropdown
            value={departamento}
            placeholder="Sem departamento"
            disabled={salvando}
            onValueChange={setDepartamento}
            options={[
              { value: "", label: "Sem departamento" },
              ...departamentos.map((nome) => ({ value: nome, label: nome })),
            ]}
          />
        </Field>

        <Alert variant="info">
          Esses dados entram nos relatórios e a alteração fica no histórico. Se a pessoa tiver login,
          prefira &quot;Vincular&quot; — aí o chamado também aparece em &quot;Meus chamados&quot; dela.
        </Alert>

        {erro && <Alert variant="danger">{erro}</Alert>}
      </Stack>
    </Modal>
  );
}
