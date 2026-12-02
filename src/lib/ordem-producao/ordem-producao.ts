import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { fetchMonitorado } from "@/lib/monitoramento/integracao-externa";
import { montarOrdensEncontradas, type LinhaEstrutura } from "@/lib/ordem-producao/estrutura-equipamento";
import type {
  ApontamentoOrdem,
  BuscaEquipamento,
  DemandaOrdem,
  OperacaoRoteiroOrdem,
  OrdemPai,
  OrdemProducaoCabecalho,
  OrdemProducaoDetalhe,
  OrdemProducaoResumo,
  OrdensAbertas,
  PedidoOrdem,
  RaizEquipamento,
  RecursoOrdem,
} from "@/modules/ordem-producao/types/ordemProducao.types";

/*
 * Consulta Ordem de Produção (Utilitários): só leitura, na API Oracle do
 * ERP (porta 1000, rotas /api/ordem-producao -- Swagger em /api-docs,
 * tag "Ordem de produção"). Duas buscas:
 *   - por número da OP -> detalhe (ordem, demandas, roteiro, apontamentos),
 *     em qualquer situação;
 *   - por código do item (exato, ou início com * no fim) -> só as OPs em
 *     aberto (TORDENS.FINAL = 0), resumidas, no máximo 200;
 *   - por equipamento + item -> as OPs do item na estrutura de OPs do
 *     equipamento, com o caminho desde a raiz (ver estrutura-equipamento.ts).
 * Sempre na empresa do usuário logado (codEmpresaDoUsuario).
 *
 * Quem chama o ERP é o servidor do Portal (nunca o navegador). Os campos
 * são lidos sem diferenciar maiúscula de minúscula e o que faltar vira
 * null -- a tela aguenta campo a menos se o ERP mudar.
 */

const API_ERP = "http://proserver.trielht.com.br:1000/api/ordem-producao";
const TEMPO_MAX_ERP_MS = 60_000;
const MODULO_CHAVE = "consulta-ordem-producao";

export class ErroErpOrdemProducao extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErroErpOrdemProducao";
  }
}

/* ------------------------------------------------------------------ leitura tolerante */

type Registro = Map<string, unknown>;

function registro(valor: unknown): Registro {
  const mapa: Registro = new Map();
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    for (const [chave, v] of Object.entries(valor)) mapa.set(chave.toLowerCase(), v);
  }
  return mapa;
}

