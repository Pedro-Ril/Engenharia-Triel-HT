import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

import { DIMENSOES_TEMPO, ROTULOS_DIMENSAO } from "@/lib/paineis-bi/definicoes";
import {
  COR_FUNDO_ALTERNADO,
  COR_LINHA,
  COR_PRIMARIA,
  COR_TEXTO,
  COR_TEXTO_SUAVE,
  CORES_VARIANTE_PDF,
  ESTILO_CABECALHO_TABELA,
  ESTILO_TABELA,
  MARGEM,
  MARGEM_TOPO_TABELA,
  TOPO_CONTEUDO,
  desenharFaixa,
  desenharRodapes,
  desenharTituloSecao,
  espacar,
  fimUltimaTabela,
  larguraPagina,
  limiteConteudoY,
  nomeArquivoSeguro,
  textoPdf,
  type CabecalhoPdf,
  type CorRgb,
} from "@/lib/pdf/padrao-portal";

import type {
  DadosWidget,
  MetricaWidget,
  PainelDefinicao,
  ResultadoConsulta,
  WidgetDefinicao,
  WidgetGrafico,
  WidgetIndicadores,
  WidgetRanking,
} from "../types/paineis-bi.types";
import { COR_SERIE_UNICA, corDaSerie, hexParaRgb } from "./cores";
import { ROTULOS_PERIODO_FIXO } from "../components/rotulos";
import {
  formatarValor,
  formatarValorCurto,
  rotuloComCodigo,
  rotuloDimensao,
  textoComparacao,
  textoMeta,
} from "./formatar";
import { dataIso } from "./periodo";

/*
 * Exportação de um Painel BI -- mesmo padrão do dashboard de chamados
 * (src/modules/chamados/utils/exportarDashboard.ts):
 *
 *  PDF (paisagem): página 1 gerencial com os indicadores e os gráficos
 *  desenhados no próprio PDF (nítidos em qualquer zoom); da página 2 em
 *  diante, o detalhamento de cada gráfico/ranking em tabela.
 *
 *  Excel: aba Resumo (filtros + indicadores) e uma aba por gráfico/ranking,
 *  com os números como NÚMERO (dá para somar/filtrar no Excel) e o código
 *  do cliente/item ao lado da descrição.
 *
 * Exporta exatamente o que está na tela: mesmos filtros, inclusive os
 * cliques nos gráficos.
 */

const MODULO = "Painéis BI";

export interface FiltroExportado {
  rotulo: string;
  valor: string;
}

export interface ExportacaoPainel {
  definicao: PainelDefinicao;
  dados: Record<string, DadosWidget | null>;
  filtros: FiltroExportado[];
  /* Texto curto do período para o chip do PDF. */
  periodoCurto: string;
}

type WidgetTabela = WidgetGrafico | WidgetRanking;

function widgetsDeTabela(definicao: PainelDefinicao): WidgetTabela[] {
  return definicao.widgets.filter((widget): widget is WidgetTabela => widget.tipo !== "indicadores");
}

function widgetsIndicadores(definicao: PainelDefinicao): WidgetIndicadores[] {
  return definicao.widgets.filter((widget): widget is WidgetIndicadores => widget.tipo === "indicadores");
}

function dimensoesDoWidget(widget: WidgetTabela): string[] {
  return widget.tipo !== "ranking" && widget.serie ? [widget.agrupar, widget.serie] : [widget.agrupar];
}

function temCurvaAbc(widget: WidgetTabela, resultado: ResultadoConsulta): boolean {
  return widget.tipo === "ranking" && Boolean(widget.curvaAbc) && resultado.linhas.some((linha) => linha.percentual !== null);
}

function nomeArquivo(definicao: PainelDefinicao, extensao: string): string {
  return `painel-${nomeArquivoSeguro(definicao.titulo)}-${dataIso(new Date())}.${extensao}`;
}

/* ====================== Excel ====================== */

const FORMATO_EXCEL: Record<MetricaWidget["formato"], string> = {
  moeda: '"R$" #,##0.00',
  numero: "#,##0",
  percentual: '0.00"%"',
  dias: "0",
  horas: '#,##0.0 "h"',
};

