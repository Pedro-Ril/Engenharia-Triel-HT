"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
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
import type { MouseHandlerDataParam } from "recharts";

import { CHAVE_SALDO_COMPARATIVO } from "@/lib/paineis-bi/definicoes";
import { TOOLTIP_GRAFICO_TEMA } from "@/lib/tema/tooltip-grafico";

import type {
  FormatoValor,
  ResultadoConsulta,
  ValorDimensao,
  WidgetGrafico,
} from "../types/paineis-bi.types";
import {
  COR_GRADE_GRAFICO,
  COR_OUTROS,
  COR_SERIE_UNICA,
  COR_TEXTO_GRAFICO,
  PALETA_CATEGORICA,
  corDaSerie,
} from "../utils/cores";
import { encurtar, formatarValor, formatarValorCurto, pivotar, rotuloDimensao, type PontoSerie } from "../utils/formatar";
import styles from "./PainelBi.module.css";

/* Pizza com fatias demais vira ilegível: acima disso, as menores viram "Outros". */
const MAXIMO_FATIAS = 6;
const CHAVE_OUTROS = "__outros__";
const ESMAECIDO = 0.3;

interface WidgetGraficoBiProps {
  widget: WidgetGrafico;
  resultado: ResultadoConsulta;
  /* Código do valor selecionado (clique) na dimensão do eixo deste gráfico. */
  selecionado: string | null;
  /* O clique neste gráfico filtra o painel? (dimensão com filtro em algum dataset do painel) */
  clicavel: boolean;
  onSelecionar: (dimensao: string, valor: ValorDimensao) => void;
  /* Meta mensal ("2026-03" -> valor), para gráfico com `meta`. */
  metas?: Record<string, number>;
}

interface SerieGrafico {
  chave: string;
  rotulo: string;
  cor: string;
  formato: FormatoValor;
  /* Desenhada como linha sobre as colunas (saldo acumulado, meta). */
  linha?: boolean;
  tracejada?: boolean;
}

/* Linha da meta: tracejada e neutra, para não competir com as séries. */
const COR_META = "#5b6472";
/* Saldo acumulado (receber - pagar): roxo da paleta, distinto das duas colunas. */
const COR_SALDO = PALETA_CATEGORICA[3];

/* Acrescenta a linha da meta mensal aos pontos (eixo por mês). */
function comMeta(
  pontos: PontoSerie[],
  series: SerieGrafico[],
  metas: Record<string, number> | undefined,
  formato: FormatoValor
): { pontos: PontoSerie[]; series: SerieGrafico[] } {
  if (!metas || Object.keys(metas).length === 0) return { pontos, series };
  return {
    pontos: pontos.map((ponto) => ({ ...ponto, meta: metas[ponto.chave] ?? null })),
    series: [...series, { chave: "meta", rotulo: "Meta", cor: COR_META, formato, linha: true, tracejada: true }],
  };
}