function bruto(r: Registro, nomes: string[]): unknown {
  for (const nome of nomes) {
    const v = r.get(nome);
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

function texto(r: Registro, ...nomes: string[]): string | null {
  const v = bruto(r, nomes);
  if (v === null || typeof v === "object") return null;
  const s = String(v).trim();
  return s ? s : null;
}

function numero(r: Registro, ...nomes: string[]): number | null {
  const v = bruto(r, nomes);
  if (v === null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = Number(String(v).trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function booleano(r: Registro, nome: string): boolean {
  const v = r.get(nome);
  return v === true || v === 1 || v === "S" || v === "1";
}

function lista(valor: unknown): Registro[] {
  return Array.isArray(valor) ? valor.map(registro) : [];
}

/* ------------------------------------------------------------------ mapeamento */

function paraRecursos(valor: unknown): RecursoOrdem[] {
  return lista(valor).map((r) => ({ codRecurso: texto(r, "cod_recurso"), descRecurso: texto(r, "desc_recurso") }));
}

function paraResumo(r: Registro): OrdemProducaoResumo {
  return {
    codEmp: numero(r, "cod_emp"),
    empresa: texto(r, "empresa"),
    numOrdem: texto(r, "num_ordem") ?? "",
    codItem: texto(r, "cod_item"),
    descItem: texto(r, "desc_item"),
    unidMed: texto(r, "unid_med"),
    qtde: numero(r, "qtde"),
    qtdeProduzida: numero(r, "qtde_produzida"),
    qtdeSaldo: numero(r, "qtde_saldo"),
    qtdeConcluidaUltimaOperacao: numero(r, "qtde_concluida_ultima_operacao"),
    qtdeAguardandoEntrada: numero(r, "qtde_aguardando_entrada"),
    situacao: texto(r, "situacao"),
    situacaoDesc: texto(r, "situacao_desc"),
    tipo: texto(r, "tipo"),
    tipoDesc: texto(r, "tipo_desc"),
    dtEmissao: texto(r, "dt_emissao"),
    dtInicioPrev: texto(r, "dt_inicio_prev"),
    dtFimPrev: texto(r, "dt_fim_prev"),
    dtEntrega: texto(r, "dt_entrega"),
    numPedido: texto(r, "num_pedido"),
    cliente: texto(r, "cliente"),
    qtdePedidos: numero(r, "qtde_pedidos"),
  };
}

function paraCabecalho(r: Registro): OrdemProducaoCabecalho {
  const responsavel = registro(r.get("responsavel"));
  const ordensPai: OrdemPai[] = lista(r.get("ordens_pai")).map((p) => ({
    numOrdem: texto(p, "num_ordem"),
    codItem: texto(p, "cod_item"),
    situacao: texto(p, "situacao"),
  }));
  const pedidos: PedidoOrdem[] = lista(r.get("pedidos")).map((p) => ({
    numPedido: texto(p, "num_pedido"),
    numItem: texto(p, "num_item"),
    codCliente: texto(p, "cod_cliente"),
    cliente: texto(p, "cliente"),
  }));
  const nomeResponsavel = [texto(responsavel, "matricula"), texto(responsavel, "nome")].filter(Boolean).join(" - ");
  return {
    ...paraResumo(r),
    qtdeRefugo: numero(r, "qtde_refugo"),
    dtLiberacao: texto(r, "dt_liberacao"),
    dtInicioReal: texto(r, "dt_inicio_real"),
    dtUltimoApontamento: texto(r, "dt_ultimo_apontamento"),
    lote: texto(r, "lote"),
    almoxarifado: texto(r, "almoxarifado"),
    descAlmoxarifado: texto(r, "desc_almoxarifado"),
    responsavel: nomeResponsavel || null,
    criadaPor: texto(r, "criada_por"),
    observacao: texto(r, "observacao"),
    observacaoInspecao: texto(r, "observacao_inspecao"),
    ordensPai,
    pedidos,
  };
}

function paraDemanda(r: Registro): DemandaOrdem {
  return {
    seq: texto(r, "seq"),
    codItem: texto(r, "cod_item"),
    descItem: texto(r, "desc_item"),
    unidMed: texto(r, "unid_med"),
    qtdeNecessaria: numero(r, "qtde_necessaria"),
    qtdeAtendida: numero(r, "qtde_atendida"),
    qtdeSaldo: numero(r, "qtde_saldo"),
    almoxarifado: texto(r, "almoxarifado"),
    descAlmoxarifado: texto(r, "desc_almoxarifado"),
    seqOperacao: texto(r, "seq_operacao"),
    codOperacao: texto(r, "cod_operacao"),
    dtDemanda: texto(r, "dt_demanda"),
    situacao: texto(r, "situacao"),
  };
}

function paraOperacao(r: Registro): OperacaoRoteiroOrdem {
  return {
    seq: texto(r, "seq"),
    codOperacao: texto(r, "cod_operacao"),
    descOperacao: texto(r, "desc_operacao"),
    codCentroTrabalho: texto(r, "cod_centro_trabalho"),
    descCentroTrabalho: texto(r, "desc_centro_trabalho"),
    recursos: paraRecursos(r.get("recursos")),
    unidTempo: texto(r, "unid_tempo"),
    tempoSetupPrevMin: numero(r, "tempo_setup_prev_min"),
    tempoOperacaoPrevMin: numero(r, "tempo_operacao_prev_min"),
    tempoApontadoMin: numero(r, "tempo_apontado_min"),
    qtdePrevista: numero(r, "qtde_prevista"),
    qtdeBoa: numero(r, "qtde_boa"),
    qtdeRefugo: numero(r, "qtde_refugo"),
    qtdeApontamentos: numero(r, "qtde_apontamentos"),
    situacao: texto(r, "situacao"),
    observacao: texto(r, "observacao"),
    dtInicioReal: texto(r, "dt_inicio_real"),
    dtFimReal: texto(r, "dt_fim_real"),
  };
}

function paraApontamento(r: Registro): ApontamentoOrdem {
  return {
    id: texto(r, "id"),
    seqOperacao: texto(r, "seq_operacao"),
    codOperacao: texto(r, "cod_operacao"),
    descOperacao: texto(r, "desc_operacao"),
    dtApontamento: texto(r, "dt_apontamento"),
    dtInicio: texto(r, "dt_inicio"),
    dtFim: texto(r, "dt_fim"),
    tempoMin: numero(r, "tempo_min"),
    tempo: numero(r, "tempo"),
    unidTempo: texto(r, "unid_tempo"),
    qtdeBoa: numero(r, "qtde_boa"),
    qtdeRefugo: numero(r, "qtde_refugo"),
    tipo: texto(r, "tipo"),
    tipoDesc: texto(r, "tipo_desc"),
    tempoParadaMaquina: numero(r, "tempo_parada_maquina"),
    finalizaOperacao: booleano(r, "finaliza_operacao"),
    matricula: texto(r, "matricula"),
    operador: texto(r, "operador"),
    recursos: paraRecursos(r.get("recursos")),
    origem: texto(r, "origem"),
    registradoPor: texto(r, "registrado_por"),
  };
}

function paraDetalhe(valor: unknown): OrdemProducaoDetalhe {
  const r = registro(valor);
  /* Aceita o cabeçalho dentro de "ordem" ou solto no próprio objeto. */
  const ordem = r.has("ordem") ? registro(r.get("ordem")) : r;
  return {
    ordem: paraCabecalho(ordem),
    demandas: lista(r.get("demandas")).map(paraDemanda),
    roteiro: lista(r.get("roteiro")).map(paraOperacao),
    apontamentos: lista(r.get("apontamentos")).map(paraApontamento),
  };
}

/* ------------------------------------------------------------------ chamada */

interface RespostaErp {
  success?: boolean;
  message?: string;
  data?: unknown;
  total?: number;
  limite?: number;
  limite_atingido?: boolean;
}

/* GET no ERP; 404 = nada encontrado (null). Falha de rede ou recusa vira ErroErpOrdemProducao. */
async function consultarErp(caminho: string, params: Record<string, string>, usuarioId: string): Promise<RespostaErp | null> {
  const url = new URL(`${API_ERP}${caminho}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  let resposta: Response;
  try {
    resposta = await fetchMonitorado(
      url.toString(),
      { cache: "no-store", signal: AbortSignal.timeout(TEMPO_MAX_ERP_MS) },
      { servico: "erp_ordem_producao", moduloChave: MODULO_CHAVE, usuarioId }
    );
  } catch (erro) {
    console.error("Erro ao falar com a API do ERP (ordem de produção):", erro);
    throw new ErroErpOrdemProducao("Não foi possível falar com o ERP. Tente novamente em instantes.");
  }

  if (resposta.status === 404) return null;
  const json = (await resposta.json().catch(() => null)) as RespostaErp | null;
  /* 400 do ERP é entrada recusada (ex.: código curto demais) -- a mensagem dele serve ao usuário. */
  if (resposta.status === 400) throw new ValidationError(json?.message || "O ERP recusou a consulta.");
  if (!resposta.ok || !json || json.success === false) {
    throw new ErroErpOrdemProducao(json?.message || `O ERP respondeu ${resposta.status}.`);
  }
  return json;
}

function comoLista(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  return data ? [data] : [];
}

/* ------------------------------------------------------------------ validação */

export function validarNumeroOrdem(valor: string | null): string {
  const numeroOrdem = (valor ?? "").trim();
  if (!/^\d{1,12}$/.test(numeroOrdem)) {
    throw new ValidationError("Informe o número da ordem de produção (só números).");
  }
  return numeroOrdem;
}

/* Exato, ou o início do código com * no fim (pelo menos 3 caracteres antes) -- regra da API do ERP. */
export function validarCodigoItem(valor: string | null): string {
  const codigo = (valor ?? "").trim();
  if (!codigo) throw new ValidationError("Informe o código do item.");
  if (codigo.length > 50) throw new ValidationError("Código do item: no máximo 50 caracteres.");
  const asteriscos = codigo.split("*").length - 1;
  if (asteriscos > 1 || (asteriscos === 1 && !codigo.endsWith("*"))) {
    throw new ValidationError("Use o * só no fim, para buscar pelo início do código (ex.: 2638*).");
  }
  if (asteriscos === 1 && codigo.length - 1 < 3) {
    throw new ValidationError("Para buscar pelo início do código, informe pelo menos 3 caracteres antes do *.");
  }
  return codigo;
}

/* Nº do carro / nº de série do equipamento -- regra da API do ERP: até 40 caracteres, sem # nem *. */
export function validarNumeroEquipamento(valor: string | null): string {
  const numeroEquipamento = (valor ?? "").trim();
  if (!numeroEquipamento) throw new ValidationError("Informe o número do equipamento.");
  if (numeroEquipamento.length > 40) throw new ValidationError("Número do equipamento: no máximo 40 caracteres.");
  if (/[#*]/.test(numeroEquipamento)) throw new ValidationError("O número do equipamento não pode ter # nem *.");
  return numeroEquipamento;
}

/*
 * A consulta é sempre na empresa do usuário: o "Código de empresa" do
 * cadastro dele no Portal (portal_usuarios.codigo_empresa) é o cod_emp do
 * ERP (2 = TRIEL-HT, 30 = USITEC, 40 = Versátil). Nunca vem do navegador.
 */
export function codEmpresaDoUsuario(usuario: { codigoEmpresa: string | null }): number {
  const cod = Number((usuario.codigoEmpresa ?? "").trim());
  if (!Number.isInteger(cod) || cod <= 0) {
    throw new ValidationError(
      "Seu usuário não tem empresa vinculada no Portal. Peça ao TI para preencher o código da empresa no seu cadastro."
    );
  }
  return cod;
}

/* ------------------------------------------------------------------ consultas */

/* OPs em aberto do item na empresa, na ordem do ERP (entrega; sem ela, fim previsto). */
export async function listarOrdensAbertasPorItem(codItem: string, codEmp: number, usuarioId: string): Promise<OrdensAbertas> {
  const json = await consultarErp("/abertas", { cod_emp: String(codEmp), cod_item: codItem }, usuarioId);
  const ordens = comoLista(json?.data)
    .map((d) => paraResumo(registro(d)))
    .filter((o) => o.numOrdem);
  return {
    ordens,
    total: typeof json?.total === "number" ? json.total : ordens.length,
    limite: typeof json?.limite === "number" ? json.limite : null,
    limiteAtingido: json?.limite_atingido === true,
  };
}

/*
 * OPs do item dentro da estrutura do equipamento (raiz pelo nº do carro /
 * nº de série do configurador, descendo pelas OPs filhas até o fim), cada
 * uma com o caminho desde a raiz. null = o equipamento não tem OP na
 * empresa. A árvore inteira (até 3.000 linhas) fica aqui no servidor.
 */
export async function buscarItemNoEquipamento(
  numEquipamento: string,
  codItem: string,
  codEmp: number,
  usuarioId: string
): Promise<BuscaEquipamento | null> {
  const json = await consultarErp(
    `/equipamento/${encodeURIComponent(numEquipamento)}`,
    { cod_emp: String(codEmp), cod_item: codItem },
    usuarioId
  );
  const dados = comoLista(json?.data).map(registro)[0];
  if (!dados) return null;

  const raizes: RaizEquipamento[] = lista(dados.get("raizes"))
    .map((r) => ({
      numOrdem: texto(r, "num_ordem") ?? "",
      codItem: texto(r, "cod_item"),
      descItem: texto(r, "desc_item"),
      mascara: texto(r, "mascara"),
      caracteristica: texto(r, "caracteristica"),
      vinculo: texto(r, "vinculo"),
      lote: texto(r, "lote"),
      loteCompartilhado: booleano(r, "lote_compartilhado"),
      situacao: texto(r, "situacao"),
      totalOrdens: numero(r, "total_ordens"),
    }))
    .filter((r) => r.numOrdem);

  const linhas: LinhaEstrutura[] = lista(dados.get("ordens")).map((r) => ({
    ordem: paraResumo(r),
    numOrdemPai: texto(r, "num_ordem_pai"),
    nivel: numero(r, "nivel"),
    paiForaDaArvore: booleano(r, "pai_fora_da_arvore"),
    compartilhada: booleano(r, "compartilhada"),
    bateCodItem: booleano(r, "bate_cod_item"),
  }));
  const queBatem = Array.isArray(dados.get("ordens_bate_cod_item"))
    ? (dados.get("ordens_bate_cod_item") as unknown[]).map((v) => String(v).trim()).filter(Boolean)
    : [];

  return {
    numEquipamento: texto(dados, "num_equipamento") ?? numEquipamento,
    codItem,
    raizes,
    totalOrdens: numero(dados, "total_ordens") ?? new Set(linhas.map((l) => l.ordem.numOrdem)).size,
    limite: numero(dados, "limite"),
    limiteAtingido: booleano(dados, "limite_atingido"),
    encontradas: montarOrdensEncontradas(linhas, queBatem),
  };
}

/* Detalhe da OP na empresa, em qualquer situação; null se não existir. */
export async function buscarOrdemProducao(
  numOrdem: string,
  codEmp: number,
  usuarioId: string
): Promise<OrdemProducaoDetalhe | null> {
  const json = await consultarErp(`/${encodeURIComponent(numOrdem)}`, { cod_emp: String(codEmp) }, usuarioId);
  return comoLista(json?.data).map(paraDetalhe).find((d) => d.ordem.numOrdem) ?? null;
}