/* Aplica formato numérico a uma coluna inteira (do cabeçalho para baixo). */
function formatarColuna(planilha: XLSX.WorkSheet, coluna: number, linhaInicial: number, formato: string) {
  const intervalo = XLSX.utils.decode_range(planilha["!ref"] ?? "A1");
  for (let linha = linhaInicial; linha <= intervalo.e.r; linha += 1) {
    const celula = planilha[XLSX.utils.encode_cell({ r: linha, c: coluna })];
    if (celula && typeof celula.v === "number") celula.z = formato;
  }
}

/* Nome de aba: até 31 caracteres, sem []:*?/\ e sem repetir. */
function nomeAba(titulo: string, usados: Set<string>): string {
  const base = titulo.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Dados";
  let nome = base;
  let sufixo = 2;
  while (usados.has(nome.toLowerCase())) {
    nome = `${base.slice(0, 26)} ${sufixo}`;
    sufixo += 1;
  }
  usados.add(nome.toLowerCase());
  return nome;
}

export function exportarPainelExcel({ definicao, dados, filtros }: ExportacaoPainel): void {
  const geradoEm = new Date();
  const pasta = XLSX.utils.book_new();
  const usados = new Set<string>();

  /* Resumo: filtros e indicadores. */
  const resumo: (string | number | null)[][] = [
    [`Painel BI: ${definicao.titulo}`],
    ["Gerado em", new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(geradoEm)],
    ["Período considerado", `pela ${definicao.periodo.referencia}`],
    ...filtros.map((filtro) => [filtro.rotulo, filtro.valor]),
    [],
    ["Indicador", "Valor", "Mesmo período do ano anterior", "Observação"],
  ];
  const linhaInicioIndicadores = resumo.length;
  const formatosIndicadores: string[] = [];

  for (const widget of widgetsIndicadores(definicao)) {
    const dadosWidget = dados[widget.id];
    for (const item of widget.itens) {
      const resultado = dadosWidget?.indicadores?.[item.id];
      const valor = resultado?.valor ?? null;
      const destaque =
        item.fonte === "meta"
          ? textoMeta(resultado?.atingido, valor)
          : textoComparacao(valor, resultado?.anterior, resultado?.anoAnterior, item.formato);
      resumo.push([
        item.rotulo,
        valor,
        resultado?.anterior ?? null,
        resultado?.erro ??
          [destaque, item.dica, item.periodo && item.periodo !== "filtro" ? ROTULOS_PERIODO_FIXO[item.periodo] : null]
            .filter(Boolean)
            .join(" · "),
      ]);
      formatosIndicadores.push(FORMATO_EXCEL[item.formato]);
    }
  }

  const planilhaResumo = XLSX.utils.aoa_to_sheet(resumo);
  planilhaResumo["!cols"] = [{ wch: 30 }, { wch: 22 }, { wch: 22 }, { wch: 44 }];
  formatosIndicadores.forEach((formato, indice) => {
    for (const coluna of [1, 2]) {
      const celula = planilhaResumo[XLSX.utils.encode_cell({ r: linhaInicioIndicadores + indice, c: coluna })];
      if (celula && typeof celula.v === "number") celula.z = formato;
    }
  });
  XLSX.utils.book_append_sheet(pasta, planilhaResumo, nomeAba("Resumo", usados));

  /* Uma aba por gráfico/ranking. */
  for (const widget of widgetsDeTabela(definicao)) {
    const resultado = dados[widget.id]?.resultado;
    if (!resultado) continue;

    const dimensoes = dimensoesDoWidget(widget);
    const abc = temCurvaAbc(widget, resultado);
    const cabecalho: string[] = [];

    for (const dim of dimensoes) {
      if (DIMENSOES_TEMPO.has(dim)) {
        cabecalho.push(ROTULOS_DIMENSAO[dim] ?? dim);
      } else {
        cabecalho.push(`Código (${ROTULOS_DIMENSAO[dim] ?? dim})`, ROTULOS_DIMENSAO[dim] ?? dim);
      }
    }
    cabecalho.push(...widget.metricas.map((metrica) => metrica.rotulo));
    if (abc) cabecalho.push("Participação (%)", "Acumulado (%)", "Classe");

    const linhas = resultado.linhas.map((linha) => {
      const valores: (string | number | null)[] = [];
      for (const dim of dimensoes) {
        const valor = linha.dimensoes[dim];
        if (DIMENSOES_TEMPO.has(dim)) {
          valores.push(rotuloDimensao(dim, valor, false));
        } else {
          valores.push(valor?.codigo ?? "", valor?.rotulo ?? "");
        }
      }
      valores.push(...widget.metricas.map((metrica) => linha.metricas[metrica.chave]));
      if (abc) valores.push(linha.percentual, linha.percentualAcumulado, linha.classe ?? "");
      return valores;
    });

    const planilha = XLSX.utils.aoa_to_sheet([cabecalho, ...linhas]);
    const colunasDimensao = cabecalho.length - widget.metricas.length - (abc ? 3 : 0);

    widget.metricas.forEach((metrica, indice) =>
      formatarColuna(planilha, colunasDimensao + indice, 1, FORMATO_EXCEL[metrica.formato])
    );
    if (abc) {
      formatarColuna(planilha, colunasDimensao + widget.metricas.length, 1, FORMATO_EXCEL.percentual);
      formatarColuna(planilha, colunasDimensao + widget.metricas.length + 1, 1, FORMATO_EXCEL.percentual);
    }

    planilha["!cols"] = cabecalho.map((titulo, indice) => ({
      wch: indice < colunasDimensao ? (titulo.startsWith("Código") ? 12 : 42) : 18,
    }));
    if (resultado.possuiMais) {
      XLSX.utils.sheet_add_aoa(
        planilha,
        [[], [`Mostrando as primeiras ${resultado.linhas.length} linhas; há mais -- refine os filtros para ver as demais.`]],
        { origin: -1 }
      );
    }

    XLSX.utils.book_append_sheet(pasta, planilha, nomeAba(widget.titulo, usados));
  }

  XLSX.writeFile(pasta, nomeArquivo(definicao, "xlsx"));
}

