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

import { buscarItemNoEquipamento, buscarOrdemProducao, listarOrdensAbertas } from "../services/ordemProducao.service";
import type {
  BuscaEquipamento,
  OrdemNaEstrutura,
  OrdemProducaoDetalhe,
  OrdemProducaoResumo,
  OrdensAbertas,
  PassoCaminho,
} from "../types/ordemProducao.types";
import { formatarData, formatarNumero, juntar, ordemAtrasada, prazoOrdem } from "../utils/formatar";
import styles from "./ConsultaOrdemProducao.module.css";
import { OrdemProducaoDetalheView, Situacao } from "./OrdemProducaoDetalheView";

type ModoBusca = "op" | "item" | "equipamento";

interface ConsultaOrdemProducaoPageProps {
  opInicial: string;
  itemInicial: string;
  equipInicial: string;
  /* Empresa do cadastro do usuário (= cod_emp do ERP); sem ela não há consulta. */
  codigoEmpresa: string | null;
  nomeEmpresa: string | null;
}

function modoInicial({ opInicial, itemInicial, equipInicial }: ConsultaOrdemProducaoPageProps): ModoBusca {
  if (opInicial) return "op";
  if (equipInicial) return "equipamento";
  return itemInicial ? "item" : "op";
}

/*
 * Consulta Ordem de Produção, sempre na empresa do usuário:
 *   - pelo número da OP (qualquer situação);
 *   - pelo código do item (só OPs em aberto, numa lista para escolher; com
 *     * no fim busca pelo início do código);
 *   - pelo equipamento + código do item: acha a OP do item dentro da
 *     estrutura de OPs do equipamento (raiz pelo nº do carro / nº de série,
 *     descendo pelas filhas) e mostra o caminho desde a raiz.
 * A busca vai para a URL (?op= / ?item= / ?equip=&item=) para dar para
 * mandar o link. Feita para o celular também: abaixo de 720px as tabelas
 * viram cartões (ver .somenteDesktop/.somenteCelular).
 */
