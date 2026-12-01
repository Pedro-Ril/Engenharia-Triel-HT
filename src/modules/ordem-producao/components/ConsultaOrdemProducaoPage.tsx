"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Building2, ChevronRight, Factory, Home, Search } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Stack } from "@/components/ui/Stack";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

import { buscarOrdemProducao, listarOrdensAbertas } from "../services/ordemProducao.service";
import type { OrdemProducaoDetalhe, OrdemProducaoResumo, OrdensAbertas } from "../types/ordemProducao.types";
import { formatarData, formatarNumero, juntar, ordemAtrasada, prazoOrdem } from "../utils/formatar";
import styles from "./ConsultaOrdemProducao.module.css";
import { OrdemProducaoDetalheView } from "./OrdemProducaoDetalheView";

type ModoBusca = "op" | "item";

interface ConsultaOrdemProducaoPageProps {
  opInicial: string;
  itemInicial: string;
  /* Empresa do cadastro do usuário (= cod_emp do ERP); sem ela não há consulta. */
  codigoEmpresa: string | null;
  nomeEmpresa: string | null;
}

/*
 * Consulta Ordem de Produção: pelo número da OP (qualquer situação) ou
 * pelo código do item (só OPs em aberto, numa lista para escolher; com *
 * no fim busca pelo início do código), sempre na empresa do usuário. A
 * busca vai para a URL (?op= / ?item=) para dar para mandar o link.
 * Feita para o celular também: abaixo de 720px as tabelas viram cartões
 * (ver .somenteDesktop/.somenteCelular).
 */
