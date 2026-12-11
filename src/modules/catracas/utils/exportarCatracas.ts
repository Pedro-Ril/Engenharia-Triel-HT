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
  nomeArquivoSeguro,
  textoPdf,
} from "@/lib/pdf/padrao-portal";
import type { CabecalhoPdf } from "@/lib/pdf/padrao-portal";

import { CATEGORIAS_EVENTO, categoriaEvento } from "../components/categorias-evento";
import type { Catraca, Passagem, PessoaCatraca } from "../types/catracas.types";

/*
 * Relatórios das catracas (PDF e Excel, gerados no navegador), no padrão
 * visual dos PDFs do portal (src/lib/pdf/padrao-portal.ts):
 *  - passagens: com os filtros aplicados na tela, resumo por evento e a
 *    lista (o Excel traz também código do evento e empresa/código à parte);
 *  - colaboradores sincronizados: quem o portal colocou em uma catraca,
 *    com resumo por empresa e quantidade de digitais.
 */

const MODULO = "Catracas";

/* Pares rótulo/valor dos filtros aplicados, para o relatório dizer o que foi exportado. */
export type FiltroAplicado = [string, string];

function hojeArquivo(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
}

/* "2026-12-11T14:51:00" (hora local da catraca) -> "11/12/2026 14:51". */
function formatarDataHoraLocal(valor: string): string {
  const [data, hora = ""] = valor.split("T");
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano} ${hora.slice(0, 5)}`.trim();
}

function formatarIso(valor: string | null): string {
  if (!valor) return "—";
  return new Date(valor).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function codigoEvento(tipo: number): string {
  return String(tipo).padStart(3, "0");
}

function descricaoEvento(passagem: Passagem): string {
  return passagem.eventoDescricao ?? `Sem descrição (código ${codigoEvento(passagem.tipo)})`;
}

function empresaCodigo(codEmpresa: string | null, codFuncionario: number | null): string {
  return codEmpresa ? `${codEmpresa} / ${codFuncionario ?? ""}` : "—";
}

function filtrosOuTodos(filtros: FiltroAplicado[]): FiltroAplicado[] {
  return filtros.length > 0 ? filtros : [["Filtros", "Nenhum (todas as passagens)"]];
}

function resumoPassagens(passagens: Passagem[], total: number, truncado: boolean): FiltroAplicado[] {
  const linhas: FiltroAplicado[] = [["Passagens", truncado ? `${total} (relatório com as ${passagens.length} mais recentes)` : String(total)]];

  for (const categoria of CATEGORIAS_EVENTO) {
    const quantidade = passagens.filter((passagem) => passagem.eventoCategoria === categoria.valor).length;
    if (quantidade > 0) linhas.push([categoria.label, String(quantidade)]);
  }
  const semDescricao = passagens.filter((passagem) => !passagem.eventoCategoria).length;
  if (semDescricao > 0) linhas.push(["Sem descrição", String(semDescricao)]);

  const pessoas = new Set(passagens.filter((passagem) => passagem.nome).map((passagem) => `${passagem.codEmpresa}-${passagem.codFuncionario}`));
  linhas.push(["Pessoas diferentes", String(pessoas.size)]);
  const naoEnviados = passagens.filter((passagem) => !passagem.nome).length;
  if (naoEnviados > 0) linhas.push(["Crachás não enviados pelo portal", String(naoEnviados)]);

  if (passagens.length > 0) {
    linhas.push([
      "Período",
      `${formatarDataHoraLocal(passagens[passagens.length - 1].dataHora)} a ${formatarDataHoraLocal(passagens[0].dataHora)}`,
    ]);
  }
  return linhas;
}

function filtrosPessoas(filtros: FiltroAplicado[]): FiltroAplicado[] {
  return filtros.length > 0 ? filtros.map(([rotulo, valor]) => [`Filtro: ${rotulo}`, valor]) : [["Filtros", "Nenhum (todos)"]];
}

function resumoPessoas(pessoas: PessoaCatraca[], nomeEmpresa: (codigo: string) => string): FiltroAplicado[] {
  const linhas: FiltroAplicado[] = [
    ["Colaboradores", String(pessoas.length)],
    ["Com digital", String(pessoas.filter((pessoa) => pessoa.qtdDigitais > 0).length)],
    ["Só crachá", String(pessoas.filter((pessoa) => pessoa.qtdDigitais === 0).length)],
  ];
  const porEmpresa = new Map<string, number>();
  for (const pessoa of pessoas) porEmpresa.set(pessoa.codEmpresa, (porEmpresa.get(pessoa.codEmpresa) ?? 0) + 1);
  for (const [codigo, quantidade] of [...porEmpresa.entries()].sort()) {
    linhas.push([`Empresa ${codigo}`, `${nomeEmpresa(codigo)}: ${quantidade}`]);
  }
  return linhas;
}

/* ----------------------------------------------------------------------- PDF */

function tabelaChaveValor(doc: jsPDF, linhas: FiltroAplicado[], startY: number, redesenharFaixa: () => void) {
  autoTable(doc, {
    startY,
    margin: { top: MARGEM_TOPO_TABELA, left: MARGEM, right: MARGEM },
    tableWidth: 150,
    body: linhas.map(([rotulo, valor]) => [textoPdf(rotulo), textoPdf(valor)]),
    styles: { ...ESTILO_TABELA, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 58, fontStyle: "bold", textColor: COR_PRIMARIA },
      1: { cellWidth: "auto" },
    },
    alternateRowStyles: { fillColor: COR_FUNDO_ALTERNADO },
    didDrawPage: redesenharFaixa,
  });
}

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

export function exportarPassagensPdf(
  passagens: Passagem[],
  filtros: FiltroAplicado[],
  total: number,
  truncado: boolean
): void {
  const doc = new jsPDF("p", "mm", "a4");
  const geradoEm = new Date();
  const cabecalho: CabecalhoPdf = {
    modulo: MODULO,
    titulo: "Relatório de Passagens",
    chip: `${total} ${total === 1 ? "passagem" : "passagens"}`,
  };
  const redesenharFaixa = () => desenharFaixa(doc, cabecalho);

  redesenharFaixa();
  desenharTituloSecao(doc, "Filtros", TOPO_CONTEUDO);
  tabelaChaveValor(doc, filtrosOuTodos(filtros), TOPO_CONTEUDO + 4, redesenharFaixa);

  let cursorY = proximaSecaoY(doc, redesenharFaixa);
  desenharTituloSecao(doc, "Resumo", cursorY);
  tabelaChaveValor(doc, resumoPassagens(passagens, total, truncado), cursorY + 4, redesenharFaixa);

  cursorY = proximaSecaoY(doc, redesenharFaixa);
  desenharTituloSecao(doc, "Passagens", cursorY);
  autoTable(doc, {
    startY: cursorY + 4,
    margin: { top: MARGEM_TOPO_TABELA, left: MARGEM, right: MARGEM },
    head: [["Data e hora", "Nome", "Empresa / cód.", "Crachá", "Catraca", "Evento"]],
    body:
      passagens.length > 0
        ? passagens.map((passagem) => [
            formatarDataHoraLocal(passagem.dataHora),
            textoPdf(passagem.nome ?? "Não enviado pelo portal"),
            empresaCodigo(passagem.codEmpresa, passagem.codFuncionario),
            passagem.cartao,
            textoPdf(passagem.catracaNome),
            textoPdf(descricaoEvento(passagem)),
          ])
        : [["Nenhuma passagem com estes filtros.", "", "", "", "", ""]],
    styles: { ...ESTILO_TABELA, fontSize: 8 },
    headStyles: ESTILO_CABECALHO_TABELA,
    columnStyles: {
      0: { cellWidth: 27 },
      1: { cellWidth: "auto" },
      2: { cellWidth: 24 },
      3: { cellWidth: 20 },
      4: { cellWidth: 28 },
      5: { cellWidth: 38 },
    },
    alternateRowStyles: { fillColor: COR_FUNDO_ALTERNADO },
    didParseCell: (dados) => {
      if (dados.section !== "body" || passagens.length === 0) return;
      const passagem = passagens[dados.row.index];
      if (dados.column.index === 1 && !passagem.nome) dados.cell.styles.textColor = COR_TEXTO_SUAVE;
      if (dados.column.index === 5) {
        const categoria = categoriaEvento(passagem.eventoCategoria);
        const variante = categoria ? categoria.variant : "warning";
        if (variante !== "neutral") dados.cell.styles.textColor = CORES_VARIANTE_PDF[variante].cor;
      }
    },
    didDrawPage: redesenharFaixa,
  });

  desenharRodapes(doc, MODULO, geradoEm);
  doc.save(`catracas-passagens-${hojeArquivo()}.pdf`);
}

export function exportarPessoasPdf(
  catraca: Catraca,
  pessoas: PessoaCatraca[],
  nomeEmpresa: (codigo: string) => string,
  filtros: FiltroAplicado[]
): void {
  const doc = new jsPDF("p", "mm", "a4");
  const geradoEm = new Date();
  const cabecalho: CabecalhoPdf = {
    modulo: MODULO,
    titulo: `Colaboradores em ${catraca.nome}`,
    chip: `${pessoas.length} ${pessoas.length === 1 ? "pessoa" : "pessoas"}`,
  };
  const redesenharFaixa = () => desenharFaixa(doc, cabecalho);

  redesenharFaixa();
  desenharTituloSecao(doc, "Resumo", TOPO_CONTEUDO);
  tabelaChaveValor(
    doc,
    [
      ["Catraca", `${catraca.nome} (${catraca.host})`],
      ["Última sincronização", formatarIso(catraca.ultimaSincronizacaoEm)],
      ...filtrosPessoas(filtros),
      ...resumoPessoas(pessoas, nomeEmpresa),
    ],
    TOPO_CONTEUDO + 4,
    redesenharFaixa
  );

  const cursorY = proximaSecaoY(doc, redesenharFaixa);
  desenharTituloSecao(doc, "Colaboradores sincronizados", cursorY);
  autoTable(doc, {
    startY: cursorY + 4,
    margin: { top: MARGEM_TOPO_TABELA, left: MARGEM, right: MARGEM },
    head: [["Nome", "Empresa / cód.", "Crachá", "Digitais", "Enviado em"]],
    body:
      pessoas.length > 0
        ? pessoas.map((pessoa) => [
            textoPdf(pessoa.nome),
            empresaCodigo(pessoa.codEmpresa, pessoa.codFuncionario),
            pessoa.cartao,
            String(pessoa.qtdDigitais),
            formatarIso(pessoa.sincronizadoEm),
          ])
        : [["Nenhum colaborador enviado ainda.", "", "", "", ""]],
    styles: { ...ESTILO_TABELA, fontSize: 8.5 },
    headStyles: ESTILO_CABECALHO_TABELA,
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { cellWidth: 26 },
      2: { cellWidth: 22 },
      3: { cellWidth: 16, halign: "center" },
      4: { cellWidth: 30 },
    },
    alternateRowStyles: { fillColor: COR_FUNDO_ALTERNADO },
    didParseCell: (dados) => {
      if (dados.section === "head" && dados.column.index === 3) dados.cell.styles.halign = "center";
      if (dados.section === "body" && pessoas.length > 0 && dados.column.index === 3 && pessoas[dados.row.index].qtdDigitais === 0) {
        dados.cell.styles.textColor = COR_TEXTO_SUAVE;
      }
    },
    didDrawPage: redesenharFaixa,
  });

  desenharRodapes(doc, MODULO, geradoEm);
  doc.save(`catracas-colaboradores-${nomeArquivoSeguro(catraca.nome)}-${hojeArquivo()}.pdf`);
}

/* --------------------------------------------------------------------- Excel */

function aba(linhas: (string | number)[][], larguras: number[]): XLSX.WorkSheet {
  const planilha = XLSX.utils.aoa_to_sheet(linhas);
  planilha["!cols"] = larguras.map((wch) => ({ wch }));
  return planilha;
}

export function exportarPassagensExcel(
  passagens: Passagem[],
  filtros: FiltroAplicado[],
  total: number,
  truncado: boolean
): void {
  const pasta = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [["Filtro", "Valor"], ...filtrosOuTodos(filtros), [], ["Indicador", "Valor"], ...resumoPassagens(passagens, total, truncado)],
      [30, 60]
    ),
    "Resumo"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Data e hora", "Nome", "Empresa", "Código do funcionário", "Crachá", "Catraca", "Evento", "Categoria", "Código do evento"],
        ...passagens.map((passagem) => [
          formatarDataHoraLocal(passagem.dataHora),
          passagem.nome ?? "Não enviado pelo portal",
          passagem.codEmpresa ?? "",
          passagem.codFuncionario ?? "",
          passagem.cartao,
          passagem.catracaNome,
          descricaoEvento(passagem),
          categoriaEvento(passagem.eventoCategoria)?.label ?? "Sem descrição",
          codigoEvento(passagem.tipo),
        ]),
      ],
      [17, 36, 9, 12, 12, 22, 34, 13, 9]
    ),
    "Passagens"
  );

  XLSX.writeFile(pasta, `catracas-passagens-${hojeArquivo()}.xlsx`);
}

export function exportarPessoasExcel(
  catraca: Catraca,
  pessoas: PessoaCatraca[],
  nomeEmpresa: (codigo: string) => string,
  filtros: FiltroAplicado[]
): void {
  const pasta = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Indicador", "Valor"],
        ["Catraca", `${catraca.nome} (${catraca.host})`],
        ["Última sincronização", formatarIso(catraca.ultimaSincronizacaoEm)],
        ...filtrosPessoas(filtros),
        ...resumoPessoas(pessoas, nomeEmpresa),
      ],
      [24, 50]
    ),
    "Resumo"
  );

  XLSX.utils.book_append_sheet(
    pasta,
    aba(
      [
        ["Nome", "Empresa", "Nome da empresa", "Código do funcionário", "Crachá", "Digitais", "Enviado em"],
        ...pessoas.map((pessoa) => [
          pessoa.nome,
          pessoa.codEmpresa,
          nomeEmpresa(pessoa.codEmpresa),
          pessoa.codFuncionario,
          pessoa.cartao,
          pessoa.qtdDigitais,
          formatarIso(pessoa.sincronizadoEm),
        ]),
      ],
      [36, 9, 22, 12, 12, 9, 17]
    ),
    "Colaboradores"
  );

  XLSX.writeFile(pasta, `catracas-colaboradores-${nomeArquivoSeguro(catraca.nome)}-${hojeArquivo()}.xlsx`);
}
