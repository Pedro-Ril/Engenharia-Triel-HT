"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  Clock3,
  FileSpreadsheet,
  FileText,
  Headset,
  Home,
  Inbox,
  PauseCircle,
  SlidersHorizontal,
  Tv,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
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
import { DateInput } from "@/components/ui/DateInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { Field } from "@/components/ui/Field";
import { FormGrid } from "@/components/ui/FormGrid";
import { Loader } from "@/components/ui/Loader";
import { Toast } from "@/components/ui/Toast";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stack } from "@/components/ui/Stack";
import { StatCard } from "@/components/ui/StatCard";

import { buscarEstatisticasChamados, buscarRelatorioChamados } from "../services/chamados.service";
import type { FiltrosDashboardParams } from "../services/chamados.service";
import {
  CORES_PRIORIDADE,
  CORES_STATUS,
  CORES_BARRAS,
  COR_TEXTO_GRAFICO,
} from "../utils/coresGraficos";
import { formatarDataSimples } from "../utils/exportarChamado";
import { exportarDashboardExcel, exportarDashboardPdf } from "../utils/exportarDashboard";
import type { FiltroAplicado } from "../utils/exportarDashboard";
import type {
  CategoriaChamado,
  EstatisticasChamados,
  OpcaoEmpresaFiltro,
  OpcaoUnidadeFiltro,
  SetorChamado,
} from "../types/chamados.types";
import { PRIORIDADE_LABELS, STATUS_LABELS } from "./ChamadoBadges";
import styles from "./Chamados.module.css";

interface FiltrosDashboard {
  setorId: string;
  empresa: string;
  unidadeId: string;
  departamento: string;
  categoriaId: string;
  dataInicial: string;
  dataFinal: string;
}

interface DashboardChamadosPageProps {
  setores: SetorChamado[];
  categorias: CategoriaChamado[];
  empresas: OpcaoEmpresaFiltro[];
  unidades: OpcaoUnidadeFiltro[];
  departamentos: string[];
  fullscreen?: boolean;
  filtrosIniciais?: FiltrosDashboard;
  /* false = só visualizador do dashboard: sem o atalho para a fila de atendimento. */
  ehAtendente?: boolean;
}

function formatarHoras(horas: number | null): string {
  if (horas === null) return "—";
  if (horas < 24) return `${horas.toFixed(1)} h`;
  return `${(horas / 24).toFixed(1)} d`;
}