/* ====================== PDF ====================== */

interface BarraPdf {
  rotulo: string;
  valor: number;
  cor: CorRgb;
}

/* Soma a métrica principal pela dimensão do eixo (gráfico com série vira o total da pilha). */
function barrasDoWidget(widget: WidgetGrafico, resultado: ResultadoConsulta, maximo: number): BarraPdf[] {
  const metrica = widget.metricas[0].chave;
  const porChave = new Map<string, { rotulo: string; valor: number }>();

  for (const linha of resultado.linhas) {
    const eixo = linha.dimensoes[widget.agrupar];
    if (!eixo) continue;
    const atual = porChave.get(eixo.codigo) ?? { rotulo: rotuloDimensao(widget.agrupar, eixo), valor: 0 };
    atual.valor += linha.metricas[metrica] ?? 0;
    porChave.set(eixo.codigo, atual);
  }

  const tempo = DIMENSOES_TEMPO.has(widget.agrupar);
  const lista = [...porChave.entries()].map(([codigo, item], indice) => ({
    codigo,
    ...item,
    cor: tempo || widget.tipo === "colunas" || widget.tipo === "barras"
      ? hexParaRgb(COR_SERIE_UNICA)
      : hexParaRgb(corDaSerie(widget.agrupar, codigo, indice)),
  }));

  if (tempo) return lista.sort((a, b) => a.codigo.localeCompare(b.codigo)).slice(-maximo);
  return lista.sort((a, b) => b.valor - a.valor).slice(0, maximo);
}

function desenharMoldura(doc: jsPDF, x: number, y: number, largura: number, altura: number, titulo: string) {
  doc.setDrawColor(...COR_LINHA);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, largura, altura, 2, 2, "S");
  doc.setFillColor(...COR_PRIMARIA);
  doc.rect(x + 4, y + 4.4, 2.2, 2.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...COR_PRIMARIA);
  doc.text(doc.splitTextToSize(espacar(textoPdf(titulo)), largura - 12)[0] ?? "", x + 8, y + 6.6);
}

function semDadosPdf(doc: jsPDF, x: number, y: number, largura: number, altura: number) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COR_TEXTO_SUAVE);
  doc.text("Sem dados neste recorte.", x + largura / 2, y + altura / 2, { align: "center" });
}

