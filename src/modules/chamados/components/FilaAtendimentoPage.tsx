"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  BarChart3,
  Headset,
  Home,
  LayoutGrid,
  List,
  PieChart as PieChartIcon,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Siren,
  UserCheck,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { TOOLTIP_GRAFICO_TEMA } from "@/lib/tema/tooltip-grafico";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dropdown } from "@/components/ui/Dropdown";
import { DropdownMenu, type DropdownMenuItem } from "@/components/ui/DropdownMenu";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Stack } from "@/components/ui/Stack";
import { Tooltip as TooltipUi } from "@/components/ui/Tooltip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

import { listarFilaAtendimento } from "../services/chamados.service";
import type {
  CategoriaChamado,
  ChamadoResumoFila,
  OpcaoEmpresaFiltro,
  OpcaoAtendenteFiltro,
  OpcaoUnidadeFiltro,
  PrioridadeChamado,
  SetorChamado,
  StatusChamado,
} from "../types/chamados.types";
import { CORES_PRIORIDADE, CORES_STATUS, COR_TEXTO_GRAFICO } from "../utils/coresGraficos";
import { formatarDataSimples } from "../utils/exportarChamado";
import { PrioridadeBadge, PRIORIDADE_LABELS, StatusBadge, STATUS_LABELS } from "./ChamadoBadges";
import styles from "./Chamados.module.css";
import { ChamadoCartoes } from "./ChamadoCartoes";
import { ExportarChamadoAcoes } from "./ExportarChamadoAcoes";

interface FilaAtendimentoPageProps {
  setores: SetorChamado[];
  categorias: CategoriaChamado[];
  empresas: OpcaoEmpresaFiltro[];
  unidades: OpcaoUnidadeFiltro[];
  departamentos: string[];
  atendentes: OpcaoAtendenteFiltro[];
  usuarioAtualId: string;
}

const ITENS_POR_PAGINA_LISTA = 25;
const LIMITE_BUSCA = 500;


