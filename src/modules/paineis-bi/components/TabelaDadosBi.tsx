"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, FileSearch, Search } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { ROTULOS_DIMENSAO } from "@/lib/paineis-bi/definicoes";

import type { LinhaDados, MetricaWidget, ResultadoConsulta, ValorDimensao } from "../types/paineis-bi.types";
import { formatarValor, rotuloComCodigo, rotuloDimensao } from "../utils/formatar";
import styles from "./PainelBi.module.css";

const PAGINA = 15;
const CHAVE_NOME = "__nome";

type FiltroClasse = "todas" | "A" | "B" | "C";

interface TabelaDadosBiProps {
  resultado: ResultadoConsulta;
  dimensoes: string[];
  metricas: MetricaWidget[];
  curvaAbc?: boolean;
  /*
   * Widget em meia largura: só a métrica principal, sem a barrinha de
   * participação e sem "Acum." -- senão Classe e Part. sumiam na rolagem
   * lateral. A versão completa sai no Excel/PDF e no widget de largura inteira.
   */
  compacto?: boolean;
  /* Dimensão clicável (filtra o painel) e o valor já selecionado nela. */
  dimensaoClicavel: string | null;
  selecionado: string | null;
  onSelecionar: (dimensao: string, valor: ValorDimensao) => void;
  /* Abre a lista de documentos (notas, pedidos, títulos) da linha; sem isso, a coluna não aparece. */
  onDetalhar?: (valor: ValorDimensao) => void;
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const VARIANTE_CLASSE: Record<string, "success" | "info" | "neutral"> = { A: "success", B: "info", C: "neutral" };

/*
 * Tabela de um widget: o ranking (curva ABC) e a "visão em tabela" de
 * qualquer gráfico. Busca local, filtro por classe ABC, paginação por
 * "mostrar mais" e clique na linha para filtrar o painel.
 */
export function TabelaDadosBi({
  resultado,
  dimensoes,
  metricas: todasMetricas,
  curvaAbc = false,
  compacto = false,
  dimensaoClicavel,
  selecionado,
  onSelecionar,
  onDetalhar,
}: TabelaDadosBiProps) {
  const [busca, setBusca] = useState("");
  const [classe, setClasse] = useState<FiltroClasse>("todas");
  const [visiveis, setVisiveis] = useState(PAGINA);
  /* Ordenação pelo cabeçalho (ex.: clientes por Vencido). null = ordem do ERP (ranking da 1ª métrica). */
  const [ordem, setOrdem] = useState<{ chave: string; direcao: "asc" | "desc" } | null>(null);

  const metricas = compacto ? todasMetricas.slice(0, 1) : todasMetricas;
  const mostrarBarra = curvaAbc && !compacto;
  const mostrarAcumulado = curvaAbc && !compacto;
  const temClasse = curvaAbc && resultado.linhas.some((linha) => linha.classe);
  const principal = metricas[0];
  const maximo = useMemo(
    () => Math.max(1, ...resultado.linhas.map((linha) => Math.abs(linha.metricas[principal.chave] ?? 0))),
    [resultado, principal]
  );

  const filtradas = useMemo(() => {
    const termo = normalizar(busca.trim());
    const linhas = resultado.linhas
      .map((linha, indice) => ({ linha, posicao: indice + 1 }))
      .filter(({ linha }) => classe === "todas" || linha.classe === classe)
      .filter(({ linha }) =>
        !termo ||
        dimensoes.some((dim) => {
          const valor = linha.dimensoes[dim];
          return valor && normalizar(`${valor.codigo} ${valor.rotulo}`).includes(termo);
        })
      );
    if (!ordem) return linhas;
    const fator = ordem.direcao === "asc" ? 1 : -1;
    return [...linhas].sort((a, b) => {
      if (ordem.chave === CHAVE_NOME) {
        const nome = (linha: LinhaDados) => linha.dimensoes[dimensoes[0]]?.rotulo ?? "";
        return nome(a.linha).localeCompare(nome(b.linha), "pt-BR") * fator;
      }
      const valor = (linha: LinhaDados) => linha.metricas[ordem.chave] ?? -Infinity;
      return (valor(a.linha) - valor(b.linha)) * fator;
    });
  }, [resultado, busca, classe, dimensoes, ordem]);

  /* 1º clique: valor do maior para o menor (nome de A a Z); 2º inverte; 3º volta à ordem do ERP. */
  function alternarOrdem(chave: string) {
    const inicial = chave === CHAVE_NOME ? "asc" : "desc";
    setVisiveis(PAGINA);
    setOrdem((atual) => {
      if (!atual || atual.chave !== chave) return { chave, direcao: inicial };
      if (atual.direcao === inicial) return { chave, direcao: inicial === "asc" ? "desc" : "asc" };
      return null;
    });
  }

  function cabecalhoOrdenavel(chave: string, rotulo: string) {
    const ativa = ordem?.chave === chave;
    const Icone = !ativa ? ArrowUpDown : ordem.direcao === "asc" ? ArrowUp : ArrowDown;
    return (
      <button type="button" className={styles.detalheOrdenar} onClick={() => alternarOrdem(chave)}>
        {rotulo}
        <Icone size={13} aria-hidden className={ativa ? undefined : styles.detalheOrdenarInativo} />
      </button>
    );
  }

  const contagemClasse = (letra: string) => resultado.linhas.filter((linha) => linha.classe === letra).length;

  function clicarLinha(linha: LinhaDados) {
    if (!dimensaoClicavel) return;
    const valor = linha.dimensoes[dimensaoClicavel];
    /* Grupo sem código ("Sem cliente") não filtra. */
    if (valor?.codigo) onSelecionar(dimensaoClicavel, valor);
  }

  if (resultado.linhas.length === 0) {
    return <div className={styles.semDados}>Sem dados neste recorte.</div>;
  }

  /* Um bloco só, com espaço entre busca, tabela e "Mostrar mais" (soltos, ficavam grudados). */
  return (
    <div className={styles.tabelaBloco}>
      <div className={styles.tabelaFerramentas}>
        <div className={styles.busca}>
          <Input
            value={busca}
            placeholder="Buscar por nome ou código"
            aria-label="Buscar na tabela"
            onChange={(evento) => {
              setBusca(evento.target.value);
              setVisiveis(PAGINA);
            }}
          />
        </div>
        {temClasse && (
          <SegmentedTabs<FiltroClasse>
            itens={[
              { valor: "todas", label: "Todas" },
              { valor: "A", label: `A (${contagemClasse("A")})` },
              { valor: "B", label: `B (${contagemClasse("B")})` },
              { valor: "C", label: `C (${contagemClasse("C")})` },
            ]}
            ativo={classe}
            onSelecionar={(valor) => {
              setClasse(valor);
              setVisiveis(PAGINA);
            }}
          />
        )}
      </div>

      <div className={`${styles.tabelaRolagem} ${compacto ? styles.tabelaCompacta : ""}`}>
        <Table minWidth={compacto ? 360 : curvaAbc ? 640 : 420}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>#</TableHeaderCell>
              {dimensoes.map((dim, indice) => (
                <TableHeaderCell
                  key={dim}
                  aria-sort={indice === 0 && ordem?.chave === CHAVE_NOME ? (ordem.direcao === "asc" ? "ascending" : "descending") : undefined}
                >
                  {indice === 0 ? cabecalhoOrdenavel(CHAVE_NOME, ROTULOS_DIMENSAO[dim] ?? dim) : (ROTULOS_DIMENSAO[dim] ?? dim)}
                </TableHeaderCell>
              ))}
              {metricas.map((metrica) => (
                <TableHeaderCell
                  key={metrica.chave}
                  align="right"
                  aria-sort={ordem?.chave === metrica.chave ? (ordem.direcao === "asc" ? "ascending" : "descending") : undefined}
                >
                  {cabecalhoOrdenavel(metrica.chave, metrica.rotulo)}
                </TableHeaderCell>
              ))}
              {curvaAbc && (
                <>
                  <TableHeaderCell align="right">Part.</TableHeaderCell>
                  {mostrarAcumulado && <TableHeaderCell align="right">Acum.</TableHeaderCell>}
                  {temClasse && <TableHeaderCell>Classe</TableHeaderCell>}
                </>
              )}
              {onDetalhar && <TableHeaderCell aria-label="Documentos" />}
            </TableRow>
          </TableHead>
          <TableBody>
            {filtradas.slice(0, visiveis).map(({ linha, posicao }) => {
              const chaveLinha = dimensoes.map((dim) => linha.dimensoes[dim]?.codigo).join("|");
              const marcada = dimensaoClicavel !== null && selecionado !== null && linha.dimensoes[dimensaoClicavel]?.codigo === selecionado;
              const valorPrincipal = Math.abs(linha.metricas[principal.chave] ?? 0);

              return (
                <TableRow
                  key={chaveLinha}
                  className={`${dimensaoClicavel ? styles.linhaClicavel : ""} ${marcada ? styles.linhaSelecionada : ""}`}
                  onClick={() => clicarLinha(linha)}
                  title={dimensaoClicavel ? "Clique para filtrar o painel" : undefined}
                >
                  <TableCell className={styles.posicao}>{posicao}</TableCell>
                  {dimensoes.map((dim, indice) => (
                    <TableCell key={dim} className={styles.celulaNome}>
                      {indice === 0 && curvaAbc
                        ? rotuloComCodigo(linha.dimensoes[dim])
                        : rotuloDimensao(dim, linha.dimensoes[dim], false)}
                    </TableCell>
                  ))}
                  {metricas.map((metrica, indice) => (
                    <TableCell key={metrica.chave} align="right" className={styles.numero}>
                      {indice === 0 && mostrarBarra ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <span className={styles.barraParticipacao} aria-hidden>
                            <span
                              className={styles.barraParticipacaoValor}
                              style={{ width: `${(valorPrincipal / maximo) * 100}%` }}
                            />
                          </span>
                          {formatarValor(linha.metricas[metrica.chave], metrica.formato)}
                        </span>
                      ) : (
                        formatarValor(linha.metricas[metrica.chave], metrica.formato)
                      )}
                    </TableCell>
                  ))}
                  {curvaAbc && (
                    <>
                      <TableCell align="right" className={styles.numero}>
                        {formatarValor(linha.percentual, "percentual")}
                      </TableCell>
                      {mostrarAcumulado && (
                        <TableCell align="right" className={styles.numero}>
                          {formatarValor(linha.percentualAcumulado, "percentual")}
                        </TableCell>
                      )}
                      {temClasse && (
                        <TableCell>
                          {linha.classe && <Badge variant={VARIANTE_CLASSE[linha.classe] ?? "neutral"}>{linha.classe}</Badge>}
                        </TableCell>
                      )}
                    </>
                  )}
                  {onDetalhar && (
                    <TableCell className={styles.celulaAcao}>
                      {linha.dimensoes[dimensoes[0]]?.codigo ? (
                      <IconButton
                        icon={<FileSearch size={15} />}
                        label={`Ver documentos de ${linha.dimensoes[dimensoes[0]]?.rotulo ?? ""}`}
                        size="small"
                        onClick={(evento) => {
                          /* Só abre a lista -- não filtra o painel (o clique na linha é que filtra). */
                          evento.stopPropagation();
                          const valor = linha.dimensoes[dimensoes[0]];
                          if (valor) onDetalhar(valor);
                        }}
                      />
                      ) : null}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {filtradas.length === 0 && (
        <div className={styles.semDados}>
          <span>
            <Search size={16} aria-hidden /> Nada encontrado com essa busca.
          </span>
        </div>
      )}

      {filtradas.length > visiveis && (
        <div className={styles.mostrarMais}>
          <Button variant="secondary" onClick={() => setVisiveis((atual) => atual + PAGINA * 2)}>
            Mostrar mais ({filtradas.length - visiveis} restantes)
          </Button>
        </div>
      )}
    </div>
  );
}
