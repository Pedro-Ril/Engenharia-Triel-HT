"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, FileSearch, FileSpreadsheet, RefreshCw, Search } from "lucide-react";
import * as XLSX from "xlsx";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { nomeArquivoSeguro } from "@/lib/pdf/padrao-portal";

import { buscarDetalheWidget, registrarExportacaoPainel } from "../services/paineis-bi.service";
import type {
  ColunaDetalhe,
  FiltrosPainel,
  ResultadoDetalhe,
  ValorCelulaDetalhe,
  ValorDimensao,
} from "../types/paineis-bi.types";
import { formatarValor, formatarValorCurto } from "../utils/formatar";
import { dataBr, dataIso } from "../utils/periodo";
import styles from "./PainelBi.module.css";

export interface AlvoDetalhe {
  widgetId: string;
  widgetTitulo: string;
  dimensao: string;
  rotuloDimensao: string;
  valor: ValorDimensao;
}

interface DetalheDocumentosBiProps {
  painelChave: string;
  painelTitulo: string;
  alvo: AlvoDetalhe | null;
  filtros: FiltrosPainel | null;
  /* Texto dos filtros aplicados (para o Excel e o registro de exportação). */
  descricaoFiltros: string;
  /* Período em texto curto ("01/01/2026 a 31/12/2026", "Tudo em aberto"). */
  periodoTexto: string;
  onClose: () => void;
}

/* Totais que o ERP manda junto com a lista (métricas do agregado do mesmo recorte). */
const ROTULOS_TOTAIS: Record<string, { rotulo: string; formato: "moeda" | "numero" }> = {
  valor: { rotulo: "Valor total", formato: "moeda" },
  saldo: { rotulo: "Saldo", formato: "moeda" },
  vencido: { rotulo: "Vencido", formato: "moeda" },
  valorAtrasado: { rotulo: "Atrasado", formato: "moeda" },
  valorPendente: { rotulo: "A faturar", formato: "moeda" },
};

/*
 * Colunas que viram uma só na tela: "75928 / 55" (nota e série),
 * "76790-1" (título e parcela). No Excel continuam separadas.
 */
const PARES: { principal: string; secundaria: string; separador: string }[] = [
  { principal: "nota", secundaria: "serie", separador: " / " },
  { principal: "titulo", secundaria: "parcela", separador: "-" },
];

/* Identificadores do documento: primeiro na tabela. */
const IDENTIFICADORES = new Set(["nota", "pedido", "titulo"]);

type Ordem = { coluna: string; direcao: "asc" | "desc" } | null;

function textoCelula(coluna: ColunaDetalhe, valor: ValorCelulaDetalhe): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  switch (coluna.tipo) {
    case "data":
      return typeof valor === "string" && /^\d{4}-\d{2}-\d{2}/.test(valor) ? dataBr(valor.slice(0, 10)) : String(valor);
    case "moeda":
      return formatarValor(Number(valor), "moeda");
    case "numero":
      return formatarValor(Number(valor), "numero");
    case "booleano":
      return valor ? "Sim" : "Não";
    case "cadastro":
      return typeof valor === "object" ? (valor as ValorDimensao).rotulo : String(valor);
    default:
      return String(valor);
  }
}

/* Valor para ordenar: número como número, data ISO e texto como texto. */
function chaveOrdenacao(coluna: ColunaDetalhe, valor: ValorCelulaDetalhe): number | string {
  if (valor === null || valor === undefined) return coluna.tipo === "moeda" || coluna.tipo === "numero" ? -Infinity : "";
  if (coluna.tipo === "moeda" || coluna.tipo === "numero") return Number(valor);
  if (coluna.tipo === "booleano") return valor ? 1 : 0;
  if (coluna.tipo === "cadastro" && typeof valor === "object") return (valor as ValorDimensao).rotulo;
  /* Número de documento vem como texto ("77691"): ordena como número quando for. */
  if (typeof valor === "string" && /^\d+$/.test(valor)) return Number(valor);
  return String(valor);
}

/* Valor para o Excel: número como número, data como dd/mm/aaaa, cadastro "código - nome". */
function valorExcel(coluna: ColunaDetalhe, valor: ValorCelulaDetalhe): string | number | null {
  if (valor === null || valor === undefined) return null;
  if (coluna.tipo === "moeda" || coluna.tipo === "numero") return Number(valor);
  if (coluna.tipo === "cadastro" && typeof valor === "object") {
    const cadastro = valor as ValorDimensao;
    return cadastro.codigo && cadastro.codigo !== cadastro.rotulo ? `${cadastro.codigo} - ${cadastro.rotulo}` : cadastro.rotulo;
  }
  return textoCelula(coluna, valor);
}

