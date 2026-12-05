"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Stack } from "@/components/ui/Stack";

import {
  atualizarChamado,
  buscarOpcoesUnidadeChamado,
  type UsuarioParaSelecao,
} from "../services/chamados.service";
import type { OpcoesUnidadeChamado } from "../types/chamados.types";
import styles from "./Chamados.module.css";
import { UsuarioAutocomplete } from "./UsuarioAutocomplete";

interface TrocarSolicitanteModalProps {
  open: boolean;
  numero: number;
  solicitanteAtualNome: string;
  solicitanteAtualId: string | null;
  unidadeAtualId: string | null;
  onClose: () => void;
  onTrocado: () => void;
}

/* Sem solicitanteAtualId = chamado aberto sem login: o modal vira "vincular a um usuário". */

/*
 * Corrige um chamado aberto em nome da pessoa errada: escolhe a pessoa
 * certa, confere quem é (departamento/e-mail) e, se ela puder ter mais
 * de uma unidade, qual vale. O servidor regrava o "retrato" do
 * solicitante no chamado e registra a troca no histórico.
 */
export function TrocarSolicitanteModal({
  open,
  numero,
  solicitanteAtualNome,
  solicitanteAtualId,
  unidadeAtualId,
  onClose,
  onTrocado,
}: TrocarSolicitanteModalProps) {
  const [selecionado, setSelecionado] = useState<UsuarioParaSelecao | null>(null);
  const [opcoesUnidade, setOpcoesUnidade] = useState<OpcoesUnidadeChamado | null>(null);
  const [unidadeId, setUnidadeId] = useState("");
  const [carregandoUnidades, setCarregandoUnidades] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  /* Resposta atrasada de uma pessoa já trocada é descartada. */
  const buscaRef = useRef(0);

  function limpar() {
    buscaRef.current++;
    setSelecionado(null);
    setOpcoesUnidade(null);
    setUnidadeId("");
    setCarregandoUnidades(false);
    setErro(null);
  }

  function fechar() {
    if (salvando) return;
    limpar();
    onClose();
  }

  async function selecionar(usuario: UsuarioParaSelecao) {
    setErro(null);

    if (usuario.id.toLowerCase() === (solicitanteAtualId ?? "").toLowerCase()) {
      setErro(`${usuario.nomeExibicao} já é o solicitante deste chamado.`);
      return;
    }

    const busca = ++buscaRef.current;
    setSelecionado(usuario);
    setOpcoesUnidade(null);
    setUnidadeId("");
    setCarregandoUnidades(true);

    try {
      const resultado = await buscarOpcoesUnidadeChamado(usuario.id);
      if (busca !== buscaRef.current) return;

      if (resultado.ok && resultado.data) {
        const opcoes = resultado.data;
        setOpcoesUnidade(opcoes);
        /* Se a unidade atual do chamado também serve para a pessoa nova, já vem marcada. */
        const atualServe = opcoes.unidades.some(
          (unidade) => unidade.id.toLowerCase() === (unidadeAtualId ?? "").toLowerCase()
        );
        setUnidadeId(
          opcoes.modo === "fixa"
            ? (opcoes.unidades[0]?.id ?? "")
            : opcoes.modo === "escolher" && atualServe && unidadeAtualId
              ? unidadeAtualId
              : ""
        );
      } else {
        setErro(resultado.message ?? "Não foi possível carregar as unidades dessa pessoa.");
      }
    } catch {
      if (busca === buscaRef.current) setErro("Não foi possível carregar as unidades dessa pessoa.");
    } finally {
      if (busca === buscaRef.current) setCarregandoUnidades(false);
    }
  }

  const precisaUnidade = opcoesUnidade?.modo === "escolher" && !unidadeId;
  const semLogin = !solicitanteAtualId;

  async function confirmar() {
    if (!selecionado) return;

    if (precisaUnidade) {
      setErro("Selecione a unidade deste chamado.");
      return;
    }

    setErro(null);
    setSalvando(true);

    try {
      const resultado = await atualizarChamado(numero, {
        solicitanteUsuarioId: selecionado.id,
        ...(opcoesUnidade?.modo === "escolher" && unidadeId ? { solicitanteUnidadeId: unidadeId } : {}),
      });

      if (resultado.ok) {
        limpar();
        onTrocado();
      } else {
        setErro(resultado.message ?? "Não foi possível trocar o solicitante.");
      }
    } catch {
      setErro("Não foi possível trocar o solicitante. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      open={open}
      title={semLogin ? "Vincular a um usuário" : "Trocar solicitante"}
      description={
        semLogin
          ? `O chamado nº ${numero} foi aberto sem login por "${solicitanteAtualNome}".`
          : `Hoje o chamado nº ${numero} está no nome de ${solicitanteAtualNome}.`
      }
      onClose={fechar}
      footer={
        <Stack direction="row" justify="end" gap={10}>
          <Button variant="secondary" onClick={fechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button
            onClick={confirmar}
            loading={salvando}
            disabled={!selecionado || carregandoUnidades || precisaUnidade}
          >
            {semLogin ? "Vincular" : "Trocar solicitante"}
          </Button>
        </Stack>
      }
    >
      <Stack gap={16}>
        {selecionado ? (
          <div className={styles.pessoaEscolhida}>
            <div className={styles.pessoaEscolhidaTexto}>
              <strong>{selecionado.nomeExibicao}</strong>
              <span>
                {[selecionado.departamento ?? "Sem departamento", selecionado.email ?? "sem e-mail"].join(
                  " · "
                )}
              </span>
            </div>
            <button
              type="button"
              className={styles.copiaChipRemover}
              aria-label="Escolher outra pessoa"
              disabled={salvando}
              onClick={limpar}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <Field
            label={semLogin ? "Usuário" : "Novo solicitante"}
            hint="busque pelo nome ou e-mail e confira o departamento"
          >
            <UsuarioAutocomplete
              listaNoFluxo
              placeholder="Buscar usuário por nome ou e-mail"
              onSelecionar={selecionar}
            />
          </Field>
        )}

        {selecionado &&
          (carregandoUnidades ? (
            <Field label="Unidade">
              <Input value="Carregando unidades..." disabled readOnly />
            </Field>
          ) : opcoesUnidade?.modo === "fixa" ? (
            <Field label="Unidade" hint="a cadastrada para essa pessoa">
              <Input value={opcoesUnidade.unidades[0]?.nome ?? ""} disabled readOnly />
            </Field>
          ) : opcoesUnidade?.modo === "escolher" ? (
            <Field label="Unidade" required hint="de qual unidade é este chamado">
              <Dropdown
                value={unidadeId}
                onValueChange={setUnidadeId}
                placeholder="Selecione a unidade"
                options={opcoesUnidade.unidades.map((unidade) => ({ value: unidade.id, label: unidade.nome }))}
              />
            </Field>
          ) : null)}

        {selecionado && (
          <Alert variant="warning">
            {semLogin ? (
              <>
                O chamado passa a aparecer em &quot;Meus chamados&quot; de {selecionado.nomeExibicao}, e
                empresa, departamento, contato e unidade passam a ser os do cadastro desse usuário.{" "}
                {selecionado.nomeExibicao} recebe um e-mail avisando.
              </>
            ) : (
              <>
                O chamado sai de &quot;Meus chamados&quot; de {solicitanteAtualNome} e passa para os de{" "}
                {selecionado.nomeExibicao}. Empresa, departamento, contato e unidade passam a ser os da
                pessoa nova. As duas recebem um e-mail avisando da correção.
              </>
            )}{" "}
            Fica registrado no histórico.
          </Alert>
        )}

        {erro && <Alert variant="danger">{erro}</Alert>}
      </Stack>
    </Modal>
  );
}
