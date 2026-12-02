"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CalendarClock, CheckCircle2, ClipboardList, Package } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import Abrir3DPlayButton from "@/modules/cadastro-roteiro/components/Abrir3DPlayButton";
import AbrirPdfItemButton from "@/modules/cadastro-roteiro/components/AbrirPdfItemButton";
import { ArquivosItemCelular } from "./ArquivosItemCelular";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { StatCard } from "@/components/ui/StatCard";
import { Stack } from "@/components/ui/Stack";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { Tabs } from "@/components/ui/Tabs";

import type { ApontamentoOrdem, DemandaOrdem, OperacaoRoteiroOrdem, OrdemProducaoDetalhe } from "../types/ordemProducao.types";
import {
  formatarData,
  formatarMinutos,
  formatarNumero,
  formatarRecursos,
  formatarTempo,
  juntar,
  ordemAtrasada,
  percentualProduzido,
  prazoOrdem,
  situacaoInfo,
} from "../utils/formatar";
import styles from "./ConsultaOrdemProducao.module.css";

const APONTAMENTOS_POR_PAGINA = 25;

function Info({ rotulo, children, largo = false }: { rotulo: string; children: ReactNode; largo?: boolean }) {
  return (
    <div className={`${styles.info} ${largo ? styles.infoLargo : ""}`}>
      <span className={styles.infoRotulo}>{rotulo}</span>
      <span className={styles.infoValor}>{children}</span>
    </div>
  );
}

export function Situacao({ codigo, descricao }: { codigo: string | null; descricao?: string | null }) {
  const info = situacaoInfo(codigo, descricao);
  if (!info) return null;
  return <Badge variant={info.variante}>{info.rotulo}</Badge>;
}

/* "FABRICAAGRO (FABRICA03) / fabrica03 / TRIELHT\FABRICA03" -> "FABRICAAGRO (FABRICA03)". */
function quemRegistrou(a: ApontamentoOrdem): string {
  const nome = a.registradoPor?.split(" / ")[0] ?? null;
  return nome ?? a.origem ?? "-";
}

/* Cartão de uma linha no celular: título + selo em cima, pares rótulo/valor embaixo. */
function CartaoLinha({
  titulo,
  subtitulo,
  selo,
  campos,
  nota,
}: {
  titulo: string;
  subtitulo?: string | null;
  selo?: ReactNode;
  campos: { rotulo: string; valor: string; destaque?: boolean }[];
  nota?: string | null;
}) {
  return (
    <div className={styles.cartaoLinha}>
      <div className={styles.cartaoTopo}>
        <strong className={styles.cartaoTitulo}>{titulo}</strong>
        {selo}
      </div>
      {subtitulo && <span className={styles.cartaoSubtitulo}>{subtitulo}</span>}
      <dl className={styles.cartaoCampos}>
        {campos.map((c) => (
          <div key={c.rotulo}>
            <dt>{c.rotulo}</dt>
            <dd className={c.destaque ? styles.saldoAberto : undefined}>{c.valor}</dd>
          </div>
        ))}
      </dl>
      {nota && <span className={styles.nota}>{nota}</span>}
    </div>
  );
}