function desenharBarrasHorizontais(
  doc: jsPDF,
  x: number,
  y: number,
  largura: number,
  altura: number,
  barras: BarraPdf[],
  formato: MetricaWidget["formato"]
) {
  if (barras.length === 0) return semDadosPdf(doc, x, y, largura, altura);

  const areaX = x + 4;
  const areaY = y + 11;
  const areaLargura = largura - 8;
  const areaAltura = altura - 14;
  const larguraRotulo = 42;
  const larguraValor = 24;
  const larguraBarraMax = areaLargura - larguraRotulo - larguraValor - 2;
  const maximo = Math.max(...barras.map((barra) => Math.abs(barra.valor)), 1);
  const passo = areaAltura / barras.length;
  const alturaBarra = Math.min(5, passo * 0.6);

  barras.forEach((barra, indice) => {
    const centroY = areaY + passo * indice + passo / 2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...COR_TEXTO);
    doc.text(doc.splitTextToSize(textoPdf(barra.rotulo), larguraRotulo - 1)[0] ?? "", areaX, centroY + 1.2);

    const larguraBarra = Math.max((Math.abs(barra.valor) / maximo) * larguraBarraMax, barra.valor ? 0.8 : 0);
    doc.setFillColor(...COR_FUNDO_ALTERNADO);
    doc.rect(areaX + larguraRotulo, centroY - alturaBarra / 2, larguraBarraMax, alturaBarra, "F");
    if (larguraBarra > 0) {
      doc.setFillColor(...barra.cor);
      doc.rect(areaX + larguraRotulo, centroY - alturaBarra / 2, larguraBarra, alturaBarra, "F");
    }

    doc.setFont("helvetica", "bold");
    doc.text(formatarValorCurto(barra.valor, formato), areaX + areaLargura, centroY + 1.2, { align: "right" });
  });
}

function desenharColunas(
  doc: jsPDF,
  x: number,
  y: number,
  largura: number,
  altura: number,
  barras: BarraPdf[],
  formato: MetricaWidget["formato"]
) {
  if (barras.length === 0) return semDadosPdf(doc, x, y, largura, altura);

  const areaX = x + 22;
  const areaY = y + 12;
  const areaLargura = largura - 26;
  const areaAltura = altura - 22;
  const baseY = areaY + areaAltura;
  const maximo = Math.max(...barras.map((barra) => barra.valor), 1);

  doc.setDrawColor(...COR_LINHA);
  doc.setLineWidth(0.2);
  doc.line(areaX, baseY, areaX + areaLargura, baseY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(...COR_TEXTO_SUAVE);
  doc.text(formatarValorCurto(maximo, formato), areaX - 1.5, areaY + 2, { align: "right" });
  doc.text("0", areaX - 1.5, baseY, { align: "right" });

  const passo = areaLargura / barras.length;
  const larguraBarra = Math.max(Math.min(passo * 0.65, 9), 0.6);
  const intervaloRotulo = Math.max(1, Math.ceil(barras.length / 12));

  barras.forEach((barra, indice) => {
    const alturaBarra = (Math.max(barra.valor, 0) / maximo) * areaAltura;
    const xBarra = areaX + passo * indice + (passo - larguraBarra) / 2;
    if (alturaBarra > 0) {
      doc.setFillColor(...barra.cor);
      doc.rect(xBarra, baseY - alturaBarra, larguraBarra, alturaBarra, "F");
    }
    if (indice % intervaloRotulo === 0 || indice === barras.length - 1) {
      doc.setTextColor(...COR_TEXTO_SUAVE);
      doc.text(textoPdf(barra.rotulo).slice(0, 10), areaX + passo * indice + passo / 2, baseY + 4, { align: "center" });
    }
  });
}

function desenharIndicador(
  doc: jsPDF,
  x: number,
  y: number,
  largura: number,
  rotulo: string,
  valor: string,
  cor: CorRgb,
  rodape: string | null
) {
  doc.setFillColor(...COR_FUNDO_ALTERNADO);
  doc.setDrawColor(...COR_LINHA);
  doc.setLineWidth(0.2);
  doc.roundedRect(x, y, largura, 21, 2, 2, "FD");
  doc.setFillColor(...cor);
  doc.rect(x, y + 3, 1.2, 15, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.3);
  doc.setTextColor(...COR_TEXTO_SUAVE);
  const linhas = (doc.splitTextToSize(textoPdf(rotulo).toUpperCase(), largura - 7) as string[]).slice(0, 2);
  doc.text(linhas, x + 4.5, y + 5.6, { lineHeightFactor: 1.15 });

  doc.setFontSize(13);
  doc.setTextColor(...COR_TEXTO);
  doc.text(textoPdf(valor), x + 4.5, y + 15.5);

  /* Comparação/meta: as setas ▲▼ não existem na fonte do PDF -- vira "+"/"-". */
  if (rodape) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.3);
    doc.setTextColor(...COR_TEXTO_SUAVE);
    const texto = textoPdf(rodape.replace("▲ ", "+").replace("▲", "").replace("▼ ", "-").replace("▼", "").replace("−", "-"));
    doc.text(doc.splitTextToSize(texto, largura - 7)[0] ?? "", x + 4.5, y + 19.3);
  }
}