function montar(
  widget: WidgetGrafico,
  resultado: ResultadoConsulta,
  metas: Record<string, number> | undefined
): { pontos: PontoSerie[]; series: SerieGrafico[] } {
  const principal = widget.metricas[0];

  if (widget.serie) {
    const { pontos, series } = pivotar(resultado.linhas, widget.agrupar, widget.serie, principal.chave);
    return comMeta(
      pontos,
      series.map((serie, indice) => ({
        chave: `s_${serie.codigo}`,
        rotulo: serie.rotulo,
        cor: corDaSerie(widget.serie as string, serie.codigo, indice),
        formato: principal.formato,
      })),
      widget.meta ? metas : undefined,
      principal.formato
    );
  }

  let pontos: PontoSerie[] = resultado.linhas.map((linha) => {
    const eixo = linha.dimensoes[widget.agrupar];
    const ponto: PontoSerie = { chave: eixo?.codigo ?? "", rotulo: rotuloDimensao(widget.agrupar, eixo) };
    for (const metrica of widget.metricas) ponto[`m_${metrica.chave}`] = linha.metricas[metrica.chave] ?? 0;
    return ponto;
  });

  if (widget.ordenarPorValor) {
    const chave = `m_${principal.chave}`;
    pontos = [...pontos].sort((a, b) => Number(b[chave]) - Number(a[chave]));
  }

  if (widget.tipo === "pizza") {
    const chave = `m_${principal.chave}`;
    const ordenados = [...pontos].filter((ponto) => Number(ponto[chave]) > 0).sort((a, b) => Number(b[chave]) - Number(a[chave]));
    if (ordenados.length > MAXIMO_FATIAS) {
      const outros = ordenados.slice(MAXIMO_FATIAS - 1).reduce((soma, ponto) => soma + Number(ponto[chave]), 0);
      pontos = [...ordenados.slice(0, MAXIMO_FATIAS - 1), { chave: CHAVE_OUTROS, rotulo: "Outros", [chave]: outros }];
    } else {
      pontos = ordenados;
    }
  }

  return comMeta(
    pontos,
    widget.metricas.map((metrica, indice) => {
      const saldo = Boolean(widget.saldo) && metrica.chave === CHAVE_SALDO_COMPARATIVO;
      return {
        chave: `m_${metrica.chave}`,
        rotulo: metrica.rotulo,
        cor: saldo ? COR_SALDO : indice === 0 ? COR_SERIE_UNICA : PALETA_CATEGORICA[indice] ?? COR_OUTROS,
        formato: metrica.formato,
        linha: saldo,
      };
    }),
    widget.meta ? metas : undefined,
    principal.formato
  );
}

function textoLegenda(valor: string) {
  return <span style={{ color: COR_TEXTO_GRAFICO, fontSize: 12 }}>{valor}</span>;
}

interface PropsTick {
  x?: number | string;
  y?: number | string;
  payload?: { value?: unknown };
}

/*
 * Rótulo de eixo SEMPRE numa linha só: o tick padrão do recharts quebra o
 * texto em várias linhas quando não cabe, e elas encavalam no vizinho
 * ("SICOOB TRANSCRED - TR..." sobre "CIBER"). Corta com reticências e deixa
 * o nome inteiro no <title> (passar o mouse) e no tooltip do gráfico.
 */
function TickTexto({ x, y, payload, ancora, maximo, dy }: PropsTick & { ancora: "end" | "middle"; maximo: number; dy: number }) {
  const texto = String(payload?.value ?? "");
  return (
    <text x={Number(x)} y={Number(y)} dy={dy} textAnchor={ancora} fill={COR_TEXTO_GRAFICO} fontSize={12}>
      <title>{texto}</title>
      {encurtar(texto, maximo)}
    </text>
  );
}

/*
 * Limite do rótulo no eixo X: mês ("mar/26") e faixa ("31-60 dias") cabem
 * inteiros; nome de cadastro corta em 14. Quando há categorias demais para
 * caber, quem resolve é o interval do recharts (pula rótulos), não o corte.
 */
const MAXIMO_ROTULO_X = 14;
/* Eixo Y das barras horizontais: 160 px a 12 px em caixa alta (~8 px/caractere). */
const LARGURA_EIXO_Y = 160;
const MAXIMO_ROTULO_Y = 19;

/*
 * O recharts mostra todos os rótulos que cabem e pula os que encavalariam
 * (sempre mantendo o primeiro e o último) -- vale para 7 faixas na tela
 * larga (todas aparecem) e para 60 meses ou celular (pula alguns).
 */
function intervaloEixo(): "preserveStartEnd" {
  return "preserveStartEnd";
}

