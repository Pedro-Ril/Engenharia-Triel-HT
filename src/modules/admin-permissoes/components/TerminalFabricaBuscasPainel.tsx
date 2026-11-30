"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FilterX,
  Search,
  SearchX,
  XCircle,
} from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateInput } from "@/components/ui/DateInput";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Field } from "@/components/ui/Field";
import { FormGrid } from "@/components/ui/FormGrid";
import { Loader } from "@/components/ui/Loader";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/MultiSelect";
import { Pagination } from "@/components/ui/Pagination";
import { Stack } from "@/components/ui/Stack";
import { StatCard } from "@/components/ui/StatCard";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

import {
  buscarBuscasTerminalFabrica,
  buscarOpcoesFiltroBuscasTerminal,
  buscarRelatorioBuscasTerminal,
} from "../services/adminPermissoes.service";
import type { BuscasTerminalFabricaData } from "../services/adminPermissoes.service";
import {
  ORIGEM_SEM_IP,
  USUARIO_ANONIMO,
  type FiltrosBuscasTerminalFabrica,
  type OpcoesFiltroBuscas,
} from "../types/adminPermissoes.types";
import type { FeedbackHandler } from "../types/toast.types";
import {
  exportarBuscasExcel,
  exportarBuscasPdf,
  rotuloOrigem,
  type FiltroAplicado,
} from "../utils/exportarBuscasTerminal";
import adminStyles from "./AdminPermissoes.module.css";