function desenharPaginaGerencial(doc: jsPDF, exportacao: ExportacaoPainel, cabecalho: CabecalhoPdf) {
  const { definicao, dados, filtros } = exportacao;
  desenharFaixa(doc, cabecalho);

  const largura = larguraPagina(doc) - MARGEM * 2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COR_TEXTO_SUAVE);
  const textoFiltros = filtros.map((filtro) => `${filtro.rotulo}: ${filtro.valor}`).join("  ·  ");
  doc.text(doc.splitTextToSize(textoPdf(textoFiltros), largura)[0] ?? "", MARGEM, 37);

  /* Indicadores: uma fileira (até 6). */
  const itens = widgetsIndicadores(definicao).flatMap((widget) =>
    widget.itens.map((item) => ({ item, resultado: dados[widget.id]?.indicadores?.[item.id] }))
  ).slice(0, 6);

  const espaco = 4;
  let topoGrade = 41;
  if (itens.length > 0) {
    const larguraIndicador = (largura - espaco * (itens.length - 1)) / itens.length;
    itens.forEach(({ item, resultado }, indice) => {
      const cor = CORES_VARIANTE_PDF[item.variante === "danger" || item.variante === "warning" ? item.variante : "primary"].cor;
      desenharIndicador(
        doc,
        MARGEM + indice * (larguraIndicador + espaco),
        41,
        larguraIndicador,
        item.rotulo,
        resultado?.erro ? "—" : formatarValorCurto(resultado?.valor ?? null, item.formato),
        cor,
        resultado?.erro
          ? null
          : item.fonte === "meta"
            ? textoMeta(resultado?.atingido, resultado?.valor ?? null)
            : textoComparacao(resultado?.valor ?? null, resultado?.anterior, resultado?.anoAnterior, item.formato)
      );
    });
    topoGrade = 67;
  }

  /* Até 4 gráficos em grade 2 x 2. */
  const graficos = definicao.widgets
    .filter((widget): widget is WidgetGrafico => widget.tipo !== "indicadores" && widget.tipo !== "ranking")
    .slice(0, 4);
  if (graficos.length === 0) return;

  const fimGrade = limiteConteudoY(doc);
  const colunas = 2;
  const linhasGrade = Math.ceil(graficos.length / colunas);
  const larguraPainel = (largura - espaco * (colunas - 1)) / colunas;
  const alturaPainel = (fimGrade - topoGrade - espaco * (linhasGrade - 1)) / linhasGrade;

  graficos.forEach((widget, indice) => {
    const x = MARGEM + (indice % colunas) * (larguraPainel + espaco);
    const y = topoGrade + Math.floor(indice / colunas) * (alturaPainel + espaco);
    desenharMoldura(doc, x, y, larguraPainel, alturaPainel, widget.titulo);

    const resultado = dados[widget.id]?.resultado;
    if (!resultado) return semDadosPdf(doc, x, y, larguraPainel, alturaPainel);

    const formato = widget.metricas[0].formato;
    if (DIMENSOES_TEMPO.has(widget.agrupar) || widget.agrupar === "faixa") {
      desenharColunas(doc, x, y, larguraPainel, alturaPainel, barrasDoWidget(widget, resultado, 24), formato);
    } else {
      desenharBarrasHorizontais(doc, x, y, larguraPainel, alturaPainel, barrasDoWidget(widget, resultado, 8), formato);
    }
  });
}