function Roteiro({ roteiro }: { roteiro: OperacaoRoteiroOrdem[] }) {
  if (roteiro.length === 0) {
    return <EmptyState title="Sem operações" description="O ERP não devolveu roteiro para esta OP." />;
  }
  /* Tempo previsto da operação inteira = tempo por peça x quantidade. */
  const previstoTotal = (o: OperacaoRoteiroOrdem) =>
    o.tempoOperacaoPrevMin !== null && o.qtdePrevista !== null ? o.tempoOperacaoPrevMin * o.qtdePrevista : null;
  return (
    <>
      <div className={styles.somenteDesktop}>
        <Table minWidth={1180}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Seq.</TableHeaderCell>
              <TableHeaderCell>Operação</TableHeaderCell>
              <TableHeaderCell>Centro de trabalho</TableHeaderCell>
              <TableHeaderCell>Recurso</TableHeaderCell>
              <TableHeaderCell align="right">Prev. / peça</TableHeaderCell>
              <TableHeaderCell align="right">Prev. total</TableHeaderCell>
              <TableHeaderCell align="right">Apontado</TableHeaderCell>
              <TableHeaderCell align="right">Qtde prev.</TableHeaderCell>
              <TableHeaderCell align="right">Boa</TableHeaderCell>
              <TableHeaderCell align="right">Refugo</TableHeaderCell>
              <TableHeaderCell>Situação</TableHeaderCell>
              <TableHeaderCell>Início / fim real</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {roteiro.map((o, i) => (
              <TableRow key={`${o.seq}-${o.codOperacao}-${i}`}>
                <TableCell>{o.seq ?? "-"}</TableCell>
                <TableCell>
                  {juntar(o.codOperacao, o.descOperacao)}
                  {o.observacao && <span className={styles.descricaoLinha}>{o.observacao}</span>}
                </TableCell>
                <TableCell>{juntar(o.codCentroTrabalho, o.descCentroTrabalho)}</TableCell>
                <TableCell>{formatarRecursos(o.recursos)}</TableCell>
                <TableCell align="right" className={styles.semQuebra}>{formatarMinutos(o.tempoOperacaoPrevMin)}</TableCell>
                <TableCell align="right" className={styles.semQuebra}>{formatarMinutos(previstoTotal(o))}</TableCell>
                <TableCell align="right" className={styles.semQuebra}>{formatarMinutos(o.tempoApontadoMin)}</TableCell>
                <TableCell align="right">{formatarNumero(o.qtdePrevista)}</TableCell>
                <TableCell align="right">{formatarNumero(o.qtdeBoa)}</TableCell>
                <TableCell align="right">{formatarNumero(o.qtdeRefugo)}</TableCell>
                <TableCell>
                  <Situacao codigo={o.situacao} />
                </TableCell>
                <TableCell>
                  <span className={styles.semQuebra}>{formatarData(o.dtInicioReal, true)}</span>
                  <br />
                  <span className={styles.semQuebra}>{formatarData(o.dtFimReal, true)}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className={`${styles.somenteCelular} ${styles.listaCartoes}`}>
        {roteiro.map((o, i) => (
          <CartaoLinha
            key={`${o.seq}-${o.codOperacao}-${i}`}
            titulo={`${o.seq ?? "-"} · ${juntar(o.codOperacao, o.descOperacao)}`}
            subtitulo={juntar(o.descCentroTrabalho ?? o.codCentroTrabalho, formatarRecursos(o.recursos))}
            selo={<Situacao codigo={o.situacao} />}
            campos={[
              { rotulo: "Qtde prev.", valor: formatarNumero(o.qtdePrevista) },
              { rotulo: "Boa / refugo", valor: `${formatarNumero(o.qtdeBoa)} / ${formatarNumero(o.qtdeRefugo)}` },
              { rotulo: "Prev. / peça", valor: formatarMinutos(o.tempoOperacaoPrevMin) },
              { rotulo: "Prev. total", valor: formatarMinutos(previstoTotal(o)) },
              { rotulo: "Apontado", valor: formatarMinutos(o.tempoApontadoMin) },
              { rotulo: "Início real", valor: formatarData(o.dtInicioReal, true) },
            ]}
            nota={o.observacao}
          />
        ))}
      </div>
    </>
  );
}

function Demandas({ demandas }: { demandas: DemandaOrdem[] }) {
  if (demandas.length === 0) {
    return <EmptyState title="Sem demandas" description="O ERP não devolveu materiais empenhados para esta OP." />;
  }
  const saldoAberto = (d: DemandaOrdem) => d.qtdeSaldo !== null && d.qtdeSaldo > 0;
  const operacao = (d: DemandaOrdem) => (d.seqOperacao || d.codOperacao ? juntar(d.seqOperacao, d.codOperacao) : "-");
  const almox = (d: DemandaOrdem) => juntar(d.almoxarifado, d.descAlmoxarifado);
  return (
    <>
      <div className={styles.somenteDesktop}>
        <Table minWidth={1000}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Seq.</TableHeaderCell>
              <TableHeaderCell>Item</TableHeaderCell>
              <TableHeaderCell>Un.</TableHeaderCell>
              <TableHeaderCell align="right">Necessária</TableHeaderCell>
              <TableHeaderCell align="right">Requisitada</TableHeaderCell>
              <TableHeaderCell align="right">Saldo</TableHeaderCell>
              <TableHeaderCell>Almoxarifado</TableHeaderCell>
              <TableHeaderCell>Operação</TableHeaderCell>
              <TableHeaderCell>Situação</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {demandas.map((d, i) => (
              <TableRow key={`${d.seq}-${d.codItem}-${i}`}>
                <TableCell>{d.seq ?? "-"}</TableCell>
                <TableCell>
                  <strong>{d.codItem ?? "-"}</strong>
                  {d.descItem && <span className={styles.descricaoLinha}>{d.descItem}</span>}
                </TableCell>
                <TableCell>{d.unidMed ?? "-"}</TableCell>
                <TableCell align="right">{formatarNumero(d.qtdeNecessaria)}</TableCell>
                <TableCell align="right">{formatarNumero(d.qtdeAtendida)}</TableCell>
                <TableCell align="right">
                  <span className={saldoAberto(d) ? styles.saldoAberto : undefined}>{formatarNumero(d.qtdeSaldo)}</span>
                </TableCell>
                <TableCell>{almox(d)}</TableCell>
                <TableCell>{operacao(d)}</TableCell>
                <TableCell>
                  <Situacao codigo={d.situacao} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className={`${styles.somenteCelular} ${styles.listaCartoes}`}>
        {demandas.map((d, i) => {
          const un = d.unidMed ? ` ${d.unidMed}` : "";
          return (
            <CartaoLinha
              key={`${d.seq}-${d.codItem}-${i}`}
              titulo={d.codItem ?? "-"}
              subtitulo={d.descItem}
              selo={<Situacao codigo={d.situacao} />}
              campos={[
                { rotulo: "Necessária", valor: `${formatarNumero(d.qtdeNecessaria)}${un}` },
                { rotulo: "Requisitada", valor: `${formatarNumero(d.qtdeAtendida)}${un}` },
                { rotulo: "Saldo", valor: `${formatarNumero(d.qtdeSaldo)}${un}`, destaque: saldoAberto(d) },
                { rotulo: "Operação", valor: operacao(d) },
              ]}
              nota={d.almoxarifado || d.descAlmoxarifado ? `Almoxarifado ${almox(d)}` : null}
            />
          );
        })}
      </div>
    </>
  );
}

function Apontamentos({ apontamentos }: { apontamentos: ApontamentoOrdem[] }) {
  const [pagina, setPagina] = useState(1);
  /*
   * Só tempo e refugo somam entre operações. Qtde boa NÃO: a mesma peça
   * passa por cada operação do roteiro (39 no corte + 39 na dobra não são
   * 78 peças) -- a boa por operação está na aba Roteiro.
   */
  const totais = useMemo(
    () =>
      apontamentos.reduce(
        (t, a) => ({ tempo: t.tempo + (a.tempoMin ?? 0), refugo: t.refugo + (a.qtdeRefugo ?? 0) }),
        { tempo: 0, refugo: 0 }
      ),
    [apontamentos]
  );

  if (apontamentos.length === 0) {
    return <EmptyState title="Sem apontamentos" description="Nenhum apontamento registrado para esta OP." />;
  }

  /* Hora de início/fim só existe no apontamento por intervalo (IH); nos outros vale a data do apontamento. */
  const comIntervalo = apontamentos.some((a) => a.dtFim);
  const totalPaginas = Math.max(1, Math.ceil(apontamentos.length / APONTAMENTOS_POR_PAGINA));
  const daPagina = apontamentos.slice((pagina - 1) * APONTAMENTOS_POR_PAGINA, pagina * APONTAMENTOS_POR_PAGINA);
  const tempo = (a: ApontamentoOrdem) => formatarTempo(a.tempoMin, a.tempo, a.unidTempo);

  return (
    <Stack gap={16}>
      <div className={styles.totais}>
        <span>
          Tempo total: <strong>{formatarMinutos(totais.tempo)}</strong>
        </span>
        <span>
          Refugo total: <strong>{formatarNumero(totais.refugo)}</strong>
        </span>
      </div>

      <div className={styles.somenteDesktop}>
        <Table minWidth={1100}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>{comIntervalo ? "Início" : "Data"}</TableHeaderCell>
              {comIntervalo && <TableHeaderCell>Fim</TableHeaderCell>}
              <TableHeaderCell>Operação</TableHeaderCell>
              <TableHeaderCell>Operador</TableHeaderCell>
              <TableHeaderCell>Recurso</TableHeaderCell>
              <TableHeaderCell align="right">Tempo</TableHeaderCell>
              <TableHeaderCell align="right">Boa</TableHeaderCell>
              <TableHeaderCell align="right">Refugo</TableHeaderCell>
              <TableHeaderCell>Tipo</TableHeaderCell>
              <TableHeaderCell>Registrado por</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {daPagina.map((a, i) => (
              <TableRow key={a.id ?? `${a.dtApontamento}-${i}`}>
                <TableCell className={styles.semQuebra}>{formatarData(a.dtInicio ?? a.dtApontamento, true)}</TableCell>
                {comIntervalo && <TableCell className={styles.semQuebra}>{formatarData(a.dtFim, true)}</TableCell>}
                <TableCell>
                  {juntar(a.seqOperacao, a.descOperacao ?? a.codOperacao)}
                  {a.finalizaOperacao && <span className={styles.descricaoLinha}>Finalizou a operação</span>}
                </TableCell>
                <TableCell>{juntar(a.matricula, a.operador)}</TableCell>
                <TableCell>{formatarRecursos(a.recursos)}</TableCell>
                <TableCell align="right" className={styles.semQuebra}>{tempo(a)}</TableCell>
                <TableCell align="right">{formatarNumero(a.qtdeBoa)}</TableCell>
                <TableCell align="right">{formatarNumero(a.qtdeRefugo)}</TableCell>
                <TableCell title={a.tipoDesc ?? undefined}>{a.tipoDesc ?? a.tipo ?? "-"}</TableCell>
                <TableCell title={a.registradoPor ?? undefined}>{quemRegistrou(a)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className={`${styles.somenteCelular} ${styles.listaCartoes}`}>
        {daPagina.map((a, i) => (
          <CartaoLinha
            key={a.id ?? `${a.dtApontamento}-${i}`}
            titulo={
              a.dtFim
                ? `${formatarData(a.dtInicio, true)} → ${formatarData(a.dtFim, true).slice(-5)}`
                : formatarData(a.dtInicio ?? a.dtApontamento, true)
            }
            subtitulo={juntar(a.seqOperacao, a.descOperacao ?? a.codOperacao)}
            selo={a.finalizaOperacao ? <Badge variant="success">Finalizou</Badge> : undefined}
            campos={[
              { rotulo: "Operador", valor: juntar(a.matricula, a.operador) },
              { rotulo: "Tempo", valor: tempo(a) },
              { rotulo: "Boa / refugo", valor: `${formatarNumero(a.qtdeBoa)} / ${formatarNumero(a.qtdeRefugo)}` },
              { rotulo: "Recurso", valor: formatarRecursos(a.recursos) },
            ]}
            nota={`${a.tipoDesc ?? a.tipo ?? ""}${a.tipoDesc || a.tipo ? " · " : ""}${quemRegistrou(a)}`}
          />
        ))}
      </div>

      {totalPaginas > 1 && <Pagination page={pagina} totalPages={totalPaginas} onPageChange={setPagina} />}
    </Stack>
  );
}

function descricaoProduzida(ordem: OrdemProducaoDetalhe["ordem"], percentual: number | null, unid: string): string | undefined {
  const partes: string[] = [];
  if (percentual !== null) partes.push(`${percentual}% da quantidade.`);
  if (ordem.qtdeConcluidaUltimaOperacao !== null) {
    partes.push(`Concluída na última operação: ${formatarNumero(ordem.qtdeConcluidaUltimaOperacao)}${unid}.`);
  }
  if (ordem.qtdeAguardandoEntrada) {
    partes.push(`Aguardando entrada no estoque: ${formatarNumero(ordem.qtdeAguardandoEntrada)}${unid}.`);
  }
  return partes.length ? partes.join(" ") : undefined;
}

interface OrdemProducaoDetalheViewProps {
  detalhe: OrdemProducaoDetalhe;
  /* Abre outra OP (as OPs pai). */
  onAbrirOrdem: (numOrdem: string) => void;
}

export function OrdemProducaoDetalheView({ detalhe, onAbrirOrdem }: OrdemProducaoDetalheViewProps) {
  const { ordem, demandas, roteiro, apontamentos } = detalhe;
  const [aba, setAba] = useState("roteiro");
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);

  const atrasada = ordemAtrasada(ordem);
  const percentual = percentualProduzido(ordem);
  const unid = ordem.unidMed ? ` ${ordem.unidMed}` : "";
  const temEntrega = Boolean(ordem.dtEntrega);

  return (
    <Stack gap={20}>
      <Card
        title={`OP ${ordem.numOrdem}`}
        description={juntar(ordem.codItem, ordem.descItem)}
        actions={
          <div className={styles.selos}>
            {ordem.qtdeAguardandoEntrada ? (
              <Badge variant="info">{`${formatarNumero(ordem.qtdeAguardandoEntrada)}${unid} aguardando entrada`}</Badge>
            ) : null}
            {atrasada && <Badge variant="warning">Atrasada</Badge>}
            <Situacao codigo={ordem.situacao} descricao={ordem.situacaoDesc} />
            {/*
              Os mesmos botões 2D/3D do Cadastro de Roteiro. O PDF vem pela
              rota deste módulo (permissão da consulta, não a do roteiro);
              o 3D pega a revisão mais recente do código no 3DX, já que o
              ERP não informa revisão.
            */}
            {ordem.codItem && (
              <span className={`${styles.arquivosItem} ${styles.somenteDesktop}`}>
                <AbrirPdfItemButton codigo={ordem.codItem} apiBase="/api/ordem-producao" onErro={setErroArquivo} />
                <Abrir3DPlayButton item={{ codigoNormalizado: ordem.codItem }} onErro={setErroArquivo} />
              </span>
            )}
          </div>
        }
      >
        {erroArquivo && (
          <Alert
            variant="warning"
            actions={
              <Button variant="secondary" onClick={() => setErroArquivo(null)}>
                Fechar
              </Button>
            }
          >
            {erroArquivo}
          </Alert>
        )}
        {/* Celular: 2D/3D no formato da Consulta 2D / 3D (Terminal de Fábrica). */}
        {ordem.codItem && (
          <div className={`${styles.somenteCelular} ${styles.arquivosCelular}`}>
            <ArquivosItemCelular key={ordem.codItem} codItem={ordem.codItem} />
          </div>
        )}
        <div className={styles.infoGrid}>
          <Info rotulo="Tipo">{ordem.tipoDesc ?? ordem.tipo ?? "-"}</Info>
          <Info rotulo="Emissão">{formatarData(ordem.dtEmissao)}</Info>
          <Info rotulo="Liberação">{formatarData(ordem.dtLiberacao)}</Info>
          <Info rotulo="Início previsto">{formatarData(ordem.dtInicioPrev, true)}</Info>
          <Info rotulo="Fim previsto">{formatarData(ordem.dtFimPrev, true)}</Info>
          {temEntrega && <Info rotulo="Entrega">{formatarData(ordem.dtEntrega)}</Info>}
          <Info rotulo="1º apontamento">{formatarData(ordem.dtInicioReal, true)}</Info>
          <Info rotulo="Último apontamento">{formatarData(ordem.dtUltimoApontamento, true)}</Info>
          <Info rotulo="Lote">{ordem.lote ?? "-"}</Info>
          <Info rotulo="Almoxarifado">{juntar(ordem.almoxarifado, ordem.descAlmoxarifado)}</Info>
          <Info rotulo="Responsável">{ordem.responsavel ?? "-"}</Info>
          <Info rotulo="Criada por">{ordem.criadaPor?.split(" / ")[0] ?? "-"}</Info>
          {ordem.pedidos.length > 0 && (
            <Info rotulo={ordem.pedidos.length > 1 ? `Pedidos (${ordem.pedidos.length})` : "Pedido"} largo>
              {ordem.pedidos
                .map((p) => juntar(p.numPedido ? `${p.numPedido}${p.numItem ? `/${p.numItem}` : ""}` : null, p.cliente))
                .join("\n")}
            </Info>
          )}
          {ordem.ordensPai.length > 0 && (
            <Info rotulo={`OPs pai (${ordem.ordensPai.length})`} largo>
              <span className={styles.chipsOp}>
                {ordem.ordensPai.map((p, i) =>
                  p.numOrdem ? (
                    <button
                      key={`${p.numOrdem}-${i}`}
                      type="button"
                      className={styles.chipOp}
                      title={`Abrir a OP ${p.numOrdem}`}
                      onClick={() => onAbrirOrdem(p.numOrdem!)}
                    >
                      <strong>{p.numOrdem}</strong>
                      {p.codItem && <span>{p.codItem}</span>}
                      {p.situacao === "ENCERRADA" && <span>· encerrada</span>}
                    </button>
                  ) : null
                )}
              </span>
            </Info>
          )}
          {ordem.observacao && (
            <Info rotulo="Observação" largo>
              {ordem.observacao}
            </Info>
          )}
          {ordem.observacaoInspecao && (
            <Info rotulo="Observação da inspeção" largo>
              {ordem.observacaoInspecao}
            </Info>
          )}
        </div>
      </Card>

      {/* Grade própria (e não FormGrid): no celular fica 2 x 2 em vez de 4 cartões empilhados. */}
      <div className={styles.resumoGrid}>
        <StatCard label="Quantidade" value={`${formatarNumero(ordem.qtde)}${unid}`} icon={<Package />} />
        {/* Produzida = entrada no estoque; na empresa 2 a peça pode já ter saído da última operação sem ter entrado. */}
        <StatCard
          label="Produzida (no estoque)"
          value={`${formatarNumero(ordem.qtdeProduzida)}${unid}`}
          description={descricaoProduzida(ordem, percentual, unid)}
          icon={<CheckCircle2 />}
          variant={percentual === 100 ? "success" : "info"}
        />
        <StatCard
          label="Saldo"
          value={`${formatarNumero(ordem.qtdeSaldo)}${unid}`}
          description={ordem.qtdeRefugo ? `Refugo: ${formatarNumero(ordem.qtdeRefugo)}${unid}` : undefined}
          icon={<ClipboardList />}
        />
        <StatCard
          label={temEntrega ? "Entrega" : "Fim previsto"}
          value={formatarData(prazoOrdem(ordem))}
          description={atrasada ? "Prazo vencido com saldo em aberto." : undefined}
          icon={<CalendarClock />}
          variant={atrasada ? "warning" : "neutral"}
        />
      </div>

      <Card>
        <Tabs
          ariaLabel="Dados da ordem de produção"
          value={aba}
          onValueChange={setAba}
          items={[
            { value: "roteiro", label: `Roteiro (${roteiro.length})`, content: <Roteiro roteiro={roteiro} /> },
            { value: "demandas", label: `Demandas (${demandas.length})`, content: <Demandas demandas={demandas} /> },
            {
              value: "apontamentos",
              label: `Apontamentos (${apontamentos.length})`,
              content: <Apontamentos apontamentos={apontamentos} />,
            },
          ]}
        />
      </Card>
    </Stack>
  );
}
