"use client";

import { useEffect, useState } from "react";
import { FileSearch, FileSpreadsheet, RefreshCw } from "lucide-react";
import * as XLSX from "xlsx";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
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
import { formatarValor } from "../utils/formatar";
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
  onClose: () => void;
}

/* Totais que o ERP manda junto com a lista (métricas do agregado do mesmo recorte). */
const ROTULOS_TOTAIS: Record<string, { rotulo: string; formato: "moeda" | "numero" }> = {
  valor: { rotulo: "Valor", formato: "moeda" },
  saldo: { rotulo: "Saldo", formato: "moeda" },
  vencido: { rotulo: "Vencido", formato: "moeda" },
  valorAtrasado: { rotulo: "Atrasado", formato: "moeda" },
  valorPendente: { rotulo: "A faturar", formato: "moeda" },
  notas: { rotulo: "Notas", formato: "numero" },
  pedidos: { rotulo: "Pedidos", formato: "numero" },
  titulos: { rotulo: "Títulos", formato: "numero" },
};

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

/*
 * Gaveta com os documentos (notas, pedidos, títulos) de uma linha de
 * ranking, com os mesmos filtros do painel. A soma bate com o agregado.
 */
export function DetalheDocumentosBi({
  painelChave,
  painelTitulo,
  alvo,
  filtros,
  descricaoFiltros,
  onClose,
}: DetalheDocumentosBiProps) {
  const [estado, setEstado] = useState<{ chave: string; dados: ResultadoDetalhe | null; erro: string | null } | null>(null);
  const [tentativa, setTentativa] = useState(0);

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

  /*
   * A coluna do próprio recorte (ex.: Cliente, quando a lista é de um
   * cliente) repete o mesmo valor em toda linha: some da tela (fica no Excel).
   */
  const colunasTela = (resultado: ResultadoDetalhe) =>
    resultado.colunas.filter((coluna) => !alvo || coluna.id !== alvo.dimensao);

  const carregando = !estado || estado.chave !== chave;
  const dados = carregando ? null : estado.dados;
  const erro = carregando ? null : estado.erro;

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
      if (coluna.tipo !== "moeda" && coluna.tipo !== "numero") return;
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

  const totais = dados
    ? Object.entries(dados.totais)
        .filter(([chaveTotal, valor]) => ROTULOS_TOTAIS[chaveTotal] && valor !== null)
        .map(([chaveTotal, valor]) => `${ROTULOS_TOTAIS[chaveTotal].rotulo}: ${formatarValor(valor, ROTULOS_TOTAIS[chaveTotal].formato)}`)
    : [];

  return (
    <Drawer
      open={alvo !== null}
      size="large"
      title={alvo ? `${alvo.valor.rotulo}` : ""}
      description={alvo ? `${alvo.widgetTitulo} · ${alvo.rotuloDimensao} ${alvo.valor.codigo}` : undefined}
      onClose={onClose}
      footer={
        dados && dados.linhas.length > 0 ? (
          <div className={styles.detalheRodape}>
            <span>
              {dados.possuiMais ? `Primeiros ${dados.linhas.length} documentos (há mais)` : `${dados.linhas.length} documentos`}
              {totais.length > 0 ? ` · ${totais.join(" · ")}` : ""}
            </span>
            <Button variant="secondary" onClick={exportarExcel}>
              <FileSpreadsheet size={16} />
              Exportar Excel
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className={styles.tabelaBloco}>
        {dados?.filtrosIgnorados.length ? (
          <Alert variant="warning">Não filtrado por {dados.filtrosIgnorados.join(", ")}.</Alert>
        ) : null}

        {carregando ? (
          <Skeleton height={320} />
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
        ) : !dados || dados.linhas.length === 0 ? (
          <EmptyState icon={<FileSearch size={28} />} title="Nenhum documento neste recorte" />
        ) : (
          <div className={styles.tabelaRolagem}>
            <Table minWidth={Math.max(640, colunasTela(dados).length * 100)}>
              <TableHead>
                <TableRow>
                  {colunasTela(dados).map((coluna) => (
                    <TableHeaderCell key={coluna.id} align={coluna.tipo === "moeda" || coluna.tipo === "numero" ? "right" : "left"}>
                      {coluna.descricao}
                    </TableHeaderCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {dados.linhas.map((linha, indice) => (
                  <TableRow key={indice}>
                    {colunasTela(dados).map((coluna) => {
                      const valor = linha[coluna.id];
                      const numerica = coluna.tipo === "moeda" || coluna.tipo === "numero";
                      return (
                        <TableCell
                          key={coluna.id}
                          align={numerica ? "right" : "left"}
                          className={numerica ? styles.numero : coluna.tipo === "cadastro" ? styles.celulaDetalhe : undefined}
                          title={coluna.tipo === "cadastro" ? textoCelula(coluna, valor) : undefined}
                        >
                          {coluna.tipo === "booleano" && valor ? (
                            <Badge variant="danger">Sim</Badge>
                          ) : (
                            textoCelula(coluna, valor)
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </Drawer>
  );
}
