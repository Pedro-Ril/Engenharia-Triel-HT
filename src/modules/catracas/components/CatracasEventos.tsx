"use client";

import { useCallback, useEffect, useState } from "react";
import { ListChecks, Pencil, Plus, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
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
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import {
  excluirEventoCatracaAdmin,
  listarEventosCatracasAdmin,
  salvarEventoCatracaAdmin,
} from "../services/catracas-admin.service";
import type { CategoriaEvento, EventoCatraca, MapaEventos } from "../types/catracas.types";
import { CATEGORIAS_EVENTO, categoriaEvento } from "./categorias-evento";
import styles from "./Catracas.module.css";

interface CatracasEventosProps {
  onFeedback: FeedbackHandler;
}

interface FormEvento {
  /* null = código novo (campo editável); número = editando um código já existente. */
  codigoFixo: number | null;
  codigo: string;
  descricao: string;
  categoria: CategoriaEvento;
}

function formatarCodigo(codigo: number): string {
  return String(codigo).padStart(3, "0");
}

function formatarDataHora(valor: string): string {
  const [data, hora] = valor.split("T");
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano} ${hora.slice(0, 5)}`;
}

/*
 * Significado do "tipo" de cada passagem. Vale para todas as catracas
 * Topdata. Começa com a tabela oficial da linha Inner; os códigos que
 * aparecerem nas passagens sem descrição ficam em destaque para nomear.
 */
export function CatracasEventos({ onFeedback }: CatracasEventosProps) {
  const [mapa, setMapa] = useState<MapaEventos | null>(null);
  const [form, setForm] = useState<FormEvento | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<EventoCatraca | null>(null);

  const carregar = useCallback(async () => {
    const resposta = await listarEventosCatracasAdmin();
    setMapa(resposta.ok && resposta.data ? resposta.data : { eventos: [], semDescricao: [] });
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function abrirNovo(codigo?: number) {
    setErroForm(null);
    setForm({
      codigoFixo: null,
      codigo: codigo === undefined ? "" : String(codigo),
      descricao: "",
      categoria: "outro",
    });
  }

  function abrirEdicao(evento: EventoCatraca) {
    setErroForm(null);
    setForm({
      codigoFixo: evento.codigo,
      codigo: String(evento.codigo),
      descricao: evento.descricao,
      categoria: evento.categoria,
    });
  }

  async function salvar() {
    if (!form) return;
    const codigo = Number(form.codigo);
    if (form.codigoFixo === null && mapa?.eventos.some((evento) => evento.codigo === codigo)) {
      setErroForm(`O código ${formatarCodigo(codigo)} já tem descrição; edite-o na lista.`);
      return;
    }

    setSalvando(true);
    setErroForm(null);
    try {
      const resposta = await salvarEventoCatracaAdmin(codigo, {
        descricao: form.descricao,
        categoria: form.categoria,
      });
      if (resposta.ok) {
        setForm(null);
        await carregar();
        onFeedback("success", "Evento salvo", `Código ${formatarCodigo(codigo)}: ${form.descricao}.`);
      } else {
        setErroForm(resposta.message ?? "Não foi possível salvar.");
      }
    } finally {
      setSalvando(false);
    }
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    const resposta = await excluirEventoCatracaAdmin(excluindo.codigo);
    if (resposta.ok) {
      await carregar();
      onFeedback("success", "Descrição removida", `Código ${formatarCodigo(excluindo.codigo)} ficou sem descrição.`);
    } else {
      onFeedback("danger", "Não foi possível remover", resposta.message ?? "Tente novamente.");
    }
    setExcluindo(null);
  }

  const codigoValido = form !== null && /^\d{1,3}$/.test(form.codigo) && Number(form.codigo) <= 255;

  return (
    <Stack gap={20}>
      {mapa && mapa.semDescricao.length > 0 && (
        <Card
          title="Códigos sem descrição"
          description="Já apareceram nas passagens e ainda não têm significado cadastrado."
        >
          <Table minWidth={560}>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Código</TableHeaderCell>
                <TableHeaderCell align="center">Passagens</TableHeaderCell>
                <TableHeaderCell>Última vez</TableHeaderCell>
                <TableHeaderCell align="center"> </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {mapa.semDescricao.map((codigo) => (
                <TableRow key={codigo.codigo}>
                  <TableCell>
                    <Badge variant="warning">{formatarCodigo(codigo.codigo)}</Badge>
                  </TableCell>
                  <TableCell align="center">{codigo.totalPassagens}</TableCell>
                  <TableCell>{formatarDataHora(codigo.ultimaEm)}</TableCell>
                  <TableCell align="center">
                    <Button variant="secondary" onClick={() => abrirNovo(codigo.codigo)}>
                      Descrever
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Card
        title="Eventos"
        description="Significado do código de cada passagem, para todas as catracas Topdata. Começa com a tabela oficial da linha Inner (0xx = com crachá, 1xx = sem crachá); confirme com testes no seu modelo e ajuste aqui."
        actions={
          <Button onClick={() => abrirNovo()}>
            <Plus size={16} />
            Adicionar código
          </Button>
        }
      >
        <Stack gap={16}>
          {mapa === null ? (
            <Loader label="Carregando eventos..." />
          ) : mapa.eventos.length === 0 ? (
            <EmptyState icon={<ListChecks size={28} />} title="Nenhum evento cadastrado" />
          ) : (
            <Table minWidth={760}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Código</TableHeaderCell>
                  <TableHeaderCell>Descrição</TableHeaderCell>
                  <TableHeaderCell>Categoria</TableHeaderCell>
                  <TableHeaderCell align="center">Passagens</TableHeaderCell>
                  <TableHeaderCell>Alterado por</TableHeaderCell>
                  <TableHeaderCell align="center"> </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {mapa.eventos.map((evento) => {
                  const categoria = categoriaEvento(evento.categoria);
                  return (
                    <TableRow key={evento.codigo}>
                      <TableCell>{formatarCodigo(evento.codigo)}</TableCell>
                      <TableCell>{evento.descricao}</TableCell>
                      <TableCell>
                        <Badge variant={categoria?.variant ?? "neutral"}>{categoria?.label ?? evento.categoria}</Badge>
                      </TableCell>
                      <TableCell align="center">{evento.totalPassagens}</TableCell>
                      <TableCell>
                        {evento.atualizadoPor ?? "—"}
                        <div className={styles.textoSecundario}>
                          {new Date(evento.atualizadoEm).toLocaleString("pt-BR")}
                        </div>
                      </TableCell>
                      <TableCell align="center">
                        <Stack direction="row" gap={6} justify="center">
                          <IconButton
                            size="small"
                            variant="neutral"
                            icon={<Pencil size={13} />}
                            label="Editar evento"
                            onClick={() => abrirEdicao(evento)}
                          />
                          <IconButton
                            size="small"
                            variant="danger"
                            icon={<Trash2 size={13} />}
                            label="Remover descrição"
                            onClick={() => setExcluindo(evento)}
                          />
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Stack>
      </Card>

      <Modal
        open={form !== null}
        title={form?.codigoFixo !== null && form ? `Editar código ${formatarCodigo(form.codigoFixo)}` : "Descrever código"}
        onClose={() => setForm(null)}
        footer={
          <Stack direction="row" justify="end" gap={10}>
            <Button variant="secondary" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button
              onClick={salvar}
              loading={salvando}
              disabled={!form || !codigoValido || !form.descricao.trim()}
            >
              Salvar
            </Button>
          </Stack>
        }
      >
        {form && (
          <Stack gap={16}>
            <FormGrid columns={2}>
              <Field label="Código" hint="de 0 a 255, como vem da catraca">
                <NumberInput
                  value={form.codigo}
                  disabled={form.codigoFixo !== null}
                  onChange={(event) => setForm({ ...form, codigo: event.target.value })}
                />
              </Field>
              <Field label="Categoria" hint="usada no filtro e na cor das passagens">
                <Dropdown
                  value={form.categoria}
                  options={CATEGORIAS_EVENTO.map((categoria) => ({ value: categoria.valor, label: categoria.label }))}
                  onValueChange={(valor) => setForm({ ...form, categoria: valor as CategoriaEvento })}
                />
              </Field>
            </FormGrid>
            <Field label="Descrição">
              <Input
                value={form.descricao}
                maxLength={100}
                onChange={(event) => setForm({ ...form, descricao: event.target.value })}
                placeholder="Ex.: Entrada com digital"
              />
            </Field>
            {erroForm && <Alert variant="danger">{erroForm}</Alert>}
          </Stack>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(excluindo)}
        title="Remover descrição?"
        variant="danger"
        message={
          excluindo
            ? `O código ${formatarCodigo(excluindo.codigo)} ("${excluindo.descricao}") fica sem descrição. As passagens com esse código continuam e ele volta a aparecer em "Códigos sem descrição".`
            : ""
        }
        confirmLabel="Remover"
        onConfirm={confirmarExclusao}
        onClose={() => setExcluindo(null)}
      />
    </Stack>
  );
}
