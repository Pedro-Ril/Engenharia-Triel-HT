import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

import {
  COR_FUNDO_ALTERNADO,
  COR_PRIMARIA,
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
  fimUltimaTabela,
  limiteConteudoY,
  textoPdf,
} from "@/lib/pdf/padrao-portal";
import type { CabecalhoPdf } from "@/lib/pdf/padrao-portal";

import type { RelatorioBuscasTerminalFabrica } from "../types/adminPermissoes.types";

/*
 * Relatório gerencial das buscas do Terminal de Fábrica (PDF e Excel), no
 * padrão visual dos PDFs do portal (src/lib/pdf/padrao-portal.ts). Os
 * agrupamentos vêm prontos do banco, sobre todas as buscas do filtro:
 *  - PDF: filtros, resumo, por origem, por usuário, códigos mais buscados
 *    e códigos não encontrados (sem a lista busca a busca);
 *  - Excel: as mesmas visões em abas, mais buscas por dia e o detalhe.
 */

const MODULO = "Terminal de Fábrica";

/* Pares rótulo/valor dos filtros aplicados, para o relatório dizer o que foi exportado. */
export type FiltroAplicado = [string, string];

/* "TERMINALVE02 (172.21.2.217)", só o IP, ou "Sem IP registrado". */
export function rotuloOrigem(ip: string | null, terminalNome: string | null): string {
  if (!ip) return "Sem IP registrado";
  return terminalNome ? `${terminalNome} (${ip})` : ip;
}