export function exportarPainelPdf(exportacao: ExportacaoPainel): void {
  const { definicao, dados } = exportacao;
  const doc = new jsPDF("l", "mm", "a4");
  const geradoEm = new Date();

  const cabecalhoGerencial: CabecalhoPdf = {
    modulo: MODULO,
    titulo: `${definicao.titulo} · Visão gerencial`,
    chip: exportacao.periodoCurto,
  };
  desenharPaginaGerencial(doc, exportacao, cabecalhoGerencial);

  /* Detalhamento: uma tabela por gráfico/ranking. */
  const widgets = widgetsDeTabela(definicao).filter((widget) => dados[widget.id]?.resultado);
  if (widgets.length > 0) {
    doc.addPage();
    const cabecalho: CabecalhoPdf = { modulo: MODULO, titulo: `${definicao.titulo} · Detalhamento`, chip: exportacao.periodoCurto };
    const redesenharFaixa = () => desenharFaixa(doc, cabecalho);
    redesenharFaixa();

    let y = TOPO_CONTEUDO;
    widgets.forEach((widget: WidgetDefinicao & WidgetTabela, indice) => {
      const resultado = dados[widget.id]?.resultado as ResultadoConsulta;
      const dimensoes = dimensoesDoWidget(widget);
      const abc = temCurvaAbc(widget, resultado);

      if (indice > 0) y = fimUltimaTabela(doc) + 12;
      /* Título + cabeçalho + 3 linhas precisam caber; senão, página nova. */
      if (y > limiteConteudoY(doc) - 30) {
        doc.addPage();
        redesenharFaixa();
        y = TOPO_CONTEUDO;
      }

      desenharTituloSecao(doc, widget.titulo, y);

      const cabecalhoTabela = [
        "#",
        ...dimensoes.map((dim) => ROTULOS_DIMENSAO[dim] ?? dim),
        ...widget.metricas.map((metrica) => metrica.rotulo),
        ...(abc ? ["Part.", "Acum.", "Classe"] : []),
      ];
      const colunaMetrica = 1 + dimensoes.length;

      autoTable(doc, {
        startY: y + 3,
        margin: { top: MARGEM_TOPO_TABELA, left: MARGEM, right: MARGEM },
        head: [cabecalhoTabela],
        body: resultado.linhas.map((linha, posicao) => [
          String(posicao + 1),
          ...dimensoes.map((dim) =>
            textoPdf(DIMENSOES_TEMPO.has(dim) ? rotuloDimensao(dim, linha.dimensoes[dim], false) : rotuloComCodigo(linha.dimensoes[dim]))
          ),
          ...widget.metricas.map((metrica) => formatarValor(linha.metricas[metrica.chave], metrica.formato)),
          ...(abc
            ? [
                formatarValor(linha.percentual, "percentual"),
                formatarValor(linha.percentualAcumulado, "percentual"),
                linha.classe ?? "",
              ]
            : []),
        ]),
        styles: { ...ESTILO_TABELA, fontSize: 8, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 } },
        headStyles: { ...ESTILO_CABECALHO_TABELA, fontSize: 8 },
        columnStyles: Object.fromEntries(
          cabecalhoTabela.map((_, coluna) => [
            coluna,
            coluna === 0
              ? { cellWidth: 10, textColor: COR_TEXTO_SUAVE }
              : coluna >= colunaMetrica
                ? { halign: "right" as const, cellWidth: 30 }
                : { cellWidth: "auto" as const },
          ])
        ),
        alternateRowStyles: { fillColor: COR_FUNDO_ALTERNADO },
        didDrawPage: redesenharFaixa,
      });

      if (resultado.possuiMais) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...COR_TEXTO_SUAVE);
        doc.text(
          `Primeiras ${resultado.linhas.length} linhas; há mais (refine os filtros no portal).`,
          MARGEM,
          fimUltimaTabela(doc) + 4
        );
      }
    });
  }

  desenharRodapes(doc, MODULO, geradoEm);
  doc.save(nomeArquivo(definicao, "pdf"));
}