function formatarData(valorIso: string): string {
  return new Date(valorIso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

/* "Responsável +N": parando o mouse (ou com foco) no +N, o tooltip lista os atendentes adicionais. */
function AtendentesCelula({ chamado }: { chamado: ChamadoResumoFila }) {
  const adicionais = chamado.atendentesAdicionaisNomes;
  if (adicionais.length === 0) return <>{chamado.atendenteNome ?? "—"}</>;

  return (
    <span className={styles.atendentesCelula}>
      {chamado.atendenteNome ?? "Sem responsável"}
      <TooltipUi
        content={
          <span className={styles.atendentesTooltip}>
            <strong>Também atendem:</strong>
            {adicionais.map((nome) => (
              <span key={nome}>{nome}</span>
            ))}
          </span>
        }
      >
        <span
          className={styles.atendentesMais}
          tabIndex={0}
          aria-label={`Também atendem: ${adicionais.join(", ")}`}
        >
          +{adicionais.length}
        </span>
      </TooltipUi>
    </span>
  );
}

const OPCOES_STATUS = [
  { value: "", label: "Todos" },
  ...(Object.keys(STATUS_LABELS) as StatusChamado[]).map((status) => ({
    value: status,
    label: STATUS_LABELS[status].label,
  })),
];

/* Situações em que a bola não está mais com o atendente -- ocultadas por padrão (toggle "Ocultar chamados resolvidos/fechados"). */
const STATUS_OCULTAVEIS = new Set<StatusChamado>(["resolvido", "aguardando_confirmacao", "fechado"]);

const OPCOES_PRIORIDADE = [
  { value: "", label: "Todas" },
  ...(Object.keys(PRIORIDADE_LABELS) as PrioridadeChamado[]).map((prioridade) => ({
    value: prioridade,
    label: PRIORIDADE_LABELS[prioridade].label,
  })),
];

/*
 * Colunas da lista que o atendente escolhe mostrar (Nº, Título e Ações são
 * fixas). A escolha fica no navegador (localStorage); as marcadas como
 * `padrao` são as que já apareciam antes de a tabela ser configurável.
 */
interface ColunaFila {
  chave: string;
  rotulo: string;
  padrao: boolean;
  valor: (chamado: ChamadoResumoFila, nomeEmpresaPorCodigo: Map<string, string>) => ReactNode;
}

const COLUNAS_FILA: ColunaFila[] = [
  { chave: "setor", rotulo: "Setor", padrao: true, valor: (c) => c.setorNome },
  { chave: "categoria", rotulo: "Categoria", padrao: true, valor: (c) => c.categoriaNome ?? "—" },
  {
    chave: "patrimonio",
    rotulo: "Patrimônio",
    padrao: false,
    /* Etiqueta com a descrição do ERP no tooltip nativo (a coluna é estreita). */
    valor: (c) =>
      c.patrimonio ? <span title={c.patrimonioDescricao ?? undefined}>{c.patrimonio}</span> : "—",
  },
  {
    chave: "patrimonioDescricao",
    rotulo: "Descrição do patrimônio",
    padrao: false,
    /* Descrição do bem no ERP gravada no chamado (texto cortado com "…", completo no tooltip). */
    valor: (c) => c.patrimonioDescricao ?? "—",
  },
  {
    chave: "empresa",
    rotulo: "Empresa",
    padrao: true,
    /* O chamado guarda o código; a coluna mostra o nome cadastrado (sem cadastro, o código). */
    valor: (c, nomes) => (c.empresa ? (nomes.get(c.empresa) ?? c.empresa) : "—"),
  },
  { chave: "unidade", rotulo: "Unidade", padrao: true, valor: (c) => c.unidade ?? "—" },
  { chave: "solicitante", rotulo: "Solicitante", padrao: true, valor: (c) => c.solicitanteNome },
  { chave: "contato", rotulo: "Contato", padrao: false, valor: (c) => c.solicitanteContato ?? "—" },
  { chave: "departamento", rotulo: "Departamento", padrao: true, valor: (c) => c.solicitanteDepartamento ?? "—" },
  { chave: "atendente", rotulo: "Atendente", padrao: true, valor: (c) => <AtendentesCelula chamado={c} /> },
  { chave: "status", rotulo: "Status", padrao: true, valor: (c) => <StatusBadge status={c.status} motivoPausa={c.motivoPausa} pausa={c.pausaAtual} /> },
  {
    chave: "prioridade",
    rotulo: "Prioridade",
    padrao: true,
    valor: (c) => <PrioridadeBadge prioridade={c.prioridade} />,
  },
  { chave: "abertoEm", rotulo: "Aberto em", padrao: false, valor: (c) => formatarData(c.criadoEm) },
  {
    chave: "previsao",
    rotulo: "Previsão de conclusão",
    padrao: false,
    valor: (c) => (c.dataPrevistaConclusao ? formatarDataSimples(c.dataPrevistaConclusao) : "—"),
  },
  { chave: "atualizadoEm", rotulo: "Atualizado em", padrao: true, valor: (c) => formatarData(c.atualizadoEm) },
];

/*
 * Texto de célula numa linha só, cortado com "…" quando passa da largura;
 * o texto completo aparece ao parar o mouse em cima (title).
 */
function TextoCelula({ texto, largo = false }: { texto: string; largo?: boolean }) {
  return (
    <span
      className={`${styles.celulaTruncada} ${largo ? styles.celulaTruncadaLarga : ""}`}
      title={texto}
    >
      {texto}
    </span>
  );
}

const CHAVE_COLUNAS_FILA = "chamados-fila-colunas";
const COLUNAS_PADRAO = COLUNAS_FILA.filter((coluna) => coluna.padrao).map((coluna) => coluna.chave);

function lerColunasSalvas(): string[] {
  if (typeof window === "undefined") return COLUNAS_PADRAO;
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_COLUNAS_FILA) ?? "null") as unknown;
    if (Array.isArray(salvo)) {
      const validas = salvo.filter(
        (chave): chave is string => typeof chave === "string" && COLUNAS_FILA.some((coluna) => coluna.chave === chave)
      );
      return validas;
    }
  } catch {
    /* localStorage indisponível ou valor estragado: volta ao padrão. */
  }
  return COLUNAS_PADRAO;
}

