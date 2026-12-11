"use client";

import { useEffect, useState } from "react";
import { DoorOpen, Download, FileSpreadsheet, FileText } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { DateInput } from "@/components/ui/DateInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Pagination } from "@/components/ui/Pagination";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import {
  listarCatracasAdmin,
  listarPassagensAdmin,
  listarPassagensExportacaoAdmin,
} from "../services/catracas-admin.service";
import type { Catraca, CategoriaEvento, PassagensPaginadas } from "../types/catracas.types";
import { exportarPassagensExcel, exportarPassagensPdf, type FiltroAplicado } from "../utils/exportarCatracas";
import { CATEGORIAS_EVENTO, categoriaEvento } from "./categorias-evento";
import styles from "./Catracas.module.css";

function formatarDataHora(valor: string): string {
  const [data, hora] = valor.split("T");
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano} ${hora.slice(0, 5)}`;
}

interface CatracasPassagensProps {
  onFeedback: FeedbackHandler;
}

function formatarDia(valor: string): string {
  return valor.split("-").reverse().join("/");
}

export function CatracasPassagens({ onFeedback }: CatracasPassagensProps) {
  const [catracas, setCatracas] = useState<Catraca[]>([]);
  const [catracaId, setCatracaId] = useState("");
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [evento, setEvento] = useState<CategoriaEvento | "sem_descricao" | "">("");
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState<PassagensPaginadas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    listarCatracasAdmin().then((resposta) => setCatracas(resposta.data ?? []));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusca(buscaDigitada.trim());
      setPagina(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  useEffect(() => {
    let cancelado = false;
    setCarregando(true);
    listarPassagensAdmin({
      catracaId: catracaId || undefined,
      busca: busca || undefined,
      de: de || undefined,
      ate: ate || undefined,
      evento: evento || undefined,
      pagina,
    }).then((resposta) => {
      if (cancelado) return;
      setResultado(resposta.ok && resposta.data ? resposta.data : null);
      setCarregando(false);
    });
    return () => {
      cancelado = true;
    };
  }, [catracaId, busca, de, ate, evento, pagina]);

  function filtrosAplicados(): FiltroAplicado[] {
    const lista: FiltroAplicado[] = [];
    if (busca) lista.push(["Busca", busca]);
    if (catracaId) lista.push(["Catraca", catracas.find((catraca) => catraca.id === catracaId)?.nome ?? "—"]);
    if (evento) {
      lista.push([
        "Evento",
        evento === "sem_descricao"
          ? "Sem descrição"
          : CATEGORIAS_EVENTO.find((categoria) => categoria.valor === evento)?.label ?? evento,
      ]);
    }
    if (de) lista.push(["De", formatarDia(de)]);
    if (ate) lista.push(["Até", formatarDia(ate)]);
    return lista;
  }

  async function exportar(formato: "pdf" | "excel") {
    setExportando(true);
    try {
      const resposta = await listarPassagensExportacaoAdmin({
        catracaId: catracaId || undefined,
        busca: busca || undefined,
        de: de || undefined,
        ate: ate || undefined,
        evento: evento || undefined,
      });
      if (!resposta.ok || !resposta.data) throw new Error(resposta.message ?? "Não foi possível gerar o relatório.");

      const { itens, total, truncado } = resposta.data;
      if (formato === "pdf") exportarPassagensPdf(itens, filtrosAplicados(), total, truncado);
      else exportarPassagensExcel(itens, filtrosAplicados(), total, truncado);
      if (truncado) {
        onFeedback("danger", "Relatório parcial", `Havia ${total} passagens; o arquivo traz as ${itens.length} mais recentes. Filtre por período para ter tudo.`);
      }
    } catch (error) {
      onFeedback("danger", "Não foi possível exportar", error instanceof Error ? error.message : "Tente novamente.");
    } finally {
      setExportando(false);
    }
  }

  return (
    <Card
      title="Passagens"
      description="Registros coletados das catracas a cada sincronização. Nome e empresa são os da pessoa que a integração tinha enviado com aquele cartão."
      actions={
        <DropdownMenu
          label="Exportar passagens com os filtros aplicados"
          triggerText={exportando ? "Exportando..." : "Exportar"}
          triggerIcon={<Download size={15} />}
          align="end"
          disabled={exportando || !resultado || resultado.totalRegistros === 0}
          items={[
            { value: "pdf", label: "Relatório em PDF", icon: <FileText size={15} />, onSelect: () => void exportar("pdf") },
            {
              value: "excel",
              label: "Relatório em Excel",
              icon: <FileSpreadsheet size={15} />,
              onSelect: () => void exportar("excel"),
            },
          ]}
        />
      }
    >
      <Stack gap={16}>
        <div className={styles.filtros}>
          <Field label="Buscar">
            <Input
              value={buscaDigitada}
              onChange={(event) => setBuscaDigitada(event.target.value)}
              placeholder="Nome ou cartão"
            />
          </Field>
          <Field label="Catraca">
            <Dropdown
              value={catracaId}
              options={[
                { value: "", label: "Todas" },
                ...catracas.map((catraca) => ({ value: catraca.id, label: catraca.nome })),
              ]}
              onValueChange={(valor) => {
                setCatracaId(valor);
                setPagina(1);
              }}
            />
          </Field>
          <Field label="Evento">
            <Dropdown
              value={evento}
              options={[
                { value: "", label: "Todos" },
                ...CATEGORIAS_EVENTO.map((categoria) => ({ value: categoria.valor, label: categoria.label })),
                { value: "sem_descricao", label: "Sem descrição" },
              ]}
              onValueChange={(valor) => {
                setEvento(valor as CategoriaEvento | "sem_descricao" | "");
                setPagina(1);
              }}
            />
          </Field>
          <Field label="De">
            <DateInput
              value={de}
              onValueChange={(valor) => {
                setDe(valor);
                setPagina(1);
              }}
            />
          </Field>
          <Field label="Até">
            <DateInput
              value={ate}
              onValueChange={(valor) => {
                setAte(valor);
                setPagina(1);
              }}
            />
          </Field>
        </div>

        {carregando && !resultado ? (
          <Loader label="Carregando passagens..." />
        ) : !resultado || resultado.itens.length === 0 ? (
          <EmptyState icon={<DoorOpen size={28} />} title="Nenhuma passagem encontrada" />
        ) : (
          <>
            <Table minWidth={760}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Data e hora</TableHeaderCell>
                  <TableHeaderCell>Nome</TableHeaderCell>
                  <TableHeaderCell>Empresa / código</TableHeaderCell>
                  <TableHeaderCell>Cartão</TableHeaderCell>
                  <TableHeaderCell>Catraca</TableHeaderCell>
                  <TableHeaderCell>Evento</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {resultado.itens.map((passagem) => (
                  <TableRow key={passagem.id}>
                    <TableCell>{formatarDataHora(passagem.dataHora)}</TableCell>
                    <TableCell>{passagem.nome ?? <span className={styles.textoSecundario}>Não enviado pelo portal</span>}</TableCell>
                    <TableCell>
                      {passagem.codEmpresa ? `${passagem.codEmpresa} / ${passagem.codFuncionario}` : "—"}
                    </TableCell>
                    <TableCell>{passagem.cartao}</TableCell>
                    <TableCell>{passagem.catracaNome}</TableCell>
                    <TableCell>
                      {passagem.eventoDescricao ? (
                        <Badge variant={categoriaEvento(passagem.eventoCategoria)?.variant ?? "neutral"}>
                          {passagem.eventoDescricao}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Sem descrição</Badge>
                      )}
                      <div className={styles.textoSecundario}>código {String(passagem.tipo).padStart(3, "0")}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Stack direction="row" justify="between" align="center">
              <span className={styles.resumoRodape}>{resultado.totalRegistros} passagem(ns)</span>
              <Pagination page={resultado.pagina} totalPages={resultado.totalPaginas} onPageChange={setPagina} />
            </Stack>
          </>
        )}
      </Stack>
    </Card>
  );
}