export function ConsultaOrdemProducaoPage(props: ConsultaOrdemProducaoPageProps) {
  const { opInicial, itemInicial, equipInicial, codigoEmpresa, nomeEmpresa } = props;
  const [modo, setModo] = useState<ModoBusca>(() => modoInicial(props));
  const [termo, setTermo] = useState(opInicial || itemInicial);
  const [termoEquip, setTermoEquip] = useState(opInicial ? "" : equipInicial);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  /* Busca por item: a lista de OPs abertas (e de qual busca ela é). */
  const [abertas, setAbertas] = useState<(OrdensAbertas & { busca: string }) | null>(null);
  /* Busca por equipamento: as OPs do item na estrutura. */
  const [equipamento, setEquipamento] = useState<BuscaEquipamento | null>(null);
  /* Caminho na estrutura do equipamento da OP escolhida (raiz → ... → OP). */
  const [caminho, setCaminho] = useState<PassoCaminho[] | null>(null);
  const [detalhe, setDetalhe] = useState<OrdemProducaoDetalhe | null>(null);
  /* OPs abertas antes desta (navegando pelas OPs pai / caminho), para o "voltar". */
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

  function limparResultados() {
    setDetalhe(null);
    setAbertas(null);
    setEquipamento(null);
    setCaminho(null);
    setHistorico([]);
  }

  /*
   * `manterLista`: abriu a partir de uma lista (item/equipamento) ou de
   * outra OP -- a lista fica para o "voltar". `urlDaBusca`: o link continua
   * sendo o da busca (equipamento + item), não o da OP.
   */
  async function abrirOrdem(numOrdem: string, manterLista = false, urlDaBusca = false): Promise<boolean> {
    setCarregando(true);
    setErro(null);
    if (!manterLista) {
      setAbertas(null);
      setEquipamento(null);
      setCaminho(null);
    }
    try {
      const resultado = await buscarOrdemProducao(numOrdem);
      if (resultado.ok && resultado.data) {
        setDetalhe(resultado.data);
        if (!urlDaBusca) atualizarUrl({ op: numOrdem });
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
    limparResultados();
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

  async function buscarNoEquipamento(numEquipamento: string, codItem: string) {
    setCarregando(true);
    setErro(null);
    limparResultados();
    let unica: OrdemNaEstrutura | null = null;
    try {
      const resultado = await buscarItemNoEquipamento(numEquipamento, codItem);
      if (resultado.ok && resultado.data) {
        setEquipamento(resultado.data);
        atualizarUrl({ equip: numEquipamento, item: codItem });
        /* Uma OP só: abre direto (o "voltar" leva ao resumo do equipamento). */
        if (resultado.data.encontradas.length === 1) unica = resultado.data.encontradas[0];
        else rolarParaResultado();
      } else {
        setErro(resultado.message ?? "Não foi possível consultar as ordens do equipamento.");
      }
    } catch {
      setErro("Não foi possível falar com o servidor. Tente novamente.");
    } finally {
      setCarregando(false);
    }
    if (unica) {
      setCaminho(unica.caminho);
      await abrirOrdem(unica.numOrdem, true, true);
    }
  }

  async function consultar(modoBusca: ModoBusca, valor: string, equip: string) {
    const limpo = valor.trim();
    if (semEmpresa || carregando) return;
    if (modoBusca === "equipamento") {
      const equipLimpo = equip.trim();
      if (!equipLimpo) {
        setErro("Informe o número do equipamento.");
        return;
      }
      if (!limpo) {
        setErro("Informe o código do item que você procura na estrutura do equipamento.");
        return;
      }
      await buscarNoEquipamento(equipLimpo, limpo);
      return;
    }
    if (!limpo) return;
    if (modoBusca === "op") {
      if (!/^\d+$/.test(limpo)) {
        setErro("O número da ordem de produção tem só números.");
        return;
      }
      limparResultados();
      await abrirOrdem(limpo);
    } else {
      await listarDoItem(limpo);
    }
  }

  /* Link com ?op= / ?item= / ?equip=&item= já abre a consulta -- uma vez, na montagem. */
  const consultouInicial = useRef(false);
  useEffect(() => {
    if (consultouInicial.current) return;
    consultouInicial.current = true;
    const inicial = modoInicial(props);
    if (opInicial || itemInicial) void consultar(inicial, opInicial || itemInicial, equipInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function trocarModo(valor: string) {
    setModo(valor as ModoBusca);
    setTermo("");
    setTermoEquip("");
    setErro(null);
  }

  async function abrirDaLista(ordem: OrdemProducaoResumo) {
    setHistorico([]);
    await abrirOrdem(ordem.numOrdem, true);
  }

  async function abrirDoEquipamento(ordem: { numOrdem: string; caminho: PassoCaminho[] }) {
    setHistorico([]);
    setCaminho(ordem.caminho);
    await abrirOrdem(ordem.numOrdem, true, true);
  }

  /* Outra OP a partir da aberta (OP pai, passo do caminho): empilha a atual para o "voltar". */
  async function abrirRelacionada(numOrdem: string) {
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
    else if (equipamento) atualizarUrl({ equip: equipamento.numEquipamento, item: equipamento.codItem });
    rolarParaResultado();
  }

  const textoVoltar = historico.length
    ? `Voltar à OP ${historico[historico.length - 1]}`
    : abertas
      ? `OPs do item ${abertas.busca}`
      : equipamento
        ? `Equipamento ${equipamento.numEquipamento} · item ${equipamento.codItem}`
        : null;

  /* O caminho só aparece enquanto a OP aberta está nele (navegar para uma OP pai de fora o esconde). */
  const posicaoNoCaminho = detalhe && caminho ? caminho.findIndex((p) => p.numOrdem === detalhe.ordem.numOrdem) : -1;
  const podeConsultar = Boolean(termo.trim()) && (modo !== "equipamento" || Boolean(termoEquip.trim()));

  function aoTeclar(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") void consultar(modo, termo, termoEquip);
  }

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
                { value: "equipamento", label: "Equipamento", description: "Item na estrutura do equipamento" },
              ]}
            />

            <div className={styles.linhaBusca}>
              {modo === "equipamento" && (
                <Field label="Nº do equipamento" className={styles.campoBusca}>
                  <Input
                    value={termoEquip}
                    enterKeyHint="next"
                    autoComplete="off"
                    placeholder="Ex.: 1104"
                    disabled={carregando || semEmpresa}
                    onChange={(event) => setTermoEquip(event.target.value)}
                    onKeyDown={aoTeclar}
                  />
                </Field>
              )}

              <Field label={modo === "op" ? "Nº da ordem de produção" : "Código do item"} className={styles.campoBusca}>
                <Input
                  value={termo}
                  inputMode={modo === "op" ? "numeric" : undefined}
                  enterKeyHint="search"
                  autoComplete="off"
                  placeholder={modo === "op" ? "Ex.: 5501948" : modo === "item" ? "Ex.: 189041" : "Ex.: 150378"}
                  disabled={carregando || semEmpresa}
                  onChange={(event) => setTermo(event.target.value)}
                  onKeyDown={aoTeclar}
                />
              </Field>

              <Button
                className={styles.botaoBusca}
                onClick={() => void consultar(modo, termo, termoEquip)}
                loading={carregando}
                disabled={!podeConsultar || semEmpresa}
              >
                <Search size={16} />
                Consultar
              </Button>
            </div>

            {/* Fora do Field de propósito: dentro dele a dica aumenta o campo e o botão (alinhado pela base) desce. */}
            {modo !== "op" && (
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

        {/* Busca por equipamento: raízes e OPs do item (some enquanto uma OP está aberta). */}
        {equipamento && !detalhe && !carregando && (
          <ResultadoEquipamento
            resultado={equipamento}
            onAbrir={(o) => void abrirDoEquipamento(o)}
          />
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
            {caminho && posicaoNoCaminho >= 0 && equipamento && (
              <CaminhoEstrutura
                numEquipamento={equipamento.numEquipamento}
                caminho={caminho}
                posicaoAtual={posicaoNoCaminho}
                onAbrir={(numOrdem) => void abrirRelacionada(numOrdem)}
              />
            )}
            <OrdemProducaoDetalheView
              key={detalhe.ordem.numOrdem}
              detalhe={detalhe}
              onAbrirOrdem={(numOrdem) => void abrirRelacionada(numOrdem)}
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

/* ------------------------------------------------------------------ equipamento */

/*
 * Raiz → ... → OP aberta. Cada passo acima da atual abre aquela OP (a de
 * baixo fica no "voltar"); os passos abaixo continuam visíveis, para
 * descer de novo pelo mesmo caminho.
 */
function CaminhoEstrutura({
  numEquipamento,
  caminho,
  posicaoAtual,
  onAbrir,
}: {
  numEquipamento: string;
  caminho: PassoCaminho[];
  posicaoAtual: number;
  onAbrir: (numOrdem: string) => void;
}) {
  return (
    <Card
      title={`Caminho na estrutura do equipamento ${numEquipamento}`}
      description={`Nível ${posicaoAtual} de ${caminho.length - 1} · da OP raiz até a OP do item.`}
    >
      <ol className={styles.caminho}>
        {caminho.map((p, i) => {
          const atual = i === posicaoAtual;
          return (
            <li key={`${p.numOrdem}-${i}`} className={styles.caminhoPasso}>
              {i > 0 && <ChevronRight size={14} className={styles.caminhoSeta} aria-hidden />}
              <button
                type="button"
                className={`${styles.chipOp} ${atual ? styles.chipOpAtual : ""}`}
                disabled={atual}
                aria-current={atual ? "step" : undefined}
                title={atual ? "OP aberta" : `Abrir a OP ${p.numOrdem}${p.descItem ? ` · ${p.descItem}` : ""}`}
                onClick={() => onAbrir(p.numOrdem)}
              >
                <strong>{p.numOrdem}</strong>
                {p.codItem && <span>{p.codItem}</span>}
                {p.situacao === "ENCERRADA" && <span>· encerrada</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function ResultadoEquipamento({
  resultado,
  onAbrir,
}: {
  resultado: BuscaEquipamento;
  onAbrir: (ordem: { numOrdem: string; caminho: PassoCaminho[] }) => void;
}) {
  const { numEquipamento, codItem, raizes, totalOrdens, encontradas } = resultado;
  const loteCompartilhado = raizes.some((r) => r.loteCompartilhado);

  return (
    <Card
      title={`Equipamento ${numEquipamento} · item ${codItem}`}
      description={`${formatarNumero(totalOrdens)} OP(s) na estrutura do equipamento.`}
    >
      <Stack gap={16}>
        <div className={styles.info}>
          <span className={styles.infoRotulo}>{raizes.length > 1 ? `OPs raiz (${raizes.length})` : "OP raiz"}</span>
          <span className={styles.chipsOp}>
            {raizes.map((r) => (
              <button
                key={r.numOrdem}
                type="button"
                className={styles.chipOp}
                title={juntar(r.descItem, r.mascara) ?? undefined}
                onClick={() =>
                  onAbrir({
                    numOrdem: r.numOrdem,
                    caminho: [
                      { numOrdem: r.numOrdem, codItem: r.codItem, descItem: r.descItem, situacao: r.situacao, nivel: 0 },
                    ],
                  })
                }
              >
                <strong>{r.numOrdem}</strong>
                {r.codItem && <span>{r.codItem}</span>}
                {r.vinculo === "LOTE" && <span>· pelo lote</span>}
                {r.situacao === "ENCERRADA" && <span>· encerrada</span>}
              </button>
            ))}
          </span>
          {/* O mesmo número pode ser de linhas de produto diferentes: a descrição ajuda a saber qual é qual. */}
          <span className={styles.nota}>
            {raizes
              .filter((r) => r.vinculo !== "LOTE")
              .map((r) => juntar(r.codItem, r.descItem))
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>

        {loteCompartilhado && (
          <Alert variant="info">
            O lote deste equipamento também é de outros equipamentos: parte das OPs atende a todos eles.
          </Alert>
        )}
        {resultado.limiteAtingido && (
          <Alert variant="warning">
            A estrutura passou do limite de {formatarNumero(resultado.limite)} OPs do ERP: a busca pode não ter
            chegado aos níveis mais baixos.
          </Alert>
        )}

        {encontradas.length === 0 ? (
          <EmptyState
            title="Item fora da estrutura"
            description={`Nenhuma OP do item ${codItem} na estrutura de OPs do equipamento ${numEquipamento}.`}
          />
        ) : (
          <ListaEncontradas ordens={encontradas} mostrarItem={codItem.endsWith("*")} onAbrir={onAbrir} />
        )}
      </Stack>
    </Card>
  );
}

function paiNoCaminho(ordem: OrdemNaEstrutura): PassoCaminho | null {
  return ordem.caminho.length > 1 ? ordem.caminho[ordem.caminho.length - 2] : null;
}

function NotasEstrutura({ ordem }: { ordem: OrdemNaEstrutura }) {
  return (
    <>
      {ordem.outrosPaisNaEstrutura > 0 && (
        <span className={styles.descricaoLinha}>
          Atende também {ordem.outrosPaisNaEstrutura} outra(s) OP(s) desta estrutura
        </span>
      )}
      {ordem.compartilhada && <span className={styles.descricaoLinha}>Compartilhada com outro equipamento</span>}
    </>
  );
}

function ListaEncontradas({
  ordens,
  mostrarItem,
  onAbrir,
}: {
  ordens: OrdemNaEstrutura[];
  mostrarItem: boolean;
  onAbrir: (ordem: OrdemNaEstrutura) => void;
}) {
  return (
    <>
      <div className={styles.somenteDesktop}>
        <Table minWidth={mostrarItem ? 1080 : 900}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>OP</TableHeaderCell>
              {mostrarItem && <TableHeaderCell>Item</TableHeaderCell>}
              <TableHeaderCell align="right">Nível</TableHeaderCell>
              <TableHeaderCell>OP pai</TableHeaderCell>
              <TableHeaderCell align="right">Quantidade</TableHeaderCell>
              <TableHeaderCell align="right" title="Entrada da peça pronta no estoque">Produzida</TableHeaderCell>
              <TableHeaderCell align="right">Saldo</TableHeaderCell>
              <TableHeaderCell>Prazo</TableHeaderCell>
              <TableHeaderCell>Situação</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {ordens.map((o) => {
              const pai = paiNoCaminho(o);
              return (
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
                    <NotasEstrutura ordem={o} />
                  </TableCell>
                  {mostrarItem && (
                    <TableCell>
                      <strong>{o.codItem ?? "-"}</strong>
                      {o.descItem && <span className={styles.descricaoLinha}>{o.descItem}</span>}
                    </TableCell>
                  )}
                  <TableCell align="right">{o.nivel ?? "-"}</TableCell>
                  <TableCell>
                    {pai ? (
                      <>
                        {pai.numOrdem}
                        {pai.codItem && <span className={styles.descricaoLinha}>{juntar(pai.codItem, pai.descItem)}</span>}
                      </>
                    ) : (
                      "-"
                    )}
                  </TableCell>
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
                  <TableCell className={styles.semQuebra}>
                    <Prazo ordem={o} />
                  </TableCell>
                  <TableCell>
                    <Situacao codigo={o.situacao} descricao={o.situacaoDesc} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Celular: um cartão por OP, o cartão inteiro é o botão. */}
      <div className={`${styles.somenteCelular} ${styles.listaCartoes}`}>
        {ordens.map((o) => {
          const pai = paiNoCaminho(o);
          return (
            <button key={o.numOrdem} type="button" className={styles.cartaoOp} onClick={() => onAbrir(o)}>
              <span className={styles.cartaoTopo}>
                <strong className={styles.numeroOp}>OP {o.numOrdem}</strong>
                <span className={styles.selos}>
                  {ordemAtrasada(o) && <Badge variant="warning">Atrasada</Badge>}
                  <Situacao codigo={o.situacao} descricao={o.situacaoDesc} />
                </span>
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
                <span>
                  Nível {o.nivel ?? "-"}
                  {pai ? ` · dentro da OP ${pai.numOrdem}${pai.codItem ? ` (${pai.codItem})` : ""}` : ""}
                </span>
                <span>Prazo: {formatarData(prazoOrdem(o))}</span>
                {o.outrosPaisNaEstrutura > 0 && (
                  <span>Atende também {o.outrosPaisNaEstrutura} outra(s) OP(s) desta estrutura</span>
                )}
                {o.compartilhada && <span>Compartilhada com outro equipamento</span>}
              </span>
              <ChevronRight size={18} className={styles.cartaoSeta} aria-hidden />
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ item */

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