export function WidgetGraficoBi({ widget, resultado, selecionado, clicavel, onSelecionar, metas }: WidgetGraficoBiProps) {
  const { pontos, series } = useMemo(() => montar(widget, resultado, metas), [widget, resultado, metas]);
  const formato = widget.metricas[0].formato;
  const varias = series.length > 1;

  if (pontos.length === 0) {
    return <div className={styles.semDados}>Sem dados neste recorte.</div>;
  }

  /* Valor completo no tooltip, curto no eixo. */
  const formatarTooltip = (valor: unknown, nome: unknown): [string, string] => {
    const serie = series.find((item) => item.rotulo === nome);
    return [formatarValor(Number(valor), serie?.formato ?? formato), String(nome)];
  };

  const selecionarPonto = (ponto: PontoSerie | undefined) => {
    /* Grupo sem código ("Sem máquina") não filtra: não há valor para mandar ao ERP. */
    if (!clicavel || !ponto || !ponto.chave || ponto.chave === CHAVE_OUTROS) return;
    onSelecionar(widget.agrupar, { codigo: ponto.chave, rotulo: ponto.rotulo });
  };

  /* Clique em qualquer lugar da coluna (não só na barra): área de clique maior que a marca. */
  const aoClicarNoGrafico = (estado: MouseHandlerDataParam) => {
    const indice = Number(estado?.activeTooltipIndex);
    if (Number.isInteger(indice)) selecionarPonto(pontos[indice]);
  };

  const opacidade = (ponto: PontoSerie) => (selecionado && ponto.chave !== selecionado ? ESMAECIDO : 1);
  const cursor = clicavel ? "pointer" : "default";
  const eixoX = {
    tick: { fill: COR_TEXTO_GRAFICO, fontSize: 12 },
    tickLine: false,
    axisLine: { stroke: COR_GRADE_GRAFICO },
  };
  const eixoValor = {
    tick: { fill: COR_TEXTO_GRAFICO, fontSize: 12 },
    tickLine: false,
    axisLine: false,
    tickFormatter: (valor: number) => formatarValorCurto(valor, formato),
  };

  if (widget.tipo === "pizza") {
    const serie = series[0];
    const totalPizza = pontos.reduce((soma, ponto) => soma + (Number(ponto[serie.chave]) || 0), 0);
    /* Legenda com o percentual de cada fatia: "Matriz · 82%". */
    const legendaPizza = (rotulo: string) => {
      const ponto = pontos.find((item) => item.rotulo === rotulo);
      const percentual = totalPizza > 0 && ponto ? (Number(ponto[serie.chave]) / totalPizza) * 100 : null;
      return textoLegenda(
        `${encurtar(rotulo, 24)}${percentual !== null ? ` · ${percentual.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : ""}`
      );
    };
    return (
      <div className={styles.grafico}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={pontos}
              dataKey={serie.chave}
              nameKey="rotulo"
              innerRadius="52%"
              outerRadius="80%"
              paddingAngle={1}
              stroke="var(--bg-surface)"
              strokeWidth={2}
              cursor={cursor}
              onClick={(dado: unknown) => selecionarPonto((dado as { payload?: PontoSerie }).payload)}
              isAnimationActive={false}
            >
              {pontos.map((ponto, indice) => (
                <Cell
                  key={ponto.chave}
                  fill={ponto.chave === CHAVE_OUTROS ? COR_OUTROS : corDaSerie(widget.agrupar, ponto.chave, indice)}
                  fillOpacity={opacidade(ponto)}
                />
              ))}
            </Pie>
            <Tooltip {...TOOLTIP_GRAFICO_TEMA} formatter={(valor, nome) => [formatarValor(Number(valor), serie.formato), String(nome)]} />
            <Legend layout="vertical" align="right" verticalAlign="middle" iconType="circle" formatter={(valor) => legendaPizza(String(valor))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.tipo === "barras") {
    /* Uma barra a cada ~26 px: com 15 centros, 300 px apertava os nomes. */
    const altura = Math.max(300, pontos.length * 26 + 60);
    return (
      <div className={styles.grafico} style={{ height: altura }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={pontos} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }} onClick={aoClicarNoGrafico} style={{ cursor }}>
            <CartesianGrid horizontal={false} stroke={COR_GRADE_GRAFICO} strokeDasharray="3 3" />
            <XAxis type="number" {...eixoValor} />
            <YAxis
              type="category"
              dataKey="rotulo"
              width={LARGURA_EIXO_Y}
              interval={0}
              tickLine={false}
              axisLine={{ stroke: COR_GRADE_GRAFICO }}
              tick={(props: PropsTick) => <TickTexto {...props} ancora="end" maximo={MAXIMO_ROTULO_Y} dy={4} />}
            />
            <Tooltip {...TOOLTIP_GRAFICO_TEMA} formatter={formatarTooltip} cursor={{ fill: "var(--bg-hover-neutral)" }} />
            {varias && <Legend formatter={(valor) => textoLegenda(String(valor))} />}
            {series.map((serie) => (
              <Bar key={serie.chave} dataKey={serie.chave} name={serie.rotulo} fill={serie.cor} radius={[0, 4, 4, 0]} maxBarSize={26} isAnimationActive={false}>
                {pontos.map((ponto) => (
                  <Cell key={ponto.chave} fillOpacity={opacidade(ponto)} />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.tipo === "linha") {
    return (
      <div className={styles.grafico}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pontos} margin={{ top: 8, right: 16, left: 4, bottom: 0 }} onClick={aoClicarNoGrafico} style={{ cursor }}>
            <CartesianGrid vertical={false} stroke={COR_GRADE_GRAFICO} strokeDasharray="3 3" />
            <XAxis
              dataKey="rotulo"
              {...eixoX}
              interval={intervaloEixo()}
              tick={(props: PropsTick) => (
                <TickTexto {...props} ancora="middle" maximo={MAXIMO_ROTULO_X} dy={14} />
              )}
            />
            <YAxis width={84} {...eixoValor} />
            <Tooltip {...TOOLTIP_GRAFICO_TEMA} formatter={formatarTooltip} />
            {varias && <Legend formatter={(valor) => textoLegenda(String(valor))} />}
            {series.map((serie) => (
              <Line key={serie.chave} type="monotone" dataKey={serie.chave} name={serie.rotulo} stroke={serie.cor} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  /* Colunas (com série = empilhadas), mais linhas por cima (meta, saldo acumulado). */
  const empilhado = Boolean(widget.serie);
  const colunas = series.filter((serie) => !serie.linha);
  const linhas = series.filter((serie) => serie.linha);
  return (
    <div className={`${styles.grafico} ${widget.largura === "inteira" ? styles.graficoAlto : ""}`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={pontos} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} onClick={aoClicarNoGrafico} style={{ cursor }}>
          <CartesianGrid vertical={false} stroke={COR_GRADE_GRAFICO} strokeDasharray="3 3" />
          <XAxis
            dataKey="rotulo"
            {...eixoX}
            interval={intervaloEixo()}
            minTickGap={8}
            tick={(props: PropsTick) => (
              <TickTexto {...props} ancora="middle" maximo={MAXIMO_ROTULO_X} dy={14} />
            )}
          />
          <YAxis width={84} {...eixoValor} />
          <Tooltip {...TOOLTIP_GRAFICO_TEMA} formatter={formatarTooltip} cursor={{ fill: "var(--bg-hover-neutral)" }} />
          {varias && <Legend formatter={(valor) => textoLegenda(String(valor))} />}
          {colunas.map((serie, indice) => (
            <Bar
              key={serie.chave}
              dataKey={serie.chave}
              name={serie.rotulo}
              fill={serie.cor}
              stackId={empilhado ? "pilha" : undefined}
              /* Pilha: só o segmento de cima arredonda; separação de 2px com a cor do fundo. */
              radius={!empilhado || indice === colunas.length - 1 ? [4, 4, 0, 0] : 0}
              stroke={empilhado ? "var(--bg-surface)" : undefined}
              strokeWidth={empilhado ? 1 : 0}
              maxBarSize={48}
              isAnimationActive={false}
            >
              {pontos.map((ponto) => (
                <Cell key={ponto.chave} fillOpacity={opacidade(ponto)} />
              ))}
            </Bar>
          ))}
          {linhas.map((serie) => (
            <Line
              key={serie.chave}
              type="monotone"
              dataKey={serie.chave}
              name={serie.rotulo}
              stroke={serie.cor}
              strokeWidth={2}
              strokeDasharray={serie.tracejada ? "6 4" : undefined}
              dot={serie.tracejada ? false : { r: 3, strokeWidth: 2, fill: "var(--bg-surface)" }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