function formatarDataHora(valorIso: string | null): string {
  if (!valorIso) return "—";
  return new Date(valorIso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function formatarDia(dia: string): string {
  return dia.split("-").reverse().join("/");
}

function percentual(parte: number, total: number): string {
  if (total === 0) return "0%";
  return `${((parte / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function comPercentual(parte: number, total: number): string {
  return `${parte} (${percentual(parte, total)})`;
}

function resumoDoRelatorio(relatorio: RelatorioBuscasTerminalFabrica): [string, string][] {
  const r = relatorio.resumo;
  return [
    ["Buscas", String(r.totalBuscas)],
    ["Encontradas", comPercentual(r.encontrados, r.totalBuscas)],
    ["Não encontradas", comPercentual(r.naoEncontrados, r.totalBuscas)],
    ["Códigos diferentes", String(r.codigosDistintos)],
    ["Usuários identificados", String(r.usuariosIdentificados)],
    ["Buscas anônimas", comPercentual(r.buscasAnonimas, r.totalBuscas)],
    ["Origens", String(r.origens)],
    [
      "Período das buscas",
      r.primeiraBusca ? `${formatarDataHora(r.primeiraBusca)} a ${formatarDataHora(r.ultimaBusca)}` : "—",
    ],
  ];
}

function filtrosOuTodos(filtros: FiltroAplicado[]): FiltroAplicado[] {
  return filtros.length > 0 ? filtros : [["Filtros", "Nenhum (todas as buscas)"]];
}

function nomeArquivo(extensao: string): string {
  const hoje = new Date();
  const data = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  return `terminal-fabrica-buscas-${data}.${extensao}`;
}

/* ----------------------------------------------------------------------- PDF */

/* Garante espaço para um título de seção + começo da tabela; senão abre página nova. */
function proximaSecaoY(doc: jsPDF, redesenharFaixa: () => void): number {
  let cursorY = fimUltimaTabela(doc) + 12;
  if (cursorY > limiteConteudoY(doc) - 30) {
    doc.addPage();
    redesenharFaixa();
    cursorY = TOPO_CONTEUDO;
  }
  return cursorY;
}

function tabelaChaveValor(doc: jsPDF, linhas: [string, string][], startY: number, redesenharFaixa: () => void) {
  autoTable(doc, {
    startY,
    margin: { top: MARGEM_TOPO_TABELA, left: MARGEM, right: MARGEM },
    tableWidth: 150,
    body: linhas.map(([rotulo, valor]) => [rotulo, textoPdf(valor)]),
    styles: { ...ESTILO_TABELA, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: "bold", textColor: COR_PRIMARIA },
      1: { cellWidth: "auto" },
    },
    alternateRowStyles: { fillColor: COR_FUNDO_ALTERNADO },
    didDrawPage: redesenharFaixa,
  });
}

/* Tabela de agrupamento: primeira coluna larga, números à direita, "Não encontradas" em vermelho quando > 0. */
function tabelaAgrupada(
  doc: jsPDF,
  titulo: string,
  cabecalho: string[],
  linhas: string[][],
  opcoes: { redesenharFaixa: () => void; colunaNaoEncontradas?: number; vazio: string }
) {
  const cursorY = proximaSecaoY(doc, opcoes.redesenharFaixa);
  desenharTituloSecao(doc, titulo, cursorY);

  const ultima = cabecalho.length - 1;
  const columnStyles: Record<number, { cellWidth?: number | "auto"; halign?: "right" | "left" }> = {
    0: { cellWidth: "auto" },
  };
  for (let i = 1; i < ultima; i += 1) columnStyles[i] = { cellWidth: 26, halign: "right" };
  columnStyles[ultima] = { cellWidth: 32 };

  autoTable(doc, {
    startY: cursorY + 4,
    margin: { top: MARGEM_TOPO_TABELA, left: MARGEM, right: MARGEM },
    head: [cabecalho],
    body:
      linhas.length > 0
        ? linhas.map((linha) => linha.map(textoPdf))
        : [[opcoes.vazio, ...Array.from({ length: ultima }, () => "")]],
    styles: { ...ESTILO_TABELA, fontSize: 8.5 },
    headStyles: ESTILO_CABECALHO_TABELA,
    columnStyles,
    alternateRowStyles: { fillColor: COR_FUNDO_ALTERNADO },
    didParseCell: (dados) => {
      if (dados.section === "head" && dados.column.index > 0 && dados.column.index < ultima) {
        dados.cell.styles.halign = "right";
      }
      if (dados.section !== "body" || linhas.length === 0) return;
      if (dados.column.index === ultima) dados.cell.styles.textColor = COR_TEXTO_SUAVE;
      if (
        opcoes.colunaNaoEncontradas !== undefined &&
        dados.column.index === opcoes.colunaNaoEncontradas &&
        String(dados.cell.raw) !== "0"
      ) {
        dados.cell.styles.textColor = CORES_VARIANTE_PDF.danger.cor;
        dados.cell.styles.fontStyle = "bold";
      }
    },
    didDrawPage: opcoes.redesenharFaixa,
  });
}

export function exportarBuscasPdf(relatorio: RelatorioBuscasTerminalFabrica, filtros: FiltroAplicado[]): void {
  const doc = new jsPDF("p", "mm", "a4");
  const geradoEm = new Date();
  const total = relatorio.resumo.totalBuscas;
  const cabecalho: CabecalhoPdf = {
    modulo: MODULO,
    titulo: "Relatório de Buscas",
    chip: `${total} ${total === 1 ? "busca" : "buscas"}`,
  };
  const redesenharFaixa = () => desenharFaixa(doc, cabecalho);

  redesenharFaixa();
  desenharTituloSecao(doc, "Filtros", TOPO_CONTEUDO);
  tabelaChaveValor(doc, filtrosOuTodos(filtros), TOPO_CONTEUDO + 4, redesenharFaixa);

  const cursorY = proximaSecaoY(doc, redesenharFaixa);
  desenharTituloSecao(doc, "Resumo", cursorY);
  tabelaChaveValor(doc, resumoDoRelatorio(relatorio), cursorY + 4, redesenharFaixa);

  tabelaAgrupada(
    doc,
    "Por origem",
    ["Origem", "Buscas", "%", "Não encontr.", "Última busca"],
    relatorio.porOrigem.map((o) => [
      rotuloOrigem(o.ip, o.terminalNome),
      String(o.buscas),
      percentual(o.buscas, total),
      String(o.naoEncontrados),
      formatarDataHora(o.ultimaBusca),
    ]),
    { redesenharFaixa, colunaNaoEncontradas: 3, vazio: "Nenhuma busca com estes filtros." }
  );

  tabelaAgrupada(
    doc,
    "Por usuário",
    ["Usuário", "Buscas", "%", "Não encontr.", "Última busca"],
    relatorio.porUsuario.map((u) => [
      u.nome ?? "Anônimo (sem login no terminal)",
      String(u.buscas),
      percentual(u.buscas, total),
      String(u.naoEncontrados),
      formatarDataHora(u.ultimaBusca),
    ]),
    { redesenharFaixa, colunaNaoEncontradas: 3, vazio: "Nenhuma busca com estes filtros." }
  );

  tabelaAgrupada(
    doc,
    `Códigos mais buscados (top ${relatorio.maisBuscados.length || 20})`,
    ["Código", "Buscas", "Não encontr.", "Última busca"],
    relatorio.maisBuscados.map((c) => [
      c.codigo,
      String(c.buscas),
      String(c.naoEncontrados),
      formatarDataHora(c.ultimaBusca),
    ]),
    { redesenharFaixa, colunaNaoEncontradas: 2, vazio: "Nenhuma busca com estes filtros." }
  );

  tabelaAgrupada(
    doc,
    `Códigos não encontrados (${relatorio.codigosNaoEncontrados.length})`,
    ["Código", "Vezes", "Última busca"],
    relatorio.codigosNaoEncontrados.map((c) => [c.codigo, String(c.buscas), formatarDataHora(c.ultimaBusca)]),
    { redesenharFaixa, vazio: "Todos os códigos buscados foram encontrados." }
  );

  desenharRodapes(doc, MODULO, geradoEm);
  doc.save(nomeArquivo("pdf"));
}

/* --------------------------------------------------------------------- Excel */

function aba(linhas: (string | number)[][], larguras: number[]): XLSX.WorkSheet {
  const planilha = XLSX.utils.aoa_to_sheet(linhas);
  planilha["!cols"] = larguras.map((wch) => ({ wch }));
  return planilha;
}

export function exportarBuscasExcel(relatorio: RelatorioBuscasTerminalFabrica, filtros: FiltroAplicado[]): void {
  const total = relatorio.resumo.totalBuscas;
  const pasta = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [["Filtro", "Valor"], ...filtrosOuTodos(filtros), [], ["Indicador", "Valor"], ...resumoDoRelatorio(relatorio)],
      [24, 60]
    ),
    "Resumo"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Origem", "Terminal", "IP", "Buscas", "% do total", "Não encontradas", "Última busca"],
        ...relatorio.porOrigem.map((o) => [
          rotuloOrigem(o.ip, o.terminalNome),
          o.terminalNome ?? "",
          o.ip ?? "",
          o.buscas,
          percentual(o.buscas, total),
          o.naoEncontrados,
          formatarDataHora(o.ultimaBusca),
        ]),
      ],
      [32, 18, 16, 9, 11, 15, 18]
    ),
    "Por origem"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Usuário", "Buscas", "% do total", "Não encontradas", "Última busca"],
        ...relatorio.porUsuario.map((u) => [
          u.nome ?? "Anônimo",
          u.buscas,
          percentual(u.buscas, total),
          u.naoEncontrados,
          formatarDataHora(u.ultimaBusca),
        ]),
      ],
      [36, 9, 11, 15, 18]
    ),
    "Por usuário"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Dia", "Buscas", "Não encontradas"],
        ...relatorio.porDia.map((d) => [formatarDia(d.dia), d.buscas, d.naoEncontrados]),
      ],
      [12, 9, 15]
    ),
    "Por dia"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Código", "Buscas", "Não encontradas", "Última busca"],
        ...relatorio.maisBuscados.map((c) => [c.codigo, c.buscas, c.naoEncontrados, formatarDataHora(c.ultimaBusca)]),
      ],
      [20, 9, 15, 18]
    ),
    "Mais buscados"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Código", "Vezes", "Última busca"],
        ...relatorio.codigosNaoEncontrados.map((c) => [c.codigo, c.buscas, formatarDataHora(c.ultimaBusca)]),
      ],
      [20, 8, 18]
    ),
    "Não encontrados"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Data", "Código", "Resultado", "Usuário", "Origem", "Terminal", "IP"],
        ...relatorio.detalhe.map((b) => [
          formatarDataHora(b.buscadoEm),
          b.codigoBuscado,
          b.encontrado ? "Encontrado" : "Não encontrado",
          b.usuarioNome ?? "Anônimo",
          rotuloOrigem(b.ipOrigem, b.terminalNome),
          b.terminalNome ?? "",
          b.ipOrigem ?? "",
        ]),
      ],
      [18, 16, 15, 32, 32, 18, 16]
    ),
    "Buscas"
  );

  XLSX.writeFile(pasta, nomeArquivo("xlsx"));
}