const ehNumerica = (coluna: ColunaDetalhe) => coluna.tipo === "moeda" || coluna.tipo === "numero";

/* Texto da célula na tela, já com a coluna juntada ("75928 / 55"). */
function textoDaColuna(coluna: ColunaDetalhe, linha: Record<string, ValorCelulaDetalhe>): string {
  const par = PARES.find((item) => item.principal === coluna.id);
  const principal = textoCelula(coluna, linha[coluna.id]);
  const secundario = par ? linha[par.secundaria] : null;
  return par && secundario ? `${principal}${par.separador}${secundario}` : principal;
}

/*
 * Gaveta com os documentos (notas, pedidos, títulos) de uma linha de
 * ranking, com os mesmos filtros do painel. A soma bate com o agregado.
 *
 * Layout: resumo (totais + o que é igual em todas as linhas) em cima,
 * tabela com o que muda de linha para linha (documento, data, valor
 * primeiro), busca e ordenação por coluna.
 */
export function DetalheDocumentosBi({
  painelChave,
  painelTitulo,
  alvo,
  filtros,
  descricaoFiltros,
  periodoTexto,
  onClose,
}: DetalheDocumentosBiProps) {
  const [estado, setEstado] = useState<{ chave: string; dados: ResultadoDetalhe | null; erro: string | null } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>(null);

  const chave = alvo && filtros ? JSON.stringify({ alvo, filtros, tentativa }) : null;

  useEffect(() => {
    if (!alvo || !filtros || !chave) return;
    let cancelado = false;
    buscarDetalheWidget(painelChave, alvo.widgetId, filtros, alvo.dimensao, alvo.valor.codigo)
      .then((resposta) => {
        if (cancelado) return;
        setEstado({
          chave,
          dados: resposta.ok ? (resposta.data ?? null) : null,
          erro: resposta.ok ? null : (resposta.message ?? "Não foi possível carregar os documentos."),
        });
      })
      .catch(() => {
        if (!cancelado) setEstado({ chave, dados: null, erro: "Sem conexão com o portal. Tente de novo." });
      });
    return () => {
      cancelado = true;
    };
  }, [painelChave, alvo, filtros, chave]);

  const carregando = !estado || estado.chave !== chave;
  const dados = carregando ? null : estado.dados;
  const erro = carregando ? null : estado.erro;

  /*
   * Arrumação das colunas para a tela:
   *  - a do próprio recorte (Cliente, numa lista de um cliente) some;
   *  - colunas com o MESMO valor em todas as linhas viram etiquetas no resumo;
   *  - nota+série e título+parcela viram uma coluna só;
   *  - ordem: documento, datas, valores, depois o resto.
   */
  const layout = useMemo(() => {
    if (!dados || !alvo) return null;
    const linhas = dados.linhas;
    const juntadas = new Set(PARES.filter((par) => dados.colunas.some((c) => c.id === par.principal)).map((par) => par.secundaria));
    const visiveis = dados.colunas.filter((coluna) => coluna.id !== alvo.dimensao && !juntadas.has(coluna.id));

    /* Lista cortada (possuiMais): "igual nas 500 primeiras" não garante igual no todo -- não vira etiqueta. */
    const constante = (coluna: ColunaDetalhe) =>
      !dados.possuiMais &&
      linhas.length > 1 &&
      !IDENTIFICADORES.has(coluna.id) &&
      (coluna.tipo === "cadastro" || coluna.tipo === "texto") &&
      linhas.every((linha) => textoCelula(coluna, linha[coluna.id]) === textoCelula(coluna, linhas[0][coluna.id]));

    const etiquetas = visiveis
      .filter(constante)
      .map((coluna) => ({ rotulo: coluna.descricao, valor: textoCelula(coluna, linhas[0][coluna.id]) }))
      .filter((etiqueta) => etiqueta.valor !== "—");

    const peso = (coluna: ColunaDetalhe) =>
      IDENTIFICADORES.has(coluna.id) ? 0 : coluna.tipo === "data" ? 1 : ehNumerica(coluna) || coluna.tipo === "booleano" ? 2 : 3;
    const colunas = visiveis
      .filter((coluna) => !constante(coluna))
      .map((coluna, indice) => ({ coluna, indice }))
      .sort((a, b) => peso(a.coluna) - peso(b.coluna) || a.indice - b.indice)
      .map(({ coluna }) => coluna);

    return { colunas, etiquetas };
  }, [dados, alvo]);

  const linhasVisiveis = useMemo(() => {
    if (!dados || !layout) return [];
    const termo = busca.trim().toLowerCase();
    let linhas = dados.linhas;
    if (termo) {
      linhas = linhas.filter((linha) =>
        layout.colunas.some((coluna) => textoDaColuna(coluna, linha).toLowerCase().includes(termo))
      );
    }
    if (ordem) {
      const coluna = layout.colunas.find((item) => item.id === ordem.coluna);
      if (coluna) {
        const fator = ordem.direcao === "asc" ? 1 : -1;
        linhas = [...linhas].sort((a, b) => {
          const x = chaveOrdenacao(coluna, a[coluna.id]);
          const y = chaveOrdenacao(coluna, b[coluna.id]);
          return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR")) * fator;
        });
      }
    }
    return linhas;
  }, [dados, layout, busca, ordem]);

  function alternarOrdem(coluna: ColunaDetalhe) {
    setOrdem((atual) => {
      /* Primeiro clique: número e data do maior para o menor; texto de A a Z. */
      const inicial = ehNumerica(coluna) || coluna.tipo === "data" ? "desc" : "asc";
      if (!atual || atual.coluna !== coluna.id) return { coluna: coluna.id, direcao: inicial };
      if (atual.direcao === inicial) return { coluna: coluna.id, direcao: inicial === "asc" ? "desc" : "asc" };
      return null;
    });
  }

  function fechar() {
    setBusca("");
    setOrdem(null);
    onClose();
  }

  function exportarExcel() {
    if (!dados || !alvo) return;
    const linhas = [
      [`${painelTitulo} · ${alvo.widgetTitulo}`],
      [`${alvo.rotuloDimensao}: ${alvo.valor.codigo} - ${alvo.valor.rotulo}`],
      [descricaoFiltros],
      [],
      dados.colunas.map((coluna) => coluna.descricao),
      ...dados.linhas.map((linha) => dados.colunas.map((coluna) => valorExcel(coluna, linha[coluna.id]))),
    ];
    if (dados.possuiMais) linhas.push([], [`Primeiros ${dados.linhas.length} documentos; há mais -- refine os filtros.`]);

    const planilha = XLSX.utils.aoa_to_sheet(linhas);
    planilha["!cols"] = dados.colunas.map((coluna) => ({ wch: coluna.tipo === "cadastro" ? 40 : coluna.tipo === "texto" ? 14 : 16 }));
    dados.colunas.forEach((coluna, indice) => {
      if (!ehNumerica(coluna)) return;
      for (let linha = 5; linha < 5 + dados.linhas.length; linha += 1) {
        const celula = planilha[XLSX.utils.encode_cell({ r: linha, c: indice })];
        if (celula && typeof celula.v === "number") celula.z = coluna.tipo === "moeda" ? '"R$" #,##0.00' : "#,##0";
      }
    });

    const pasta = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(pasta, planilha, "Documentos");
    XLSX.writeFile(pasta, `documentos-${nomeArquivoSeguro(alvo.valor.rotulo).slice(0, 40)}-${dataIso(new Date())}.xlsx`);
    void registrarExportacaoPainel(
      painelChave,
      "excel",
      `Documentos de ${alvo.rotuloDimensao} ${alvo.valor.codigo} (${alvo.widgetTitulo}) · ${descricaoFiltros}`
    );
  }

  /* Cards do resumo: os totais de valor do ERP + quantidade + média por documento. */
  const resumo = useMemo(() => {
    if (!dados) return [];
    const cards: { rotulo: string; valor: string; completo: string }[] = [];
    const valores = Object.entries(dados.totais).filter(([chaveTotal, valor]) => ROTULOS_TOTAIS[chaveTotal] && valor !== null);
    for (const [chaveTotal, valor] of valores.slice(0, 2)) {
      cards.push({
        rotulo: ROTULOS_TOTAIS[chaveTotal].rotulo,
        valor: formatarValorCurto(valor, "moeda"),
        completo: formatarValor(valor, "moeda"),
      });
    }
    cards.push({
      rotulo: "Documentos",
      valor: dados.possuiMais ? `${dados.linhas.length}+` : String(dados.linhas.length),
      completo: dados.possuiMais ? `Primeiros ${dados.linhas.length} (há mais)` : `${dados.linhas.length} documentos`,
    });
    const [primeiro] = valores;
    if (primeiro && !dados.possuiMais && dados.linhas.length > 0) {
      const media = (primeiro[1] as number) / dados.linhas.length;
      cards.push({ rotulo: "Média por documento", valor: formatarValorCurto(media, "moeda"), completo: formatarValor(media, "moeda") });
    }
    return cards;
  }, [dados]);

  return (
    <Drawer
      open={alvo !== null}
      size="large"
      className={styles.gavetaDetalhe}
      title={alvo ? alvo.valor.rotulo : ""}
      description={alvo ? `${alvo.widgetTitulo} · ${alvo.rotuloDimensao} ${alvo.valor.codigo} · ${periodoTexto}` : undefined}
      onClose={fechar}
      footer={
        dados && dados.linhas.length > 0 ? (
          <div className={styles.detalheRodape}>
            <span>
              {busca.trim()
                ? `${linhasVisiveis.length} de ${dados.linhas.length} documentos na busca`
                : dados.possuiMais
                  ? `Mostrando os primeiros ${dados.linhas.length} documentos — há mais. Refine os filtros do painel.`
                  : `${dados.linhas.length} documentos`}
            </span>
            <Button variant="secondary" onClick={exportarExcel}>
              <FileSpreadsheet size={16} />
              Exportar Excel
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className={styles.gavetaCorpo}>
        {dados?.filtrosIgnorados.length ? (
          <Alert variant="warning">Não filtrado por {dados.filtrosIgnorados.join(", ")}.</Alert>
        ) : null}

        {carregando ? (
          <>
            <div className={styles.detalheResumo}>
              {[0, 1, 2, 3].map((indice) => (
                <Skeleton key={indice} height={64} />
              ))}
            </div>
            <Skeleton height={360} />
          </>
        ) : erro ? (
          <Alert
            variant="danger"
            actions={
              <Button variant="secondary" onClick={() => setTentativa((atual) => atual + 1)}>
                <RefreshCw size={14} />
                Tentar de novo
              </Button>
            }
          >
            {erro}
          </Alert>
        ) : !dados || !layout || dados.linhas.length === 0 ? (
          <EmptyState icon={<FileSearch size={28} />} title="Nenhum documento neste recorte" />
        ) : (
          <>
            <div className={styles.detalheResumo}>
              {resumo.map((card) => (
                <div key={card.rotulo} className={styles.detalheResumoCard} title={card.completo}>
                  <span className={styles.detalheResumoRotulo}>{card.rotulo}</span>
                  <strong className={styles.detalheResumoValor}>{card.valor}</strong>
                </div>
              ))}
            </div>

            {layout.etiquetas.length > 0 && (
              <div className={styles.detalheEtiquetas}>
                {layout.etiquetas.map((etiqueta) => (
                  <span key={etiqueta.rotulo} className={styles.detalheEtiqueta} title={`${etiqueta.rotulo}: ${etiqueta.valor}`}>
                    <span className={styles.detalheEtiquetaRotulo}>{etiqueta.rotulo}</span>
                    {etiqueta.valor}
                  </span>
                ))}
              </div>
            )}

            <div className={styles.detalheBusca}>
              <Search size={16} className={styles.vitrineBuscaIcone} aria-hidden />
              <Input
                value={busca}
                placeholder="Buscar nesta lista"
                aria-label="Buscar nesta lista"
                onChange={(evento) => setBusca(evento.target.value)}
              />
            </div>

            <div className={styles.detalheTabela}>
              {/* ~100 px por coluna: 3 colunas (nota, data, valor) cabem até no celular. */}
              <Table minWidth={Math.max(320, layout.colunas.length * 100)}>
                <TableHead>
                  <TableRow>
                    {layout.colunas.map((coluna) => {
                      const ativa = ordem?.coluna === coluna.id;
                      const IconeOrdem = !ativa ? ArrowUpDown : ordem.direcao === "asc" ? ArrowUp : ArrowDown;
                      return (
                        <TableHeaderCell
                          key={coluna.id}
                          align={ehNumerica(coluna) ? "right" : "left"}
                          aria-sort={ativa ? (ordem.direcao === "asc" ? "ascending" : "descending") : "none"}
                        >
                          <button type="button" className={styles.detalheOrdenar} onClick={() => alternarOrdem(coluna)}>
                            {coluna.descricao}
                            <IconeOrdem size={13} aria-hidden className={ativa ? undefined : styles.detalheOrdenarInativo} />
                          </button>
                        </TableHeaderCell>
                      );
                    })}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {linhasVisiveis.map((linha, indice) => (
                    <TableRow key={indice}>
                      {layout.colunas.map((coluna) => {
                        const texto = textoDaColuna(coluna, linha);
                        return (
                          <TableCell
                            key={coluna.id}
                            align={ehNumerica(coluna) ? "right" : "left"}
                            className={
                              ehNumerica(coluna)
                                ? styles.detalheNumero
                                : IDENTIFICADORES.has(coluna.id)
                                  ? styles.detalheDocumento
                                  : coluna.tipo === "cadastro" || coluna.tipo === "texto"
                                    ? styles.celulaDetalhe
                                    : undefined
                            }
                            title={coluna.tipo === "cadastro" || coluna.tipo === "texto" ? texto : undefined}
                          >
                            {coluna.tipo === "booleano" && linha[coluna.id] ? <Badge variant="danger">Sim</Badge> : texto}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {linhasVisiveis.length === 0 && <div className={styles.semDados}>Nada encontrado com essa busca.</div>}
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