export function ConsultaOrdemProducaoPage({ opInicial, itemInicial, codigoEmpresa, nomeEmpresa }: ConsultaOrdemProducaoPageProps) {
  const [modo, setModo] = useState<ModoBusca>(itemInicial && !opInicial ? "item" : "op");
  const [termo, setTermo] = useState(opInicial || itemInicial);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  /* Busca por item: a lista de OPs abertas (e de qual busca ela é). */
  const [abertas, setAbertas] = useState<(OrdensAbertas & { busca: string }) | null>(null);
  const [detalhe, setDetalhe] = useState<OrdemProducaoDetalhe | null>(null);
  /* OPs abertas antes desta (navegando pelas OPs pai), para o "voltar". */
  const [historico, setHistorico] = useState<string[]>([]);
  const topoRef = useRef<HTMLDivElement>(null);

  const semEmpresa = !codigoEmpresa;

  function atualizarUrl(params: Record<string, string>) {
    const query = new URLSearchParams(params).toString();
    window.history.replaceState(null, "", `/consulta-ordem-producao${query ? `?${query}` : ""}`);
  }

  /* No celular o resultado fica abaixo da dobra: rola até ele. */
  function rolarParaResultado() {
    requestAnimationFrame(() => topoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function abrirOrdem(numOrdem: string, manterLista = false): Promise<boolean> {
    setCarregando(true);
    setErro(null);
    if (!manterLista) setAbertas(null);
    try {
      const resultado = await buscarOrdemProducao(numOrdem);
      if (resultado.ok && resultado.data) {
        setDetalhe(resultado.data);
        atualizarUrl({ op: numOrdem });
        rolarParaResultado();
        return true;
      }
      setErro(resultado.message ?? "Não foi possível consultar a ordem de produção.");
    } catch {
      setErro("Não foi possível falar com o servidor. Tente novamente.");
    } finally {
      setCarregando(false);
    }
    return false;
  }

  async function listarDoItem(codItem: string) {
    setCarregando(true);
    setErro(null);
    setDetalhe(null);
    setAbertas(null);
    setHistorico([]);
    try {
      const resultado = await listarOrdensAbertas(codItem);
      if (resultado.ok && resultado.data) {
        setAbertas({ ...resultado.data, busca: codItem });
        atualizarUrl({ item: codItem });
        rolarParaResultado();
      } else {
        setErro(resultado.message ?? "Não foi possível consultar as ordens do item.");
      }
    } catch {
      setErro("Não foi possível falar com o servidor. Tente novamente.");
    } finally {
      setCarregando(false);
    }
  }

  async function consultar(modoBusca: ModoBusca, valor: string) {
    const limpo = valor.trim();
    if (!limpo || semEmpresa || carregando) return;
    if (modoBusca === "op") {
      if (!/^\d+$/.test(limpo)) {
        setErro("O número da ordem de produção tem só números.");
        return;
      }
      setHistorico([]);
      setDetalhe(null);
      await abrirOrdem(limpo);
    } else {
      await listarDoItem(limpo);
    }
  }

  /* Link com ?op= / ?item= já abre a consulta -- uma vez, na montagem. */
  const consultouInicial = useRef(false);
  useEffect(() => {
    if (consultouInicial.current) return;
    consultouInicial.current = true;
    if (opInicial || itemInicial) void consultar(opInicial ? "op" : "item", opInicial || itemInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function trocarModo(valor: string) {
    setModo(valor as ModoBusca);
    setTermo("");
    setErro(null);
  }

  async function abrirDaLista(ordem: OrdemProducaoResumo) {
    setHistorico([]);
    await abrirOrdem(ordem.numOrdem, true);
  }

  async function abrirOrdemPai(numOrdem: string) {
    const atual = detalhe?.ordem.numOrdem;
    if (await abrirOrdem(numOrdem, true)) {
      if (atual) setHistorico((h) => [...h, atual]);
    }
  }

  async function voltar() {
    const anterior = historico[historico.length - 1];
    if (anterior) {
      if (await abrirOrdem(anterior, true)) setHistorico((h) => h.slice(0, -1));
      return;
    }
    setDetalhe(null);
    if (abertas) atualizarUrl({ item: abertas.busca });
    rolarParaResultado();
  }

  const textoVoltar = historico.length
    ? `Voltar à OP ${historico[historico.length - 1]}`
    : abertas
      ? `OPs do item ${abertas.busca}`
      : null;

  return (
    <PageContainer>
      <PageHeader
        title="Consulta Ordem de Produção"
        description="Situação da OP no ERP: dados da ordem, roteiro, demandas de material e apontamentos."
      />

      <Breadcrumb
        items={[
          { label: "Início", href: "/", icon: <Home size={14} /> },
          { label: "Consulta Ordem de Produção", current: true, icon: <Factory size={14} /> },
        ]}
      />

      <Stack gap={20}>
        <Card>
          <Stack gap={16}>
            {semEmpresa ? (
              <Alert variant="warning" title="Sem empresa vinculada">
                Seu usuário não tem empresa vinculada no Portal, e a consulta é feita na empresa do seu cadastro. Peça
                ao TI para preencher o código da empresa no seu usuário.
              </Alert>
            ) : (
              <span className={styles.empresa}>
                <Building2 size={14} />
                {juntar(codigoEmpresa, nomeEmpresa)}
              </span>
            )}

            <RadioGroup
              name="modo-busca-op"
              orientation="horizontal"
              value={modo}
              onValueChange={trocarModo}
              disabled={carregando || semEmpresa}
              options={[
                { value: "op", label: "Nº da OP" },
                { value: "item", label: "Código do item", description: "Só OPs em aberto" },
              ]}
            />

            <div className={styles.linhaBusca}>
              <Field label={modo === "op" ? "Nº da ordem de produção" : "Código do item"} className={styles.campoBusca}>
                <Input
                  value={termo}
                  inputMode={modo === "op" ? "numeric" : undefined}
                  enterKeyHint="search"
                  autoComplete="off"
                  placeholder={modo === "op" ? "Ex.: 5501948" : "Ex.: 189041"}
                  disabled={carregando || semEmpresa}
                  onChange={(event) => setTermo(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void consultar(modo, termo);
                  }}
                />
              </Field>

              <Button
                className={styles.botaoBusca}
                onClick={() => void consultar(modo, termo)}
                loading={carregando}
                disabled={!termo.trim() || semEmpresa}
              >
                <Search size={16} />
                Consultar
              </Button>
            </div>

            {/* Fora do Field de propósito: dentro dele a dica aumenta o campo e o botão (alinhado pela base) desce. */}
            {modo === "item" && (
              <span className={styles.dicaBusca}>Termine com * para buscar pelo início do código (ex.: 2638*).</span>
            )}

            {erro && <Alert variant="danger">{erro}</Alert>}
          </Stack>
        </Card>

        <div ref={topoRef} className={styles.ancoraResultado} />

        {carregando && (
          <Card>
            <Loader label="Consultando o ERP..." />
          </Card>
        )}

        {/* Busca por item: lista das OPs em aberto (some enquanto uma OP está aberta). */}
        {abertas && !detalhe && !carregando && (
          <Card
            title={`OPs em aberto · ${abertas.busca}`}
            description={
              abertas.ordens.length
                ? `${abertas.ordens.length} ordem(ns), pelo prazo. Toque para ver o detalhe.`
                : undefined
            }
          >
            {abertas.ordens.length === 0 ? (
              <EmptyState title="Nenhuma OP em aberto" description="O ERP não tem ordem de produção aberta para este item na sua empresa." />
            ) : (
              <Stack gap={16}>
                {abertas.limiteAtingido && (
                  <Alert variant="warning">
                    Mostrando as {abertas.ordens.length} primeiras de {abertas.total}. Refine o código para ver as demais.
                  </Alert>
                )}
                <ListaOrdens
                  ordens={abertas.ordens}
                  mostrarItem={abertas.busca.endsWith("*")}
                  onAbrir={(o) => void abrirDaLista(o)}
                />
              </Stack>
            )}
          </Card>
        )}

        {detalhe && !carregando && (
          <Stack gap={16}>
            {textoVoltar && (
              <div>
                <Button variant="secondary" className={styles.botaoVoltar} onClick={() => void voltar()}>
                  <ArrowLeft size={16} />
                  {textoVoltar}
                </Button>
              </div>
            )}
            <OrdemProducaoDetalheView
              key={detalhe.ordem.numOrdem}
              detalhe={detalhe}
              onAbrirOrdem={(numOrdem) => void abrirOrdemPai(numOrdem)}
            />
          </Stack>
        )}
      </Stack>
    </PageContainer>
  );
}

function Prazo({ ordem }: { ordem: OrdemProducaoResumo }) {
  return (
    <>
      {formatarData(prazoOrdem(ordem))}
      {ordemAtrasada(ordem) && (
        <>
          {" "}
          <Badge variant="warning">Atrasada</Badge>
        </>
      )}
    </>
  );
}

function ListaOrdens({
  ordens,
  mostrarItem,
  onAbrir,
}: {
  ordens: OrdemProducaoResumo[];
  /* Busca pelo início do código (*): a lista mistura itens. */
  mostrarItem: boolean;
  onAbrir: (ordem: OrdemProducaoResumo) => void;
}) {
  return (
    <>
      <div className={styles.somenteDesktop}>
        <Table minWidth={mostrarItem ? 1040 : 860}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>OP</TableHeaderCell>
              {mostrarItem && <TableHeaderCell>Item</TableHeaderCell>}
              <TableHeaderCell align="right">Quantidade</TableHeaderCell>
              <TableHeaderCell align="right" title="Entrada da peça pronta no estoque">Produzida</TableHeaderCell>
              <TableHeaderCell align="right">Saldo</TableHeaderCell>
              <TableHeaderCell>Emissão</TableHeaderCell>
              <TableHeaderCell>Prazo</TableHeaderCell>
              <TableHeaderCell>Pedido / cliente</TableHeaderCell>
              <TableHeaderCell>Tipo</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {ordens.map((o) => (
              <TableRow
                key={o.numOrdem}
                className={styles.linhaClicavel}
                tabIndex={0}
                role="button"
                onClick={() => onAbrir(o)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onAbrir(o);
                  }
                }}
              >
                <TableCell>
                  <strong className={styles.numeroOp}>{o.numOrdem}</strong>
                </TableCell>
                {mostrarItem && (
                  <TableCell>
                    <strong>{o.codItem ?? "-"}</strong>
                    {o.descItem && <span className={styles.descricaoLinha}>{o.descItem}</span>}
                  </TableCell>
                )}
                <TableCell align="right">
                  {formatarNumero(o.qtde)}
                  {o.unidMed ? ` ${o.unidMed}` : ""}
                </TableCell>
                <TableCell align="right">
                  {formatarNumero(o.qtdeProduzida)}
                  {o.qtdeAguardandoEntrada ? (
                    <span className={styles.descricaoLinha}>+{formatarNumero(o.qtdeAguardandoEntrada)} aguardando entrada</span>
                  ) : null}
                </TableCell>
                <TableCell align="right">{formatarNumero(o.qtdeSaldo)}</TableCell>
                <TableCell className={styles.semQuebra}>{formatarData(o.dtEmissao)}</TableCell>
                <TableCell className={styles.semQuebra}>
                  <Prazo ordem={o} />
                </TableCell>
                <TableCell>
                  {o.numPedido || o.cliente ? juntar(o.numPedido, o.cliente) : "-"}
                  {o.qtdePedidos && o.qtdePedidos > 1 ? (
                    <span className={styles.descricaoLinha}>+{o.qtdePedidos - 1} pedido(s)</span>
                  ) : null}
                </TableCell>
                <TableCell title={o.tipoDesc ?? undefined}>{o.tipo ?? "-"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Celular: um cartão por OP, o cartão inteiro é o botão. */}
      <div className={`${styles.somenteCelular} ${styles.listaCartoes}`}>
        {ordens.map((o) => (
          <button key={o.numOrdem} type="button" className={styles.cartaoOp} onClick={() => onAbrir(o)}>
            <span className={styles.cartaoTopo}>
              <strong className={styles.numeroOp}>OP {o.numOrdem}</strong>
              {/* A lista só tem OPs em aberto: o selo de situação seria repetido em todas. */}
              {ordemAtrasada(o) && <Badge variant="warning">Atrasada</Badge>}
            </span>
            {mostrarItem && <span className={styles.cartaoSubtitulo}>{juntar(o.codItem, o.descItem)}</span>}
            <span className={styles.cartaoNumeros}>
              <span>
                <small>Qtde</small>
                {formatarNumero(o.qtde)}
                {o.unidMed ? ` ${o.unidMed}` : ""}
              </span>
              <span>
                <small>Produzida</small>
                {formatarNumero(o.qtdeProduzida)}
              </span>
              <span>
                <small>Saldo</small>
                {formatarNumero(o.qtdeSaldo)}
              </span>
            </span>
            <span className={styles.cartaoRodape}>
              {o.qtdeAguardandoEntrada ? (
                <span>{formatarNumero(o.qtdeAguardandoEntrada)} pronta(s) aguardando entrada no estoque</span>
              ) : null}
              <span>Prazo: {formatarData(prazoOrdem(o))}</span>
              {(o.numPedido || o.cliente) && <span>{juntar(o.numPedido, o.cliente)}</span>}
            </span>
            <ChevronRight size={18} className={styles.cartaoSeta} aria-hidden />
          </button>
        ))}
      </div>
    </>
  );
}