export function DashboardChamadosPage({
  setores,
  categorias,
  empresas,
  unidades,
  departamentos,
  fullscreen = false,
  filtrosIniciais,
  ehAtendente = true,
}: DashboardChamadosPageProps) {
  const descricaoEscopo = ehAtendente
    ? "Indicadores consolidados dos setores que você atende."
    : "Indicadores consolidados dos setores liberados para você.";
  const [setorId, setSetorId] = useState(filtrosIniciais?.setorId ?? "");
  const [empresa, setEmpresa] = useState(filtrosIniciais?.empresa ?? "");
  const [unidadeId, setUnidadeId] = useState(filtrosIniciais?.unidadeId ?? "");
  const [departamento, setDepartamento] = useState(filtrosIniciais?.departamento ?? "");
  const [categoriaId, setCategoriaId] = useState(filtrosIniciais?.categoriaId ?? "");
  const [dataInicial, setDataInicial] = useState(filtrosIniciais?.dataInicial ?? "");
  const [dataFinal, setDataFinal] = useState(filtrosIniciais?.dataFinal ?? "");
  /* Celular: filtros e gráficos de recorte começam recolhidos (no computador, sempre abertos). */
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [maisGraficos, setMaisGraficos] = useState(false);
  const quantidadeFiltrosAtivos = [setorId, empresa, unidadeId, departamento, categoriaId, dataInicial, dataFinal]
    .filter(Boolean).length;

  const [dados, setDados] = useState<EstatisticasChamados | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [recarregarChave, setRecarregarChave] = useState(0);
  const temDadosRef = useRef(false);
  const [exportando, setExportando] = useState<"pdf" | "excel" | null>(null);
  const [erroExportacao, setErroExportacao] = useState<string | null>(null);

  /*
   * Em modo TV (fullscreen) esta tela roda sem ninguém pra
   * interagir e recarregar manualmente — precisa se atualizar
   * sozinha. Fora do modo TV, quem está usando já reabre a
   * página quando quer ver dados novos, então não vale a pena
   * ficar buscando em segundo plano.
   */
  useEffect(() => {
    let cancelado = false;

    function buscar() {
      buscarEstatisticasChamados({
        setorId: setorId || undefined,
        empresa: empresa || undefined,
        unidadeId: unidadeId || undefined,
        departamento: departamento || undefined,
        categoriaId: categoriaId || undefined,
        dataInicial: dataInicial || undefined,
        dataFinal: dataFinal || undefined,
      }).then((resultado) => {
        if (cancelado) return;

        if (resultado.ok && resultado.data) {
          setDados(resultado.data);
          setErro(null);
          temDadosRef.current = true;
        } else if (!temDadosRef.current) {
          setErro(resultado.message ?? "Não foi possível carregar os indicadores.");
        }

        setCarregando(false);
      });
    }

    buscar();

    if (!fullscreen) {
      return () => {
        cancelado = true;
      };
    }

    const intervalo = setInterval(buscar, 120000);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, [
    setorId,
    empresa,
    unidadeId,
    departamento,
    categoriaId,
    dataInicial,
    dataFinal,
    fullscreen,
    recarregarChave,
  ]);

  const dadosStatus = useMemo(() => {
    if (!dados) return [];

    const totalPorStatus: Record<keyof typeof STATUS_LABELS, number> = {
      aberto: dados.totais.aberto,
      em_andamento: dados.totais.emAndamento,
      pausado: dados.totais.pausado,
      aguardando_confirmacao: dados.totais.aguardandoConfirmacao,
      resolvido: dados.totais.resolvido,
      fechado: dados.totais.fechado,
    };

    return (Object.keys(STATUS_LABELS) as Array<keyof typeof STATUS_LABELS>)
      .map((status) => ({
        status,
        label: STATUS_LABELS[status].label,
        total: totalPorStatus[status],
      }))
      .filter((item) => item.total > 0);
  }, [dados]);

  const dadosPrioridade = useMemo(() => {
    if (!dados) return [];
    return dados.porPrioridade.map((item) => ({
      label: PRIORIDADE_LABELS[item.prioridade].label,
      prioridade: item.prioridade,
      total: item.total,
    }));
  }, [dados]);

  const opcoesSetor = useMemo(
    () => [
      { value: "", label: "Todos" },
      ...setores.map((setor) => ({ value: setor.id, label: setor.nome })),
    ],
    [setores]
  );

  const opcoesEmpresa = useMemo(
    () => [
      { value: "", label: "Todas" },
      ...empresas.map((opcao) => ({ value: opcao.codigo, label: opcao.nome })),
    ],
    [empresas]
  );

  const empresaFiltradaNome = useMemo(
    () => (empresa ? (empresas.find((opcao) => opcao.codigo === empresa)?.nome ?? empresa) : undefined),
    [empresas, empresa]
  );

  const opcoesUnidade = useMemo(
    () => [
      { value: "", label: "Todas" },
      ...unidades.map((unidade) => ({ value: unidade.id, label: unidade.rotulo })),
    ],
    [unidades]
  );

  const unidadeFiltradaNome = useMemo(
    () => unidades.find((unidade) => unidade.id === unidadeId)?.rotulo,
    [unidades, unidadeId]
  );

  const opcoesDepartamento = useMemo(
    () => [
      { value: "", label: "Todos" },
      ...departamentos.map((nome) => ({ value: nome, label: nome })),
    ],
    [departamentos]
  );

  /* Com um setor escolhido, só as categorias dele (aí o nome do setor no rótulo é redundante). */
  const opcoesCategoria = useMemo(
    () => [
      { value: "", label: "Todas" },
      ...categorias
        .filter((categoria) => !setorId || categoria.setorId === setorId)
        .map((categoria) => ({
          value: categoria.id,
          label: setorId ? categoria.nome : `${categoria.nome} (${categoria.setorNome})`,
        })),
    ],
    [categorias, setorId]
  );

  const setorFiltradoNome = useMemo(
    () => setores.find((setor) => setor.id === setorId)?.nome,
    [setores, setorId]
  );

  function tentarNovamente() {
    setCarregando(true);
    setRecarregarChave((atual) => atual + 1);
  }

  /* Filtros como aparecem no cabeçalho do relatório (só os preenchidos). */
  function filtrosAplicados(): FiltroAplicado[] {
    const categoriaNome = categorias.find((categoria) => categoria.id === categoriaId)?.nome;
    const lista: (FiltroAplicado | null)[] = [
      setorFiltradoNome ? { rotulo: "Setor", valor: setorFiltradoNome } : null,
      empresaFiltradaNome ? { rotulo: "Empresa", valor: empresaFiltradaNome } : null,
      unidadeFiltradaNome ? { rotulo: "Unidade", valor: unidadeFiltradaNome } : null,
      departamento ? { rotulo: "Departamento", valor: departamento } : null,
      categoriaNome ? { rotulo: "Categoria", valor: categoriaNome } : null,
      dataInicial ? { rotulo: "Data inicial", valor: formatarDataSimples(dataInicial) } : null,
      dataFinal ? { rotulo: "Data final", valor: formatarDataSimples(dataFinal) } : null,
    ];
    return lista.filter((filtro): filtro is FiltroAplicado => filtro !== null);
  }

  /*
   * Números e lista buscados juntos, na hora, com os filtros da tela -- a
   * página gerencial e a lista do relatório saem do mesmo instante.
   */
  async function exportar(formato: "pdf" | "excel") {
    setExportando(formato);
    setErroExportacao(null);

    const params: FiltrosDashboardParams = {
      setorId: setorId || undefined,
      empresa: empresa || undefined,
      unidadeId: unidadeId || undefined,
      departamento: departamento || undefined,
      categoriaId: categoriaId || undefined,
      dataInicial: dataInicial || undefined,
      dataFinal: dataFinal || undefined,
    };

    try {
      const [estatisticas, relatorio] = await Promise.all([
        buscarEstatisticasChamados(params),
        buscarRelatorioChamados(params),
      ]);

      if (!estatisticas.ok || !estatisticas.data || !relatorio.ok || !relatorio.data) {
        throw new Error(estatisticas.message ?? relatorio.message ?? "Não foi possível montar o relatório.");
      }

      if (formato === "pdf") exportarDashboardPdf(estatisticas.data, relatorio.data, filtrosAplicados());
      else exportarDashboardExcel(estatisticas.data, relatorio.data, filtrosAplicados());
    } catch (error) {
      setErroExportacao(error instanceof Error ? error.message : "Não foi possível gerar o arquivo.");
    } finally {
      setExportando(null);
    }
  }

  if (carregando || !dados) {
    const conteudo = erro ? (
      <Alert variant="danger">
        <Stack gap={12}>
          <span>{erro}</span>
          <Stack direction="row">
            <Button variant="secondary" onClick={tentarNovamente}>
              Tentar novamente
            </Button>
          </Stack>
        </Stack>
      </Alert>
    ) : (
      <Loader label="Carregando indicadores..." />
    );

    return fullscreen ? (
      <div className={styles.tvDashboard}>{conteudo}</div>
    ) : (
      <PageContainer>
        <PageHeader
          title="Dashboard de chamados"
          description={descricaoEscopo}
        />
        <Card>{conteudo}</Card>
      </PageContainer>
    );
  }

  const graficoStatus = (
    <PieChart>
      <Pie
        data={dadosStatus}
        dataKey="total"
        nameKey="label"
        cx="50%"
        cy="50%"
        outerRadius="80%"
        stroke="var(--bg-surface)"
        strokeWidth={2}
        label={{ fill: COR_TEXTO_GRAFICO, fontSize: 13 }}
      >
        {dadosStatus.map((entry) => (
          <Cell key={entry.status} fill={CORES_STATUS[entry.status]} />
        ))}
      </Pie>
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Legend formatter={(valor) => <span style={{ color: COR_TEXTO_GRAFICO }}>{valor}</span>} />
    </PieChart>
  );

  const graficoPrioridade = (
    <BarChart data={dadosPrioridade}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="label" />
      <YAxis allowDecimals={false} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" radius={[8, 8, 0, 0]}>
        {dadosPrioridade.map((entry) => (
          <Cell key={entry.prioridade} fill={CORES_PRIORIDADE[entry.prioridade]} />
        ))}
      </Bar>
    </BarChart>
  );

  const graficoPorDia = (
    <LineChart data={dados.porDia}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="dia" />
      <YAxis allowDecimals={false} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Line type="monotone" dataKey="total" name="Chamados" stroke="var(--primary)" strokeWidth={3} />
    </LineChart>
  );

  const graficoPorSetor = (
    <BarChart data={dados.porSetor} layout="vertical" margin={{ left: 24 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis type="number" allowDecimals={false} />
      <YAxis type="category" dataKey="setorNome" width={160} tick={{ fontSize: 12 }} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" fill={CORES_BARRAS.setor} radius={[0, 8, 8, 0]} />
    </BarChart>
  );

  const graficoPorAtendente = (
    <BarChart data={dados.porAtendente} layout="vertical" margin={{ left: 24 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis type="number" allowDecimals={false} />
      <YAxis type="category" dataKey="atendenteNome" width={160} tick={{ fontSize: 12 }} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" fill={CORES_BARRAS.atendente} radius={[0, 8, 8, 0]} />
    </BarChart>
  );

  const graficoPorEmpresa = (
    <BarChart data={dados.porEmpresa} layout="vertical" margin={{ left: 24 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis type="number" allowDecimals={false} />
      {/* Razão social é longa: o eixo já quebra em duas linhas; só nome fora do comum é cortado (inteiro no tooltip). */}
      <YAxis
        type="category"
        dataKey="empresa"
        width={200}
        tick={{ fontSize: 12 }}
        tickFormatter={(valor: string) => (valor.length > 44 ? `${valor.slice(0, 43)}…` : valor)}
      />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" fill={CORES_BARRAS.empresa} radius={[0, 8, 8, 0]} />
    </BarChart>
  );

  const graficoPorUnidade = (
    <BarChart data={dados.porUnidade} layout="vertical" margin={{ left: 24 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis type="number" allowDecimals={false} />
      <YAxis type="category" dataKey="unidade" width={160} tick={{ fontSize: 12 }} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" fill={CORES_BARRAS.unidade} radius={[0, 8, 8, 0]} />
    </BarChart>
  );

  const graficoPorDepartamento = (
    <BarChart data={dados.porDepartamento} layout="vertical" margin={{ left: 24 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis type="number" allowDecimals={false} />
      <YAxis type="category" dataKey="departamento" width={160} tick={{ fontSize: 12 }} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" fill={CORES_BARRAS.departamento} radius={[0, 8, 8, 0]} />
    </BarChart>
  );

  const graficoPorCategoria = (
    <BarChart data={dados.porCategoria} layout="vertical" margin={{ left: 24 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis type="number" allowDecimals={false} />
      <YAxis type="category" dataKey="categoria" width={160} tick={{ fontSize: 12 }} />
      <Tooltip {...TOOLTIP_GRAFICO_TEMA} />
      <Bar dataKey="total" name="Chamados" fill={CORES_BARRAS.categoria} radius={[0, 8, 8, 0]} />
    </BarChart>
  );

  if (fullscreen) {
    return (
      <div className={styles.tvDashboard}>
        <div className={styles.tvHeader}>
          <h1 className={styles.tvTitulo}>Dashboard de chamados</h1>
          {(setorFiltradoNome || empresaFiltradaNome || unidadeFiltradaNome || departamento) && (
            <span className={styles.tvSubtitulo}>
              {[setorFiltradoNome, empresaFiltradaNome, unidadeFiltradaNome, departamento]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </div>

        <div className={styles.tvStatsRow}>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Total</span>
            <strong className={styles.tvStatValor}>{dados.totais.total}</strong>
          </div>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Abertos</span>
            <strong className={styles.tvStatValor}>{dados.totais.aberto}</strong>
          </div>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Em andamento</span>
            <strong className={styles.tvStatValor}>{dados.totais.emAndamento}</strong>
          </div>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Pausados</span>
            <strong className={styles.tvStatValor}>{dados.totais.pausado}</strong>
          </div>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Aguardando confirmação</span>
            <strong className={styles.tvStatValor}>{dados.totais.aguardandoConfirmacao}</strong>
          </div>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Resolvidos</span>
            <strong className={styles.tvStatValor}>{dados.totais.resolvido}</strong>
          </div>
          <div className={styles.tvStatTile}>
            <span className={styles.tvStatLabel}>Tempo médio de resolução</span>
            <strong className={styles.tvStatValor}>
              {formatarHoras(dados.tempoMedioResolucaoHoras)}
            </strong>
          </div>
        </div>

        <div className={styles.tvChartsGrid}>
          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por status</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoStatus}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por prioridade</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPrioridade}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados abertos por dia</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPorDia}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por setor</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPorSetor}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por atendente</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPorAtendente}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por empresa</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPorEmpresa}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por departamento</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPorDepartamento}
              </ResponsiveContainer>
            </div>
          </div>

          <div className={styles.tvChartTile}>
            <h2 className={styles.tvChartTitulo}>Chamados por categoria</h2>
            <div className={styles.tvChartBody}>
              <ResponsiveContainer width="100%" height="100%">
                {graficoPorCategoria}
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Dashboard de chamados"
        description={descricaoEscopo}
        actions={
          <Stack direction="row" gap={8} wrap>
            <a href="/chamados/dashboard/tv" target="_blank" rel="noopener noreferrer">
              <Button variant="secondary">
                <Tv size={16} />
                Versão TV
              </Button>
            </a>
            <Button
              variant="secondary"
              onClick={() => exportar("pdf")}
              loading={exportando === "pdf"}
              loadingLabel="Gerando..."
              disabled={exportando !== null}
            >
              <FileText size={16} />
              Exportar PDF
            </Button>
            <Button
              variant="secondary"
              onClick={() => exportar("excel")}
              loading={exportando === "excel"}
              loadingLabel="Gerando..."
              disabled={exportando !== null}
            >
              <FileSpreadsheet size={16} />
              Exportar Excel
            </Button>
          </Stack>
        }
      />

      <Breadcrumb
        items={[
          { label: "Início", href: "/", icon: <Home size={14} /> },
          ...(ehAtendente
            ? [{ label: "Atender chamados", href: "/chamados/atender", icon: <Headset size={14} /> }]
            : []),
          { label: "Dashboard", current: true },
        ]}
      />

      <Card>
        {/* Celular: os 7 filtros ocupavam uma tela inteira -- ficam atrás deste botão. */}
        <button
          type="button"
          className={styles.filaBotaoFiltros}
          aria-expanded={filtrosAbertos}
          onClick={() => setFiltrosAbertos((atual) => !atual)}
        >
          <SlidersHorizontal size={16} />
          Filtros{quantidadeFiltrosAtivos > 0 ? ` (${quantidadeFiltrosAtivos})` : ""}
        </button>

        <div className={filtrosAbertos ? styles.dashboardFiltrosAbertos : styles.recolhidoNoCelular}>
          <FormGrid columns={4}>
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
                }}
              />
            </Field>

            <Field label="Empresa">
              <Dropdown value={empresa} options={opcoesEmpresa} onValueChange={setEmpresa} />
            </Field>

            {unidades.length > 0 && (
              <Field label="Unidade">
                <Dropdown value={unidadeId} options={opcoesUnidade} onValueChange={setUnidadeId} />
              </Field>
            )}

            <Field label="Departamento">
              <Dropdown
                value={departamento}
                options={opcoesDepartamento}
                onValueChange={setDepartamento}
              />
            </Field>

            <Field label="Categoria">
              <Dropdown
                value={categoriaId}
                options={opcoesCategoria}
                onValueChange={setCategoriaId}
              />
            </Field>

            <Field label="Data inicial">
              <DateInput value={dataInicial} onValueChange={setDataInicial} />
            </Field>

            <Field label="Data final">
              <DateInput value={dataFinal} onValueChange={setDataFinal} />
            </Field>
          </FormGrid>
        </div>
      </Card>

      <Stack gap={20}>
        <div className={styles.dashboardIndicadores}>
          <StatCard label="Total" value={dados.totais.total} icon={<Inbox />} />
          <StatCard
            label="Abertos"
            value={dados.totais.aberto}
            variant="info"
            icon={<Inbox />}
          />
          <StatCard
            label="Em andamento"
            value={dados.totais.emAndamento}
            variant="warning"
            icon={<Clock3 />}
          />
          <StatCard
            label="Pausados"
            value={dados.totais.pausado}
            variant="neutral"
            icon={<PauseCircle />}
          />
          <StatCard
            label="Aguardando confirmação"
            value={dados.totais.aguardandoConfirmacao}
            variant="warning"
            icon={<Clock3 />}
          />
          <StatCard
            label="Resolvidos"
            value={dados.totais.resolvido}
            variant="success"
            icon={<BarChart3 />}
          />
          <StatCard
            label="Tempo médio de resolução"
            value={formatarHoras(dados.tempoMedioResolucaoHoras)}
            icon={<Clock3 />}
          />
        </div>

        <FormGrid columns={2}>
          <Card title="Chamados por status">
            <div className={styles.chartWrapper}>
              <ResponsiveContainer width="100%" height={280}>
                {graficoStatus}
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Chamados por prioridade">
            <div className={styles.chartWrapper}>
              <ResponsiveContainer width="100%" height={280}>
                {graficoPrioridade}
              </ResponsiveContainer>
            </div>
          </Card>
        </FormGrid>

        <Card title="Chamados abertos por dia">
          <div className={styles.chartWrapper}>
            <ResponsiveContainer width="100%" height={280}>
              {graficoPorDia}
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Celular: os 6 gráficos de recorte ficam atrás de "Ver mais" (eram umas 8 telas de rolagem). */}
        <button
          type="button"
          className={styles.botaoVerMaisCelular}
          aria-expanded={maisGraficos}
          onClick={() => setMaisGraficos((atual) => !atual)}
        >
          {maisGraficos ? "Ver menos gráficos" : "Ver mais gráficos (setor, atendente, empresa, unidade, departamento, categoria)"}
          <ChevronDown size={16} style={{ transform: maisGraficos ? "rotate(180deg)" : undefined }} />
        </button>

        <div className={maisGraficos ? styles.dashboardMaisGraficos : `${styles.dashboardMaisGraficos} ${styles.recolhidoNoCelular}`}>
          <FormGrid columns={2}>
            <Card title="Chamados por setor">
              <div className={styles.chartWrapper}>
                <ResponsiveContainer width="100%" height={280}>
                  {graficoPorSetor}
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Chamados por atendente">
              <div className={styles.chartWrapper}>
                <ResponsiveContainer width="100%" height={280}>
                  {graficoPorAtendente}
                </ResponsiveContainer>
              </div>
            </Card>
          </FormGrid>

          <FormGrid columns={2}>
            <Card title="Chamados por empresa">
              <div className={styles.chartWrapper}>
                <ResponsiveContainer width="100%" height={280}>
                  {graficoPorEmpresa}
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Chamados por unidade">
              <div className={styles.chartWrapper}>
                <ResponsiveContainer width="100%" height={280}>
                  {graficoPorUnidade}
                </ResponsiveContainer>
              </div>
            </Card>
          </FormGrid>

          <Card title="Chamados por departamento">
            <div className={styles.chartWrapper}>
              <ResponsiveContainer width="100%" height={280}>
                {graficoPorDepartamento}
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Chamados por categoria">
            <div className={styles.chartWrapper}>
              <ResponsiveContainer width="100%" height={280}>
                {graficoPorCategoria}
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </Stack>

      <Toast
        open={erroExportacao !== null}
        variant="danger"
        title="Não foi possível exportar o relatório"
        description={erroExportacao ?? undefined}
        onClose={() => setErroExportacao(null)}
      />
    </PageContainer>
  );
}