const MODOS_VISUALIZACAO = [
  { value: "lista", label: "Lista", icon: List },
  { value: "grafico", label: "Gráfico", icon: PieChartIcon },
  { value: "kanban", label: "Kanban", icon: LayoutGrid },
] as const;

type ModoVisualizacao = (typeof MODOS_VISUALIZACAO)[number]["value"];

/* Atalhos de um toque -- só ligam/desligam os filtros de atendente e prioridade abaixo. */
const ATALHOS_FILA = [
  { chave: "meus", rotulo: "Meus chamados", icone: UserCheck },
  { chave: "sem", rotulo: "Sem atendente", icone: UserX },
  { chave: "urgentes", rotulo: "Urgentes", icone: Siren },
] as const;

type AtalhoFila = (typeof ATALHOS_FILA)[number]["chave"];

export function FilaAtendimentoPage({
  setores,
  categorias,
  empresas,
  unidades,
  departamentos,
  atendentes,
  usuarioAtualId,
}: FilaAtendimentoPageProps) {
  const router = useRouter();

  const [modo, setModo] = useState<ModoVisualizacao>("lista");
  const [status, setStatus] = useState("");
  const [prioridade, setPrioridade] = useState("");
  const [setorId, setSetorId] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [unidadeId, setUnidadeId] = useState("");
  const [departamento, setDepartamento] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [atendente, setAtendente] = useState("");
  /* Celular: filtros (fora a busca) recolhidos até tocar em "Filtros". */
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [paginaLista, setPaginaLista] = useState(1);
  const [ocultarFechados, setOcultarFechados] = useState(true);
  /* A lista só aparece depois do 1º carregamento (no navegador), então ler o localStorage aqui não diverge do HTML do servidor. */
  const [colunasVisiveis, setColunasVisiveis] = useState<string[]>(lerColunasSalvas);
  const colunasDaTabela = COLUNAS_FILA.filter((coluna) => colunasVisiveis.includes(coluna.chave));

  function alterarColunas(chaves: string[]) {
    setColunasVisiveis(chaves);
    try {
      localStorage.setItem(CHAVE_COLUNAS_FILA, JSON.stringify(chaves));
    } catch {
      /* Sem localStorage: só não lembra a escolha na próxima vez. */
    }
  }

  /* Menu da engrenagem no cabeçalho: marca/desmarca colunas (fica aberto) e volta ao padrão. */
  const colunasNoPadrao =
    colunasVisiveis.length === COLUNAS_PADRAO.length &&
    COLUNAS_PADRAO.every((chave) => colunasVisiveis.includes(chave));
  const itensMenuColunas: DropdownMenuItem[] = [
    ...COLUNAS_FILA.map((coluna) => {
      const visivel = colunasVisiveis.includes(coluna.chave);
      return {
        value: coluna.chave,
        label: coluna.rotulo,
        checked: visivel,
        onSelect: () =>
          alterarColunas(
            visivel
              ? colunasVisiveis.filter((chave) => chave !== coluna.chave)
              : [...colunasVisiveis, coluna.chave]
          ),
      };
    }),
    {
      value: "restaurar-padrao",
      label: "Restaurar colunas padrão",
      icon: <RotateCcw />,
      separatorBefore: true,
      disabled: colunasNoPadrao,
      onSelect: () => alterarColunas(COLUNAS_PADRAO),
    },
  ];

  const [itens, setItens] = useState<ChamadoResumoFila[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);

  /* Sem isso, cada tecla digitada na busca disparava uma requisição imediata. */
  useEffect(() => {
    const temporizador = setTimeout(() => {
      setBusca(buscaDigitada);
      setPaginaLista(1);
    }, 400);

    return () => clearTimeout(temporizador);
  }, [buscaDigitada]);

  useEffect(() => {
    let cancelado = false;

    listarFilaAtendimento({
      status: (status as StatusChamado) || undefined,
      prioridade: (prioridade as PrioridadeChamado) || undefined,
      setorId: setorId || undefined,
      empresa: empresa || undefined,
      unidadeId: unidadeId || undefined,
      departamento: departamento || undefined,
      categoriaId: categoriaId || undefined,
      atendente: atendente || undefined,
      busca: busca || undefined,
      pagina: 1,
      porPagina: LIMITE_BUSCA,
    }).then((resultado) => {
      if (cancelado) return;

      if (resultado.ok && resultado.data) {
        setItens(resultado.data.itens);
        setTotal(resultado.data.total);
      }

      setCarregando(false);
    });

    return () => {
      cancelado = true;
    };
  }, [status, prioridade, setorId, empresa, unidadeId, departamento, categoriaId, atendente, busca]);

  const itensVisiveis = useMemo(
    () => (ocultarFechados ? itens.filter((item) => !STATUS_OCULTAVEIS.has(item.status)) : itens),
    [itens, ocultarFechados]
  );

  const buscaTruncada = itens.length >= LIMITE_BUSCA && total > itens.length;

  const opcoesSetor = [
    { value: "", label: "Todos" },
    ...setores.map((setor) => ({ value: setor.id, label: setor.nome })),
  ];

  const opcoesEmpresa = [
    { value: "", label: "Todas" },
    ...empresas.map((opcao) => ({ value: opcao.codigo, label: opcao.nome })),
  ];

  /* O chamado guarda o código; a coluna mostra o nome cadastrado (sem cadastro, o código). */
  const nomeEmpresaPorCodigo = new Map(empresas.map((opcao) => [opcao.codigo, opcao.nome]));

  const opcoesUnidade = [
    { value: "", label: "Todas" },
    ...unidades.map((unidade) => ({ value: unidade.id, label: unidade.rotulo })),
  ];

  const opcoesDepartamento = [
    { value: "", label: "Todos" },
    ...departamentos.map((nome) => ({ value: nome, label: nome })),
  ];

  /* Com um setor escolhido, só as categorias dele (aí o nome do setor no rótulo é redundante). */
  const opcoesCategoria = [
    { value: "", label: "Todas" },
    ...categorias
      .filter((categoria) => !setorId || categoria.setorId === setorId)
      .map((categoria) => ({
        value: categoria.id,
        label: setorId ? categoria.nome : `${categoria.nome} (${categoria.setorNome})`,
      })),
  ];

  const quantidadeFiltrosAtivos = [setorId, empresa, unidadeId, departamento, status, prioridade, categoriaId, atendente]
    .filter(Boolean).length;

  function atalhoAtivo(chave: AtalhoFila): boolean {
    if (chave === "meus") return atendente === usuarioAtualId;
    if (chave === "sem") return atendente === "sem";
    return prioridade === "urgente";
  }

  function alternarAtalho(chave: AtalhoFila) {
    const ativo = atalhoAtivo(chave);
    if (chave === "urgentes") setPrioridade(ativo ? "" : "urgente");
    else setAtendente(ativo ? "" : chave === "meus" ? usuarioAtualId : "sem");
    setPaginaLista(1);
  }

  /* Responsável ou adicional. O próprio usuário vem logo depois de "Todos", mesmo sem chamado ainda. */
  const outrosAtendentes = atendentes.filter((opcao) => opcao.id.toLowerCase() !== usuarioAtualId.toLowerCase());
  const opcoesAtendente = [
    { value: "", label: "Todos" },
    { value: usuarioAtualId, label: "Meus chamados" },
    { value: "sem", label: "Sem atendente" },
    ...outrosAtendentes.map((opcao) => ({ value: opcao.id, label: opcao.nome })),
  ];

  const totalPaginasLista = Math.max(1, Math.ceil(itensVisiveis.length / ITENS_POR_PAGINA_LISTA));
  const itensPaginaLista = itensVisiveis.slice(
    (paginaLista - 1) * ITENS_POR_PAGINA_LISTA,
    paginaLista * ITENS_POR_PAGINA_LISTA
  );

  const colunasKanban = useMemo(() => {
    return (Object.keys(STATUS_LABELS) as StatusChamado[])
      .filter((statusColuna) => !ocultarFechados || !STATUS_OCULTAVEIS.has(statusColuna))
      .map((statusColuna) => ({
        status: statusColuna,
        label: STATUS_LABELS[statusColuna].label,
        itens: itensVisiveis.filter((item) => item.status === statusColuna),
      }));
  }, [itensVisiveis, ocultarFechados]);

  const dadosStatusGrafico = useMemo(() => {
    return (Object.keys(STATUS_LABELS) as StatusChamado[])
      .map((statusChave) => ({
        status: statusChave,
        label: STATUS_LABELS[statusChave].label,
        total: itensVisiveis.filter((item) => item.status === statusChave).length,
      }))
      .filter((item) => item.total > 0);
  }, [itensVisiveis]);

  const dadosPrioridadeGrafico = useMemo(() => {
    return (Object.keys(PRIORIDADE_LABELS) as PrioridadeChamado[]).map((prioridadeChave) => ({
      prioridade: prioridadeChave,
      label: PRIORIDADE_LABELS[prioridadeChave].label,
      total: itensVisiveis.filter((item) => item.prioridade === prioridadeChave).length,
    }));
  }, [itensVisiveis]);

  return (
    <PageContainer>
      <PageHeader
        title="Atender chamados"
        description="Fila de chamados dos setores que você atende."
        actions={
          <Link href="/chamados/dashboard">
            <Button variant="secondary">
              <BarChart3 size={16} />
              Dashboard
            </Button>
          </Link>
        }
      />

      <Breadcrumb
        items={[
          { label: "Início", href: "/", icon: <Home size={14} /> },
          { label: "Atender chamados", current: true, icon: <Headset size={14} /> },
        ]}
      />

      <Card>
        <Stack gap={16}>
          {/* Atalhos de um toque para os filtros mais usados. */}
          <div className={styles.filaAtalhos}>
            {ATALHOS_FILA.map((atalho) => {
              const ativo = atalhoAtivo(atalho.chave);
              return (
                <button
                  key={atalho.chave}
                  type="button"
                  aria-pressed={ativo}
                  className={`${styles.modoVisualizacaoBtn} ${ativo ? styles.modoVisualizacaoBtnAtivo : ""}`}
                  onClick={() => alternarAtalho(atalho.chave)}
                >
                  <atalho.icone size={15} />
                  {atalho.rotulo}
                </button>
              );
            })}
          </div>

          <div className={styles.filaFiltros}>
            <div className={`${styles.filaFiltroCampo} ${styles.filaFiltroBusca}`}>
              <Field label="Buscar">
                <Input
                  value={buscaDigitada}
                  placeholder="Título, solicitante, número ou patrimônio"
                  onChange={(event) => setBuscaDigitada(event.target.value)}
                />
              </Field>
            </div>

            {/* Celular: os demais filtros ficam recolhidos atrás deste botão. */}
            <button
              type="button"
              className={styles.filaBotaoFiltros}
              aria-expanded={filtrosAbertos}
              onClick={() => setFiltrosAbertos((atual) => !atual)}
            >
              <SlidersHorizontal size={16} />
              Filtros{quantidadeFiltrosAtivos > 0 ? ` (${quantidadeFiltrosAtivos})` : ""}
            </button>

            <div
              className={`${styles.filaFiltrosExtras} ${filtrosAbertos ? styles.filaFiltrosExtrasAbertos : ""}`}
            >
              <div className={styles.filaFiltroCampo}>
                <Field label="Setor">
                  <Dropdown
                    value={setorId}
                    options={opcoesSetor}
                    onValueChange={(valor) => {
                      setSetorId(valor);
                      /* Categoria de outro setor não combina com o novo filtro: volta para "Todas". */
                      const categoriaAtual = categorias.find((categoria) => categoria.id === categoriaId);
                      if (valor && categoriaAtual && categoriaAtual.setorId !== valor) {
                        setCategoriaId("");
                      }
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>

              <div className={styles.filaFiltroCampo}>
                <Field label="Empresa">
                  <Dropdown
                    value={empresa}
                    options={opcoesEmpresa}
                    onValueChange={(valor) => {
                      setEmpresa(valor);
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>

              {unidades.length > 0 && (
                <div className={styles.filaFiltroCampo}>
                  <Field label="Unidade">
                    <Dropdown
                      value={unidadeId}
                      options={opcoesUnidade}
                      onValueChange={(valor) => {
                        setUnidadeId(valor);
                        setPaginaLista(1);
                      }}
                    />
                  </Field>
                </div>
              )}

              <div className={styles.filaFiltroCampo}>
                <Field label="Departamento">
                  <Dropdown
                    value={departamento}
                    options={opcoesDepartamento}
                    onValueChange={(valor) => {
                      setDepartamento(valor);
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>

              <div className={styles.filaFiltroCampo}>
                <Field label="Status">
                  <Dropdown
                    value={status}
                    options={OPCOES_STATUS}
                    onValueChange={(valor) => {
                      setStatus(valor);
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>

              <div className={styles.filaFiltroCampo}>
                <Field label="Prioridade">
                  <Dropdown
                    value={prioridade}
                    options={OPCOES_PRIORIDADE}
                    onValueChange={(valor) => {
                      setPrioridade(valor);
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>

              <div className={styles.filaFiltroCampo}>
                <Field label="Categoria">
                  <Dropdown
                    value={categoriaId}
                    options={opcoesCategoria}
                    onValueChange={(valor) => {
                      setCategoriaId(valor);
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>

              <div className={styles.filaFiltroCampo}>
                <Field label="Atendente">
                  <Dropdown
                    value={atendente}
                    options={opcoesAtendente}
                    onValueChange={(valor) => {
                      setAtendente(valor);
                      setPaginaLista(1);
                    }}
                  />
                </Field>
              </div>
            </div>
          </div>

          <Checkbox
            label="Ocultar chamados resolvidos/fechados"
            checked={ocultarFechados}
            onChange={(event) => {
              setOcultarFechados(event.target.checked);
              setPaginaLista(1);
            }}
          />
        </Stack>
      </Card>

      {buscaTruncada && (
        <Alert variant="warning">
          Mostrando os {itens.length} chamados mais recentes de {total} encontrados. Refine
          os filtros para ver os demais.
        </Alert>
      )}

      <div className={styles.modoVisualizacao}>
        {MODOS_VISUALIZACAO.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.value}
              type="button"
              className={[
                styles.modoVisualizacaoBtn,
                modo === item.value ? styles.modoVisualizacaoBtnAtivo : "",
                /* Kanban de 5 colunas não cabe no celular: a opção some lá. */
                item.value === "kanban" ? styles.modoVisualizacaoBtnKanban : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => setModo(item.value)}
            >
              <Icon size={15} />
              {item.label}
            </button>
          );
        })}

        {!carregando && (
          <span className={styles.modoVisualizacaoTotal}>
            {itensVisiveis.length === total
              ? `${total} chamado(s)`
              : `${itensVisiveis.length} de ${total} chamado(s)`}
          </span>
        )}
      </div>

      {carregando ? (
        <Card>
          <Loader label="Carregando chamados..." />
        </Card>
      ) : itensVisiveis.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Headset size={28} />}
            title="Nenhum chamado encontrado"
            description="Ajuste os filtros ou aguarde novos chamados chegarem."
          />
        </Card>
      ) : modo === "lista" ? (
        <Card>
          <Stack gap={16}>
            {/* Celular: cartões (a tabela mostrava só nº e título, o resto ficava fora da tela). */}
            <div className={styles.somenteCelular}>
              <ChamadoCartoes
                chamados={itensPaginaLista}
                origem="atender"
                detalhe={(chamado) =>
                  [chamado.solicitanteNome, chamado.atendenteNome ?? "sem atendente"].filter(Boolean).join(" · ")
                }
              />
            </div>

            <div className={styles.somenteDesktop}>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Nº</TableHeaderCell>
                    <TableHeaderCell>Título</TableHeaderCell>
                    {colunasDaTabela.map((coluna) => (
                      <TableHeaderCell key={coluna.chave}>{coluna.rotulo}</TableHeaderCell>
                    ))}
                    <TableHeaderCell align="center" className={styles.colunaAcoesFixa}>
                      <DropdownMenu
                        label="Escolher colunas da tabela"
                        heading="Colunas da tabela"
                        triggerIcon={<Settings aria-hidden="true" />}
                        items={itensMenuColunas}
                      />
                    </TableHeaderCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {itensPaginaLista.map((chamado) => (
                    <TableRow
                      key={chamado.id}
                      style={{ cursor: "pointer" }}
                      onClick={() => router.push(`/chamados/${chamado.numero}?origem=atender`)}
                    >
                      <TableCell>
                        {chamado.temInteracaoNova ? (
                          <span
                            className={styles.numeroComInteracaoNova}
                            title="Tem interação nova que você ainda não viu"
                          >
                            <span className={styles.pontoInteracaoNova} aria-hidden="true" />#
                            {chamado.numero}
                          </span>
                        ) : (
                          `#${chamado.numero}`
                        )}
                      </TableCell>
                      <TableCell>
                        <TextoCelula texto={chamado.titulo} largo />
                      </TableCell>
                      {colunasDaTabela.map((coluna) => {
                        const valor = coluna.valor(chamado, nomeEmpresaPorCodigo);
                        return (
                          <TableCell key={coluna.chave}>
                            {typeof valor === "string" ? <TextoCelula texto={valor} /> : valor}
                          </TableCell>
                        );
                      })}
                      <TableCell align="center" className={styles.colunaAcoesFixa}>
                        <ExportarChamadoAcoes numero={chamado.numero} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Pagination
              page={paginaLista}
              totalPages={totalPaginasLista}
              onPageChange={setPaginaLista}
            />
          </Stack>
        </Card>
      ) : modo === "grafico" ? (
        <div className={styles.filaGraficoGrid}>
          <Card title="Chamados por status">
            <div className={styles.chartWrapper}>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={dadosStatusGrafico}
                    dataKey="total"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    stroke="var(--bg-surface)"
                    strokeWidth={2}
                    label={{ fill: COR_TEXTO_GRAFICO, fontSize: 13 }}
                  >
                    {dadosStatusGrafico.map((entry) => (
                      <Cell key={entry.status} fill={CORES_STATUS[entry.status]} />
                    ))}
                  </Pie>
                  <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
                  <Legend formatter={(valor) => <span style={{ color: COR_TEXTO_GRAFICO }}>{valor}</span>} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Chamados por prioridade">
            <div className={styles.chartWrapper}>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={dadosPrioridadeGrafico}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" />
                  <YAxis allowDecimals={false} />
                  <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
                  <Bar dataKey="total" name="Chamados" radius={[8, 8, 0, 0]}>
                    {dadosPrioridadeGrafico.map((entry) => (
                      <Cell key={entry.prioridade} fill={CORES_PRIORIDADE[entry.prioridade]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      ) : (
        <div className={styles.kanbanBoard}>
          {colunasKanban.map((coluna) => (
            <div key={coluna.status} className={styles.kanbanColuna}>
              <div
                className={styles.kanbanColunaTopo}
                style={{ borderTopColor: CORES_STATUS[coluna.status] }}
              >
                <span>{coluna.label}</span>
                <span className={styles.kanbanColunaContador}>{coluna.itens.length}</span>
              </div>

              <div className={styles.kanbanColunaLista}>
                {coluna.itens.map((chamado) => (
                  <button
                    key={chamado.id}
                    type="button"
                    className={styles.kanbanCard}
                    onClick={() => router.push(`/chamados/${chamado.numero}?origem=atender`)}
                  >
                    <div className={styles.kanbanCardTopo}>
                      {chamado.temInteracaoNova ? (
                        <span
                          className={`${styles.kanbanCardNumero} ${styles.numeroComInteracaoNova}`}
                          title="Tem interação nova que você ainda não viu"
                        >
                          <span className={styles.pontoInteracaoNova} aria-hidden="true" />#
                          {chamado.numero}
                        </span>
                      ) : (
                        <span className={styles.kanbanCardNumero}>#{chamado.numero}</span>
                      )}
                      <PrioridadeBadge prioridade={chamado.prioridade} />
                    </div>

                    <p className={styles.kanbanCardTitulo}>{chamado.titulo}</p>

                    {/* Coluna "Pausado": o motivo, quando houver, diz por que está parado. */}
                    {chamado.status === "pausado" && chamado.motivoPausa && (
                      <div>
                        <StatusBadge status={chamado.status} motivoPausa={chamado.motivoPausa} pausa={chamado.pausaAtual} />
                      </div>
                    )}

                    <div className={styles.kanbanCardRodape}>
                      <span>{chamado.solicitanteNome}</span>
                      <span>{chamado.setorNome}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
