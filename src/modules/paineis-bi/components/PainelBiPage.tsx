"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, ChartPie, FileSpreadsheet, FileText, Home, MousePointerClick, RefreshCw, Table2, X } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateInput } from "@/components/ui/DateInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Stack } from "@/components/ui/Stack";
import {
  DATASETS_COM_DETALHE,
  DIMENSOES_DETALHE,
  DIMENSOES_TEMPO,
  EMPRESAS_BI,
  FILTROS_CRUZADOS_DATASET,
  ROTULOS_DIMENSAO,
  ROTULOS_INTERCOMPANY,
  ROTULOS_NIVEL,
} from "@/lib/paineis-bi/definicoes";

import { buscarDadosWidget, registrarExportacaoPainel } from "../services/paineis-bi.service";
import type {
  DadosWidget,
  FiltroCruzado,
  FiltrosPainel,
  OpcaoIntercompany,
  OpcaoNivel,
  PainelDefinicao,
  PresetPeriodo,
  ValorDimensao,
  WidgetDefinicao,
} from "../types/paineis-bi.types";
import { exportarPainelExcel, exportarPainelPdf, type ExportacaoPainel } from "../utils/exportarPainel";
import {
  ROTULOS_PRESET,
  dataBr,
  dataIsoValida,
  descreverIntervalo,
  intervaloDoPreset,
  mesesNoIntervalo,
  rotuloTempo,
} from "../utils/periodo";
import { DetalheDocumentosBi, type AlvoDetalhe } from "./DetalheDocumentosBi";
import { ROTULOS_PERIODO_FIXO } from "./rotulos";
import { TabelaDadosBi } from "./TabelaDadosBi";
import { WidgetCartao } from "./WidgetCartao";
import { WidgetGraficoBi } from "./WidgetGraficoBi";
import { WidgetIndicadoresBi } from "./WidgetIndicadoresBi";
import styles from "./PainelBi.module.css";

interface PainelBiPageProps {
  definicao: PainelDefinicao;
  ativo: boolean;
  /* null = vê todas as empresas. */
  empresasPermitidas: number[] | null;
}

interface EstadoWidget {
  /* De qual consulta (filtros + atualização) é este resultado; diferente da atual = carregando. */
  chave: string;
  dados: DadosWidget | null;
  erro: string | null;
}

const PRESETS: PresetPeriodo[] = ["mes_atual", "mes_anterior", "ano_atual", "ultimos_12_meses", "todos", "personalizado"];

function rotuloCruzado(filtro: FiltroCruzado): string {
  return DIMENSOES_TEMPO.has(filtro.dimensao) ? rotuloTempo(filtro.codigo, false) : filtro.rotulo;
}

function horaDe(iso: string | null): string | null {
  if (!iso) return null;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(data);
}

