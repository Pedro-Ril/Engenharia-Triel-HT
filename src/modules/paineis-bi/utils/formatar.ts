import { DIMENSOES_TEMPO } from "@/lib/paineis-bi/definicoes";

import type { FormatoValor, LinhaDados, ValorDimensao } from "../types/paineis-bi.types";
import { rotuloTempo } from "./periodo";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/* Valor completo (tooltip, tabela, Excel/PDF). */
export function formatarValor(valor: number | null | undefined, formato: FormatoValor): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return "—";
  switch (formato) {
    case "moeda":
      return moeda.format(valor);
    case "percentual":
      return `${decimal.format(valor)}%`;
    case "dias":
      return `${inteiro.format(valor)} ${Math.round(valor) === 1 ? "dia" : "dias"}`;
    case "horas":
      return `${decimal.format(Math.round(valor * 10) / 10)} h`;
    default:
      return Number.isInteger(valor) ? inteiro.format(valor) : decimal.format(valor);
  }
}

/* Valor curto para eixo e card ("R$ 1,2 mi", "R$ 350 mil", "12,4 mil"). */
export function formatarValorCurto(valor: number | null | undefined, formato: FormatoValor): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return "—";
  if (formato === "percentual" || formato === "dias") return formatarValor(valor, formato);
  if (formato === "horas") {
    const absolutoHoras = Math.abs(valor);
    if (absolutoHoras >= 1e4) return `${(valor / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil h`;
    return `${inteiro.format(valor)} h`;
  }

  const absoluto = Math.abs(valor);
  const prefixo = formato === "moeda" ? "R$ " : "";
  const umaCasa = (numero: number) => numero.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

  if (absoluto >= 1e9) return `${prefixo}${umaCasa(valor / 1e9)} bi`;
  if (absoluto >= 1e6) return `${prefixo}${umaCasa(valor / 1e6)} mi`;
  if (absoluto >= 1e4) return `${prefixo}${umaCasa(valor / 1e3)} mil`;
  return formato === "moeda" ? moeda.format(valor) : inteiro.format(valor);
}

/* "Vencido 31-60 dias" -> "31-60 dias"; "Vencido há mais de 1 ano" -> "+1 ano" (eixo do gráfico). */
function faixaCurta(rotulo: string): string {
  return rotulo
    .replace(/^vencido\s+(há\s+)?/i, "")
    .replace(/mais de\s+1\s+ano/i, "+1 ano");
}

/*
 * Rótulo de um valor de dimensão. curto = eixo de gráfico ("mar/26",
 * "31-60 dias"); completo = tabela, tooltip de tabela, Excel/PDF.
 */
export function rotuloDimensao(dimensao: string, valor: ValorDimensao | undefined, curto = true): string {
  if (!valor) return "—";
  if (DIMENSOES_TEMPO.has(dimensao)) return rotuloTempo(valor.codigo, curto);
  if (dimensao === "faixa" && curto) return faixaCurta(valor.rotulo);
  /* Idade da OP: "Mais de 90 dias" -> "+90 dias" no eixo. */
  if (dimensao === "faixa_idade" && curto) return valor.rotulo.replace(/^mais de\s+(\d+)\s+dias$/i, "+$1 dias");
  return valor.rotulo;
}

/*
 * "▲ 12,3% vs 2025" / "▼ 4,1% vs 2025". Indicador em percentual compara em
 * pontos percentuais ("+0,4 p.p."). null = sem comparação.
 */
export function textoComparacao(
  valor: number | null,
  anterior: number | null | undefined,
  ano: number | null | undefined,
  formato: FormatoValor
): string | null {
  if (anterior === undefined || valor === null) return null;
  const referencia = ano ? `vs ${ano}` : "vs ano anterior";
  if (anterior === null || anterior === 0) return `sem base de comparação ${referencia}`;

  const umaCasa = (numero: number) => Math.abs(numero).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  if (formato === "percentual") {
    const pontos = valor - anterior;
    if (Math.abs(pontos) < 0.05) return `= ${referencia}`;
    return `${pontos > 0 ? "▲ +" : "▼ −"}${umaCasa(pontos)} p.p. ${referencia}`;
  }

  const variacao = ((valor - anterior) / Math.abs(anterior)) * 100;
  if (Math.abs(variacao) < 0.05) return `= ${referencia}`;
  return `${variacao > 0 ? "▲" : "▼"} ${umaCasa(variacao)}% ${referencia}`;
}

export function textoMeta(atingido: number | null | undefined, meta: number | null): string {
  if (meta === null) return "sem meta cadastrada";
  if (atingido === null || atingido === undefined) return "da meta";
  return `${atingido.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% atingido`;
}

/* Corta texto comprido com reticências (o completo fica no tooltip/title). */
export function encurtar(texto: string, maximo: number): string {
  return texto.length > maximo ? `${texto.slice(0, Math.max(maximo - 1, 1))}…` : texto;
}

/*
 * Rótulo com código para cadastro de cliente/fornecedor/item ("1234 · NOME"),
 * útil na tabela e no Excel, onde o código ajuda a achar no ERP.
 */
export function rotuloComCodigo(valor: ValorDimensao | undefined): string {
  if (!valor) return "—";
  if (!valor.codigo || valor.codigo === valor.rotulo) return valor.rotulo;
  return `${valor.codigo} · ${valor.rotulo}`;
}

export interface PontoSerie {
  chave: string;
  rotulo: string;
  [serie: string]: string | number | null;
}

/*
 * Linhas com duas dimensões (ex.: mes x empresa) -> um ponto por valor da
 * primeira dimensão, com uma propriedade por valor da segunda (série).
 */
export function pivotar(
  linhas: LinhaDados[],
  dimensao: string,
  serie: string,
  metrica: string
): { pontos: PontoSerie[]; series: ValorDimensao[] } {
  const pontos = new Map<string, PontoSerie>();
  const series = new Map<string, ValorDimensao>();

  for (const linha of linhas) {
    const eixo = linha.dimensoes[dimensao];
    const valorSerie = linha.dimensoes[serie];
    if (!eixo || !valorSerie) continue;

    series.set(valorSerie.codigo, valorSerie);
    const ponto = pontos.get(eixo.codigo) ?? {
      chave: eixo.codigo,
      rotulo: rotuloDimensao(dimensao, eixo),
    };
    ponto[`s_${valorSerie.codigo}`] = (Number(ponto[`s_${valorSerie.codigo}`]) || 0) + (linha.metricas[metrica] ?? 0);
    pontos.set(eixo.codigo, ponto);
  }

  const listaPontos = [...pontos.values()];
  if (DIMENSOES_TEMPO.has(dimensao)) listaPontos.sort((a, b) => a.chave.localeCompare(b.chave));

  /* Séries na ordem do total, maior primeiro: a cor segue a série, não a posição no gráfico. */
  const totalSerie = (codigo: string) =>
    listaPontos.reduce((soma, ponto) => soma + (Number(ponto[`s_${codigo}`]) || 0), 0);
  const listaSeries = [...series.values()].sort(
    (a, b) => totalSerie(b.codigo) - totalSerie(a.codigo) || a.codigo.localeCompare(b.codigo)
  );

  return { pontos: listaPontos, series: listaSeries };
}