function formatarData(valorIso: string): string {
  return new Date(valorIso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function formatarDia(valor: string): string {
  return valor.split("-").reverse().join("/");
}

const POR_PAGINA_BUSCAS = 25;

interface TerminalFabricaBuscasPainelProps {
  onFeedback: FeedbackHandler;
}

export function TerminalFabricaBuscasPainel({ onFeedback }: TerminalFabricaBuscasPainelProps) {
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  /* Múltipla escolha; vazio = todas as origens / todos os usuários. */
  const [origens, setOrigens] = useState<string[]>([]);
  const [usuarios, setUsuarios] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<BuscasTerminalFabricaData | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [opcoes, setOpcoes] = useState<OpcoesFiltroBuscas | null>(null);
  const [exportando, setExportando] = useState(false);

  const filtros: FiltrosBuscasTerminalFabrica = {
    de: de || null,
    ate: ate || null,
    origens,
    usuarios,
  };
  const temFiltro = Boolean(de || ate || origens.length > 0 || usuarios.length > 0);

  /* Origens e usuários que já buscaram algo (com a contagem), para os dropdowns. */
  useEffect(() => {
    let cancelado = false;
    buscarOpcoesFiltroBuscasTerminal().then((resposta) => {
      if (!cancelado && resposta.ok && resposta.data) setOpcoes(resposta.data);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    let cancelado = false;

    buscarBuscasTerminalFabrica({
      pagina,
      porPagina: POR_PAGINA_BUSCAS,
      filtros: { de: de || null, ate: ate || null, origens, usuarios },
    }).then((resposta) => {
      if (cancelado) return;
      if (resposta.ok && resposta.data) {
        setDados(resposta.data);
        setErro(null);
      } else {
        setErro(resposta.message ?? "Não foi possível listar as buscas.");
      }
      setCarregando(false);
    });

    return () => {
      cancelado = true;
    };
  }, [pagina, de, ate, origens, usuarios]);

  /* Trocar qualquer filtro volta para a página 1. */
  function mudar<T>(setter: (valor: T) => void) {
    return (valor: T) => {
      setter(valor);
      setPagina(1);
      setCarregando(true);
    };
  }

  function limparFiltros() {
    setDe("");
    setAte("");
    setOrigens([]);
    setUsuarios([]);
    setPagina(1);
    setCarregando(true);
  }

  function handleMudarPagina(novaPagina: number) {
    setCarregando(true);
    setPagina(novaPagina);
  }

  const opcoesOrigem: MultiSelectOption[] = (opcoes?.origens ?? []).map((o) => ({
    value: o.ip ?? ORIGEM_SEM_IP,
    label: rotuloOrigem(o.ip, o.terminalNome),
    detalhe: o.buscas,
  }));

  const opcoesUsuario: MultiSelectOption[] = (opcoes?.usuarios ?? []).map((u) => ({
    value: u.usuarioId ?? USUARIO_ANONIMO,
    label: u.nome ?? "Anônimo (sem login)",
    detalhe: u.buscas,
  }));

  /* Rótulos das opções marcadas, na ordem da lista, para o relatório. */
  function rotulosMarcados(lista: MultiSelectOption[], marcados: string[]): string {
    return lista
      .filter((opcao) => marcados.includes(opcao.value))
      .map((opcao) => String(opcao.label))
      .join(", ");
  }

  /* Filtros aplicados, em texto, para o relatório dizer o que foi exportado. */
  function filtrosAplicados(): FiltroAplicado[] {
    const lista: FiltroAplicado[] = [];
    if (de || ate) {
      lista.push([
        "Período",
        de && ate ? `${formatarDia(de)} a ${formatarDia(ate)}` : de ? `a partir de ${formatarDia(de)}` : `até ${formatarDia(ate)}`,
      ]);
    }
    if (origens.length > 0) {
      lista.push([origens.length === 1 ? "Origem" : "Origens", rotulosMarcados(opcoesOrigem, origens)]);
    }
    if (usuarios.length > 0) {
      lista.push([usuarios.length === 1 ? "Usuário" : "Usuários", rotulosMarcados(opcoesUsuario, usuarios)]);
    }
    return lista;
  }

  async function exportar(formato: "pdf" | "excel") {
    setExportando(true);
    try {
      const resposta = await buscarRelatorioBuscasTerminal(filtros);
      if (!resposta.ok || !resposta.data) {
        throw new Error(resposta.message ?? "Não foi possível gerar o relatório.");
      }
      if (formato === "pdf") exportarBuscasPdf(resposta.data, filtrosAplicados());
      else exportarBuscasExcel(resposta.data, filtrosAplicados());
    } catch (error) {
      onFeedback(
        "danger",
        "Não foi possível exportar",
        error instanceof Error ? error.message : "Tente novamente."
      );
    } finally {
      setExportando(false);
    }
  }

  const buscas = dados?.buscas ?? [];
  const total = dados?.total ?? 0;
  const resumo = dados?.resumo ?? { totalBuscas: 0, buscasHoje: 0, naoEncontrados: 0 };
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA_BUSCAS));

  return (
    <Card
      title="Buscas no terminal"
      description='Buscas feitas na Consulta 2D / 3D (tela pública, sem login — ver "/terminal-fabrica"). Fica nomeada quando quem buscou já estava logado no navegador do terminal.'
      actions={
        /* Relatório gerencial com os filtros abaixo: agrupado por origem, usuário e código (o Excel traz também o detalhe). */
        <DropdownMenu
          label="Exportar relatório gerencial com os filtros aplicados"
          triggerText={exportando ? "Exportando..." : "Exportar"}
          triggerIcon={<Download size={15} />}
          disabled={exportando || !dados || total === 0}
          items={[
            {
              value: "pdf",
              label: "Relatório em PDF",
              icon: <FileText size={15} />,
              onSelect: () => void exportar("pdf"),
            },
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
      <Stack gap={20}>
        <div className={adminStyles.filtrosBuscas}>
          <div className={adminStyles.filtroBuscasData}>
            <Field label="De">
              <DateInput value={de} max={ate || undefined} onValueChange={mudar(setDe)} placeholder="Início" />
            </Field>
          </div>
          <div className={adminStyles.filtroBuscasData}>
            <Field label="Até">
              <DateInput value={ate} min={de || undefined} onValueChange={mudar(setAte)} placeholder="Fim" />
            </Field>
          </div>
          <div className={adminStyles.filtroBuscasCampo}>
            <Field label="Origem">
              <MultiSelect
                aria-label="Origem"
                value={origens}
                options={opcoesOrigem}
                onValueChange={mudar(setOrigens)}
                placeholder="Todas as origens"
                resumoMultiplos={(n) => `${n} origens`}
              />
            </Field>
          </div>
          <div className={adminStyles.filtroBuscasCampo}>
            <Field label="Usuário">
              <MultiSelect
                aria-label="Usuário"
                value={usuarios}
                options={opcoesUsuario}
                onValueChange={mudar(setUsuarios)}
                placeholder="Todos os usuários"
                resumoMultiplos={(n) => `${n} usuários`}
              />
            </Field>
          </div>
          {temFiltro && (
            <div className={adminStyles.filtroBuscasLimpar}>
              <Button variant="secondary" onClick={limparFiltros}>
                <FilterX size={15} />
                Limpar
              </Button>
            </div>
          )}
        </div>

        <FormGrid columns={3}>
          <StatCard
            label={temFiltro ? "Buscas no filtro" : "Total de buscas"}
            value={resumo.totalBuscas}
            icon={<Search />}
          />

          <StatCard
            label="Buscas hoje"
            value={resumo.buscasHoje}
            icon={<CheckCircle2 />}
            variant="info"
          />

          <StatCard
            label="Códigos não encontrados"
            value={resumo.naoEncontrados}
            icon={<SearchX />}
            variant={resumo.naoEncontrados > 0 ? "warning" : "neutral"}
          />
        </FormGrid>

        {erro ? (
          <Alert variant="danger" title="Não foi possível carregar as buscas">
            {erro}
          </Alert>
        ) : carregando || !dados ? (
          <Loader label="Carregando buscas do terminal..." />
        ) : buscas.length === 0 ? (
          <p>{temFiltro ? "Nenhuma busca com estes filtros." : "Nenhuma busca registrada no terminal ainda."}</p>
        ) : (
          <Stack gap={16}>
            <Table minWidth={740}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell align="center">Status</TableHeaderCell>
                  <TableHeaderCell>Código buscado</TableHeaderCell>
                  <TableHeaderCell>Usuário</TableHeaderCell>
                  <TableHeaderCell>Origem</TableHeaderCell>
                  <TableHeaderCell>Data</TableHeaderCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {buscas.map((busca) => (
                  <TableRow key={busca.id}>
                    <TableCell align="center">
                      <div className={adminStyles.checkboxCentro}>
                        {busca.encontrado ? (
                          <CheckCircle2
                            size={18}
                            color="var(--success-text)"
                            aria-label="Item encontrado"
                          />
                        ) : (
                          <XCircle
                            size={18}
                            color="var(--danger-text)"
                            aria-label="Item não encontrado"
                          />
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <strong>{busca.codigoBuscado}</strong>
                    </TableCell>

                    <TableCell>
                      {busca.usuarioNome ? (
                        busca.usuarioNome
                      ) : (
                        <Badge variant="neutral">Anônimo</Badge>
                      )}
                    </TableCell>

                    <TableCell>
                      {busca.ipOrigem ? (
                        busca.terminalNome ? (
                          <span className={adminStyles.origemBusca}>
                            {busca.terminalNome}
                            <small>{busca.ipOrigem}</small>
                          </span>
                        ) : (
                          busca.ipOrigem
                        )
                      ) : (
                        "—"
                      )}
                    </TableCell>

                    <TableCell>{formatarData(busca.buscadoEm)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <Pagination page={pagina} totalPages={totalPaginas} onPageChange={handleMudarPagina} />
          </Stack>
        )}
      </Stack>
    </Card>
  );
}