export function PainelBiPage({ definicao, ativo, empresasPermitidas }: PainelBiPageProps) {
  const [preset, setPreset] = useState<PresetPeriodo>(definicao.periodo.padrao);
  const [dtInicioDigitado, setDtInicioDigitado] = useState("");
  const [dtFimDigitado, setDtFimDigitado] = useState("");
  const [empresas, setEmpresas] = useState<string[]>([]);
  const [cruzados, setCruzados] = useState<FiltroCruzado[]>([]);
  /* Padrão "incluir": igual ao ERP e ao Agile BI (decisão de 09/12/2026). */
  const [intercompany, setIntercompany] = useState<OpcaoIntercompany>("incluir");
  const temIntercompany = Boolean(definicao.filtros?.intercompany);
  /* Produção: nível (produto final x componentes), com o padrão de cada painel. */
  const nivelPadrao = definicao.filtros?.nivel;
  const [nivel, setNivel] = useState<OpcaoNivel>(nivelPadrao ?? "todos");

  /* Empresas do seletor: só as que o usuário pode ver (o servidor confere de novo). */
  const empresasDisponiveis = useMemo(
    () => EMPRESAS_BI.filter((empresa) => !empresasPermitidas || empresasPermitidas.includes(empresa.codigo)),
    [empresasPermitidas]
  );
  const [atualizacao, setAtualizacao] = useState({ token: 0, forcar: false });
  const [estados, setEstados] = useState<Record<string, EstadoWidget>>({});
  const [comoTabela, setComoTabela] = useState<Set<string>>(new Set());
  const [exportando, setExportando] = useState<"pdf" | "excel" | null>(null);
  const [alvoDetalhe, setAlvoDetalhe] = useState<AlvoDetalhe | null>(null);

  /* Dimensões que filtram algum widget deste painel quando clicadas. */
  const dimensoesFiltraveis = useMemo(() => {
    const conjunto = new Set<string>();
    for (const widget of definicao.widgets) {
      const datasets = [
        widget.dataset,
        ...(widget.tipo === "indicadores" ? widget.itens.map((item) => item.dataset ?? widget.dataset) : []),
        ...(widget.tipo !== "indicadores" && widget.tipo !== "ranking" ? (widget.fontes ?? []).map((fonte) => fonte.dataset) : []),
      ];
      for (const dataset of datasets) {
        Object.keys(FILTROS_CRUZADOS_DATASET[dataset]).forEach((dim) => conjunto.add(dim));
      }
    }
    return conjunto;
  }, [definicao]);

  /* Período efetivo; null = período personalizado ainda incompleto/inválido (não consulta). */
  const { filtros, problemaPeriodo } = useMemo((): { filtros: FiltrosPainel | null; problemaPeriodo: string | null } => {
    let dtInicio: string | null = null;
    let dtFim: string | null = null;

    if (preset === "personalizado") {
      if (!dataIsoValida(dtInicioDigitado) || !dataIsoValida(dtFimDigitado)) {
        return { filtros: null, problemaPeriodo: "Informe a data inicial e a final." };
      }
      if (dtInicioDigitado > dtFimDigitado) {
        return { filtros: null, problemaPeriodo: "A data inicial é depois da data final." };
      }
      if (mesesNoIntervalo(dtInicioDigitado, dtFimDigitado) > 120) {
        return { filtros: null, problemaPeriodo: "O período pode ter no máximo 10 anos." };
      }
      dtInicio = dtInicioDigitado;
      dtFim = dtFimDigitado;
    } else {
      const intervalo = intervaloDoPreset(preset);
      dtInicio = intervalo?.dtInicio ?? null;
      dtFim = intervalo?.dtFim ?? null;
    }

    return {
      filtros: {
        dtInicio,
        dtFim,
        empresas: empresas.map(Number),
        cruzados,
        ...(temIntercompany ? { intercompany } : {}),
        ...(nivelPadrao ? { nivel } : {}),
      },
      problemaPeriodo: null,
    };
  }, [preset, dtInicioDigitado, dtFimDigitado, empresas, cruzados, temIntercompany, intercompany, nivelPadrao, nivel]);

  const chaveConsulta = filtros ? JSON.stringify({ filtros, token: atualizacao.token }) : null;

  /* Abas do painel: só os widgets da aba aberta (e os sem aba) aparecem, são consultados e exportados. */
  const [secaoAtiva, setSecaoAtiva] = useState<string | null>(definicao.secoes?.[0]?.id ?? null);
  const widgetsVisiveis = useMemo(
    () => definicao.widgets.filter((widget) => !secaoAtiva || !widget.secao || widget.secao === secaoAtiva),
    [definicao, secaoAtiva]
  );
  const tituloSecao = definicao.secoes?.find((secao) => secao.id === secaoAtiva)?.titulo ?? null;

  /* Para não reconsultar uma aba que já tem o dado destes filtros ao voltar para ela. */
  const estadosRef = useRef(estados);
  useEffect(() => {
    estadosRef.current = estados;
  }, [estados]);

  useEffect(() => {
    if (!filtros || !chaveConsulta) return;

    const controle = new AbortController();
    for (const widget of widgetsVisiveis) {
      if (estadosRef.current[widget.id]?.chave === chaveConsulta) continue;
      buscarDadosWidget(definicao.chave, widget.id, filtros, atualizacao.forcar, controle.signal)
        .then((resposta) => {
          setEstados((atual) => ({
            ...atual,
            [widget.id]: {
              chave: chaveConsulta,
              dados: resposta.ok ? (resposta.data ?? null) : null,
              erro: resposta.ok ? null : (resposta.message ?? "Não foi possível carregar este gráfico."),
            },
          }));
        })
        .catch(() => {
          if (controle.signal.aborted) return;
          setEstados((atual) => ({
            ...atual,
            [widget.id]: { chave: chaveConsulta, dados: null, erro: "Sem conexão com o portal. Tente de novo." },
          }));
        });
    }

    return () => controle.abort();
  }, [definicao, widgetsVisiveis, filtros, chaveConsulta, atualizacao.forcar]);

  function estadoDe(widget: WidgetDefinicao) {
    const estado = estados[widget.id];
    const carregando = !estado || estado.chave !== chaveConsulta;
    /* Enquanto recarrega, continua mostrando o dado anterior (esmaecido). */
    const dados = estado?.dados ?? null;
    return { carregando, dados, erro: carregando ? null : (estado?.erro ?? null) };
  }

  const algumCarregando = widgetsVisiveis.some((widget) => estadoDe(widget).carregando);

  /* Todos falharam pelo mesmo motivo (ERP fora, rota inexistente): um aviso só, em vez de um por gráfico. */
  const errosWidgets = widgetsVisiveis.map((widget) => estadoDe(widget).erro);
  const erroGeral =
    !algumCarregando && errosWidgets.every((erro) => erro !== null && erro === errosWidgets[0]) ? errosWidgets[0] : null;
  const algumDado = widgetsVisiveis.some((widget) => estadoDe(widget).dados);

  /* Hora mais antiga entre os dados na tela (o ERP guarda cache de até 10 min). */
  const atualizadoEm = useMemo(() => {
    const horas = Object.values(estados)
      .map((estado) => estado.dados?.geradoEm)
      .filter((valor): valor is string => Boolean(valor))
      .sort();
    return horaDe(horas[0] ?? null);
  }, [estados]);

  function selecionar(dimensao: string, valor: ValorDimensao) {
    if (!dimensoesFiltraveis.has(dimensao)) return;
    setCruzados((atual) => {
      const existente = atual.find((filtro) => filtro.dimensao === dimensao);
      if (existente && existente.codigo === valor.codigo) {
        return atual.filter((filtro) => filtro.dimensao !== dimensao);
      }
      return [
        ...atual.filter((filtro) => filtro.dimensao !== dimensao),
        { dimensao, codigo: valor.codigo, rotulo: valor.rotulo.slice(0, 120) },
      ];
    });
  }

  function atualizarDados() {
    setAtualizacao((atual) => ({ token: atual.token + 1, forcar: true }));
  }

  function tentarDeNovo() {
    setAtualizacao((atual) => ({ token: atual.token + 1, forcar: false }));
  }

  function alternarTabela(widgetId: string) {
    setComoTabela((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(widgetId)) proximo.delete(widgetId);
      else proximo.add(widgetId);
      return proximo;
    });
  }

  /* ---- Exportação: o que está na tela, com os mesmos filtros ---- */

  function montarExportacao(): ExportacaoPainel {
    const descricaoPeriodo =
      preset === "personalizado"
        ? descreverIntervalo(filtros?.dtInicio ?? null, filtros?.dtFim ?? null)
        : `${ROTULOS_PRESET[preset]}${filtros?.dtInicio && filtros.dtFim ? ` (${descreverIntervalo(filtros.dtInicio, filtros.dtFim)})` : ""}`;

    const nomesEmpresas = empresas.length
      ? EMPRESAS_BI.filter((empresa) => empresas.includes(String(empresa.codigo))).map((empresa) => empresa.nome).join(", ")
      : empresasPermitidas
        ? empresasDisponiveis.map((empresa) => empresa.nome).join(", ")
        : "Todas";

    const filtrosExportados = [
      { rotulo: "Período", valor: descricaoPeriodo },
      { rotulo: "Empresas", valor: nomesEmpresas },
      ...(temIntercompany ? [{ rotulo: "Vendas do grupo", valor: ROTULOS_INTERCOMPANY[intercompany] }] : []),
      ...(nivelPadrao ? [{ rotulo: "Nível", valor: ROTULOS_NIVEL[nivel] }] : []),
      ...cruzados.map((filtro) => ({
        rotulo: ROTULOS_DIMENSAO[filtro.dimensao] ?? filtro.dimensao,
        valor: rotuloCruzado(filtro),
      })),
    ];

    const curto =
      filtros?.dtInicio && filtros.dtFim
        ? `${dataBr(filtros.dtInicio).slice(0, 6)}${filtros.dtInicio.slice(2, 4)} a ${dataBr(filtros.dtFim).slice(0, 6)}${filtros.dtFim.slice(2, 4)}`
        : "Tudo em aberto";

    return {
      /* Exporta a aba aberta: "Contas a receber · Inadimplência". */
      definicao: {
        ...definicao,
        titulo: tituloSecao ? `${definicao.titulo} · ${tituloSecao}` : definicao.titulo,
        widgets: widgetsVisiveis,
      },
      dados: Object.fromEntries(widgetsVisiveis.map((widget) => [widget.id, estadoDe(widget).dados])),
      filtros: filtrosExportados,
      periodoCurto: curto,
    };
  }

  async function exportar(formato: "pdf" | "excel") {
    setExportando(formato);
    try {
      /* Deixa o botão mostrar "Gerando..." antes do trabalho síncrono do jsPDF/xlsx. */
      await new Promise((resolver) => setTimeout(resolver, 30));
      const exportacao = montarExportacao();
      if (formato === "pdf") exportarPainelPdf(exportacao);
      else exportarPainelExcel(exportacao);
      /* Quem exportou o quê (Administração > Painéis BI > Uso). */
      void registrarExportacaoPainel(
        definicao.chave,
        formato,
        exportacao.filtros.map((filtro) => `${filtro.rotulo}: ${filtro.valor}`).join(" · ")
      );
    } finally {
      setExportando(null);
    }
  }

  const opcoesPeriodo = PRESETS.filter((item) => item !== "todos" || !definicao.periodo.obrigatorio).map((item) => ({
    value: item,
    label: ROTULOS_PRESET[item],
  }));

  return (
    <PageContainer>
      <PageHeader
        title={definicao.titulo}
        description={definicao.descricao}
        actions={
          <Stack direction="row" gap={8} wrap>
            <Button
              variant="secondary"
              onClick={() => exportar("pdf")}
              loading={exportando === "pdf"}
              loadingLabel="Gerando..."
              disabled={exportando !== null || algumCarregando || !algumDado}
            >
              <FileText size={16} />
              Exportar PDF
            </Button>
            <Button
              variant="secondary"
              onClick={() => exportar("excel")}
              loading={exportando === "excel"}
              loadingLabel="Gerando..."
              disabled={exportando !== null || algumCarregando || !algumDado}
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
          { label: "Painéis BI", href: "/paineis", icon: <ChartPie size={14} /> },
          { label: definicao.titulo, current: true },
        ]}
      />

      {!ativo && (
        <Alert variant="warning" title="Painel inativo">
          Só administradores veem este painel. Ative em Administração → Painéis BI para liberar a quem tem permissão.
        </Alert>
      )}

      <Card>
        <Stack gap={14}>
          <div className={styles.filtros}>
            <div className={styles.filtroPeriodo}>
              <Field label="Período">
                <Dropdown value={preset} options={opcoesPeriodo} onValueChange={(valor) => setPreset(valor as PresetPeriodo)} />
              </Field>
            </div>

            {preset === "personalizado" ? (
              <>
                <div className={styles.filtroData}>
                  <Field label="De">
                    <DateInput value={dtInicioDigitado} placeholder="dd/mm/aaaa" onValueChange={setDtInicioDigitado} />
                  </Field>
                </div>
                <div className={styles.filtroData}>
                  <Field label="Até">
                    <DateInput
                      value={dtFimDigitado}
                      min={dtInicioDigitado || undefined}
                      placeholder="dd/mm/aaaa"
                      onValueChange={setDtFimDigitado}
                    />
                  </Field>
                </div>
              </>
            ) : filtros?.dtInicio && filtros.dtFim ? (
              <>
                <div className={styles.filtroData}>
                  <Field label="De">
                    <DateInput value={filtros.dtInicio} disabled />
                  </Field>
                </div>
                <div className={styles.filtroData}>
                  <Field label="Até">
                    <DateInput value={filtros.dtFim} disabled />
                  </Field>
                </div>
              </>
            ) : null}

            <div className={styles.filtroEmpresas}>
              <Field label="Empresas">
                <MultiSelect
                  value={empresas}
                  options={empresasDisponiveis.map((empresa) => ({ value: String(empresa.codigo), label: empresa.nome }))}
                  onValueChange={setEmpresas}
                  placeholder={empresasPermitidas ? "Todas as suas empresas" : "Todas as empresas"}
                  resumoMultiplos={(quantidade) => `${quantidade} empresas`}
                />
              </Field>
            </div>

            {nivelPadrao && (
              <div className={styles.filtroSelecao}>
                <Field label="Nível">
                  <Dropdown
                    value={nivel}
                    options={(["topo", "componente", "todos"] as const).map((opcao) => ({
                      value: opcao,
                      label: ROTULOS_NIVEL[opcao],
                    }))}
                    onValueChange={(valor) => setNivel(valor as OpcaoNivel)}
                  />
                </Field>
              </div>
            )}

            {temIntercompany && (
              <div className={styles.filtroSelecao}>
                <Field label="Vendas do grupo">
                  <Dropdown
                    value={intercompany}
                    options={(["incluir", "excluir", "apenas"] as const).map((opcao) => ({
                      value: opcao,
                      label: ROTULOS_INTERCOMPANY[opcao],
                    }))}
                    onValueChange={(valor) => setIntercompany(valor as OpcaoIntercompany)}
                  />
                </Field>
              </div>
            )}

            <div className={styles.filtrosAcoes}>
              {atualizadoEm && <span className={styles.atualizadoEm}>Dados do ERP das {atualizadoEm}</span>}
              <Button variant="secondary" onClick={atualizarDados} disabled={algumCarregando || !filtros}>
                <RefreshCw size={16} />
                Atualizar
              </Button>
            </div>
          </div>

          <p className={styles.referencia}>
            O período considera a {definicao.periodo.referencia}.
            {dimensoesFiltraveis.size > 0 && " Clique num gráfico ou numa linha da tabela para filtrar o painel inteiro."}
          </p>

          {problemaPeriodo && <Alert variant="info">{problemaPeriodo}</Alert>}

          {cruzados.length > 0 && (
            <div className={styles.chips}>
              <span className={styles.chipsTitulo}>
                <MousePointerClick size={14} aria-hidden /> Selecionado nos gráficos:
              </span>
              {cruzados.map((filtro) => (
                <button
                  key={filtro.dimensao}
                  type="button"
                  className={styles.chip}
                  onClick={() => setCruzados((atual) => atual.filter((item) => item.dimensao !== filtro.dimensao))}
                  aria-label={`Remover filtro ${ROTULOS_DIMENSAO[filtro.dimensao] ?? filtro.dimensao}: ${rotuloCruzado(filtro)}`}
                >
                  <span className={styles.chipRotulo}>{ROTULOS_DIMENSAO[filtro.dimensao] ?? filtro.dimensao}:</span>
                  <span className={styles.chipValor}>{rotuloCruzado(filtro)}</span>
                  <X size={14} aria-hidden />
                </button>
              ))}
              {cruzados.length > 1 && (
                <button type="button" className={styles.limparChips} onClick={() => setCruzados([])}>
                  Limpar seleção
                </button>
              )}
            </div>
          )}
        </Stack>
      </Card>

      {definicao.secoes && definicao.secoes.length > 1 && (
        <SegmentedTabs<string>
          itens={definicao.secoes.map((secao) => ({ valor: secao.id, label: secao.titulo }))}
          ativo={secaoAtiva ?? definicao.secoes[0].id}
          onSelecionar={setSecaoAtiva}
        />
      )}

      {erroGeral && (
        <Alert
          variant="danger"
          title="Não foi possível carregar o painel"
          actions={
            <Button variant="secondary" onClick={tentarDeNovo}>
              <RefreshCw size={16} />
              Tentar de novo
            </Button>
          }
        >
          {erroGeral}
        </Alert>
      )}

      {/* Com erro geral a grade fica escondida (display:none -- o atributo hidden perderia para o display:grid). */}
      <div className={styles.grade} style={erroGeral ? { display: "none" } : undefined}>
        {widgetsVisiveis.map((widget) => {
          const { carregando, dados, erro } = estadoDe(widget);
          const periodoFixo = widget.periodo ? ROTULOS_PERIODO_FIXO[widget.periodo] : null;
          const descricao = [widget.descricao, periodoFixo ? `Período: ${periodoFixo}.` : null].filter(Boolean).join(" ");

          if (widget.tipo === "indicadores") {
            return (
              <WidgetCartao
                key={widget.id}
                titulo={widget.titulo}
                largura={widget.largura}
                carregando={carregando}
                semDadoAinda={false}
                erro={erro}
                filtrosIgnorados={dados?.filtrosIgnorados ?? []}
                onTentarDeNovo={tentarDeNovo}
              >
                <WidgetIndicadoresBi widget={widget} dados={dados} carregando={carregando} />
              </WidgetCartao>
            );
          }

          const resultado = dados?.resultado ?? null;
          const clicavel = dimensoesFiltraveis.has(widget.agrupar);
          const selecionado = cruzados.find((filtro) => filtro.dimensao === widget.agrupar)?.codigo ?? null;
          const tabela = widget.tipo === "ranking" || comoTabela.has(widget.id);
          /* Ranking de cliente/fornecedor/item/representante abre a lista de documentos da linha. */
          const detalhavel =
            widget.tipo === "ranking" && DATASETS_COM_DETALHE.has(widget.dataset) && DIMENSOES_DETALHE.has(widget.agrupar);
          const dimensoes = widget.tipo !== "ranking" && widget.serie ? [widget.agrupar, widget.serie] : [widget.agrupar];

          return (
            <WidgetCartao
              key={widget.id}
              titulo={widget.titulo}
              descricao={descricao || undefined}
              largura={widget.largura}
              carregando={carregando}
              semDadoAinda={!resultado}
              erro={erro}
              filtrosIgnorados={dados?.filtrosIgnorados ?? []}
              onTentarDeNovo={tentarDeNovo}
              alturaEsqueleto={widget.tipo === "ranking" ? 360 : 280}
              acoes={
                widget.tipo !== "ranking" ? (
                  <IconButton
                    icon={comoTabela.has(widget.id) ? <BarChart3 size={16} /> : <Table2 size={16} />}
                    label={comoTabela.has(widget.id) ? "Ver como gráfico" : "Ver como tabela"}
                    variant="neutral"
                    size="small"
                    onClick={() => alternarTabela(widget.id)}
                  />
                ) : undefined
              }
              rodape={
                resultado?.possuiMais ? (
                  <span>
                    {widget.tipo === "ranking"
                      ? `Mostrando os primeiros ${resultado.linhas.length} — há mais. Use os filtros para refinar.`
                      : `Mostrando os ${resultado.linhas.length} maiores.`}
                  </span>
                ) : undefined
              }
            >
              {resultado &&
                (tabela ? (
                  <TabelaDadosBi
                    resultado={resultado}
                    dimensoes={dimensoes}
                    metricas={widget.metricas}
                    curvaAbc={widget.tipo === "ranking" && widget.curvaAbc}
                    compacto={widget.largura !== undefined && widget.largura !== "inteira"}
                    dimensaoClicavel={clicavel ? widget.agrupar : null}
                    onDetalhar={
                      detalhavel
                        ? (valor) =>
                            setAlvoDetalhe({
                              widgetId: widget.id,
                              widgetTitulo: widget.titulo,
                              dimensao: widget.agrupar,
                              rotuloDimensao: ROTULOS_DIMENSAO[widget.agrupar] ?? widget.agrupar,
                              valor,
                            })
                        : undefined
                    }
                    selecionado={selecionado}
                    onSelecionar={selecionar}
                  />
                ) : (
                  <WidgetGraficoBi
                    widget={widget}
                    resultado={resultado}
                    selecionado={selecionado}
                    clicavel={clicavel}
                    onSelecionar={selecionar}
                    metas={dados?.metas}
                  />
                ))}
            </WidgetCartao>
          );
        })}
      </div>
      <DetalheDocumentosBi
        painelChave={definicao.chave}
        painelTitulo={definicao.titulo}
        alvo={alvoDetalhe}
        filtros={filtros}
        descricaoFiltros={alvoDetalhe ? montarExportacao().filtros.map((filtro) => `${filtro.rotulo}: ${filtro.valor}`).join(" · ") : ""}
        periodoTexto={filtros?.dtInicio && filtros.dtFim ? descreverIntervalo(filtros.dtInicio, filtros.dtFim) : "Tudo em aberto"}
        onClose={() => setAlvoDetalhe(null)}
      />
    </PageContainer>
  );
}
