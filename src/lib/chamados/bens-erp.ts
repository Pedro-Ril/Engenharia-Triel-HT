import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { listarEmpresas } from "@/lib/empresas/empresas";
import { fetchMonitorado } from "@/lib/monitoramento/integracao-externa";

/*
 * Bens patrimoniais do ERP (tabela TBEM do Focco), pela API
 * Oracle_Db_FoccoERP -- rotas "Bens patrimoniais" no Swagger:
 *
 *   GET {base}/{cod_emp}/{patrimonio}       consulta exata
 *   GET {base}?cod_emp=&q=&limite=          busca (autocompletar)
 *
 * O patrimônio é a IDENT_INTERNA (a etiqueta, ex. "83Z4E8E"; na empresa 40
 * pode ser texto livre com / e acento -- por isso o encodeURIComponent).
 * O bem é por empresa: cod_emp é o código da empresa do chamado.
 *
 * Só o necessário para o chamado sai daqui (descrição, situação, local,
 * centro de custo, data de aquisição) -- nota de entrada, fornecedor e
 * partes contábeis ficam de fora de propósito.
 */

const API_BENS = "http://proserver.trielht.com.br:1000/api/bens";
/* O ERP responde em 40-110 ms; 8 s cobre lentidão sem prender a abertura do chamado. */
const TEMPO_MAX_MS = 8_000;
const MODULO_CHAVE = "chamados-abrir";

export type SituacaoBemErp = "ATIVO" | "BAIXADO" | "PARCIAL";

/* Tamanho da coluna portal_chamados.patrimonio_descricao (0196). */
export const LIMITE_DESCRICAO_BEM = 1000;

export interface BemErp {
  patrimonio: string;
  /* Resumida (DESC_RES) -- a que aparece na lista da busca. */
  descricao: string;
  /* Completa (DESC_COMP) -- a gravada no chamado. Só vem na consulta exata; na busca é null. */
  descricaoCompleta: string | null;
  situacao: SituacaoBemErp | null;
  local: string | null;
  centroCusto: string | null;
  /* "DD/MM/YYYY", como vem do ERP. */
  dataAquisicao: string | null;
}

export class ErroErpBens extends Error {}

type Bruto = Record<string, unknown>;

function obj(valor: unknown): Bruto | null {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Bruto) : null;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const s = String(valor).trim();
  return s ? s : null;
}

function situacao(valor: unknown): SituacaoBemErp | null {
  const s = texto(valor)?.toUpperCase();
  return s === "ATIVO" || s === "BAIXADO" || s === "PARCIAL" ? s : null;
}

function normalizarBem(bruto: unknown): BemErp | null {
  const b = obj(bruto);
  const patrimonio = texto(b?.patrimonio);
  if (!b || !patrimonio) return null;

  /* O ERP manda espaços duplicados no meio do texto ("BICOS  CORTE"). */
  const completa = texto(b.descricaoCompleta)?.replace(/\s+/g, " ") ?? null;

  return {
    patrimonio,
    descricao: texto(b.descricao) ?? completa ?? "",
    descricaoCompleta: completa,
    situacao: situacao(b.situacao),
    local: texto(obj(b.local)?.descricao),
    centroCusto: texto(obj(b.centroCusto)?.descricao),
    dataAquisicao: texto(b.dataAquisicao),
  };
}

/* Código da empresa no ERP é numérico ("2", "30", "40"); outra coisa nem vai ao ERP. */
function codEmpValido(codEmp: string | null | undefined): string | null {
  const s = (codEmp ?? "").trim();
  return /^\d{1,6}$/.test(s) ? s : null;
}

async function chamarErp(url: string, usuarioId: string | null): Promise<{ status: number; json: Bruto | null }> {
  let resposta: Response;
  try {
    resposta = await fetchMonitorado(
      url,
      { cache: "no-store", signal: AbortSignal.timeout(TEMPO_MAX_MS) },
      { servico: "erp_bens", moduloChave: MODULO_CHAVE, usuarioId }
    );
  } catch (erro) {
    console.error("Erro ao falar com a API do ERP (bens):", erro);
    throw new ErroErpBens("Não foi possível consultar o ERP agora.");
  }

  const json = obj(await resposta.json().catch(() => null));
  return { status: resposta.status, json };
}

/*
 * Consulta exata. null = não existe, entrada que o ERP recusa ou bem
 * totalmente baixado (mesma regra da busca: baixado não entra).
 *
 * Sem empresa (chamado aberto sem login, ou antigo, ficou sem): tenta as
 * empresas cadastradas no portal, uma a uma, e fica com a primeira que
 * tiver o bem -- a etiqueta é quem identifica o equipamento.
 */
export async function consultarBemErp(
  codEmp: string | null | undefined,
  patrimonio: string,
  usuarioId: string | null
): Promise<BemErp | null> {
  const empresa = codEmpValido(codEmp);
  if (empresa) return consultarBemNaEmpresa(empresa, patrimonio, usuarioId);

  const empresas = (await listarEmpresas())
    .filter((item) => item.ativa)
    .map((item) => codEmpValido(item.codigo))
    .filter((codigo): codigo is string => codigo !== null);

  for (const codigo of empresas) {
    const bem = await consultarBemNaEmpresa(codigo, patrimonio, usuarioId);
    if (bem) return bem;
  }

  return null;
}

async function consultarBemNaEmpresa(
  empresa: string,
  patrimonio: string,
  usuarioId: string | null
): Promise<BemErp | null> {
  const codigo = patrimonio.trim();
  if (!codigo || codigo.length > 50) return null;

  const { status, json } = await chamarErp(
    `${API_BENS}/${empresa}/${encodeURIComponent(codigo)}`,
    usuarioId
  );

  if (status === 404 || status === 400) return null;
  if (status !== 200 || !json || json.success === false) {
    throw new ErroErpBens(texto(json?.message) ?? `O ERP respondeu ${status}.`);
  }

  const bem = normalizarBem(json.data);
  return bem && bem.situacao !== "BAIXADO" ? bem : null;
}

/* Busca por trecho do patrimônio, código contábil ou palavras da descrição. */
export async function buscarBensErp(
  codEmp: string | null | undefined,
  termo: string,
  usuarioId: string | null,
  limite = 15
): Promise<BemErp[]> {
  const empresa = codEmpValido(codEmp);
  const q = termo.trim();

  if (!empresa) return [];
  if (q.length < 2 || q.length > 50) {
    throw new ValidationError("Digite de 2 a 50 caracteres para buscar o patrimônio.");
  }

  const url = new URL(API_BENS);
  url.searchParams.set("cod_emp", empresa);
  url.searchParams.set("q", q);
  url.searchParams.set("limite", String(limite));
  /* Bem totalmente baixado não é equipamento em uso: fica fora (baixa parcial de valor continua). */
  url.searchParams.set("incluir_baixados", "false");

  const { status, json } = await chamarErp(url.toString(), usuarioId);

  if (status === 400) throw new ValidationError(texto(json?.message) ?? "O ERP recusou a busca.");
  if (status === 404) return [];
  if (status !== 200 || !json || json.success === false) {
    throw new ErroErpBens(texto(json?.message) ?? `O ERP respondeu ${status}.`);
  }

  const lista = Array.isArray(json.data) ? json.data : [];
  return lista
    .map(normalizarBem)
    .filter((bem): bem is BemErp => bem !== null && bem.situacao !== "BAIXADO");
}

/* Texto gravado no chamado: a descrição completa do ERP (sem ela, a resumida). */
export function descricaoParaGravar(bem: BemErp): string | null {
  const descricao = bem.descricaoCompleta || bem.descricao;
  return descricao ? descricao.slice(0, LIMITE_DESCRICAO_BEM) : null;
}

/*
 * Descrição para gravar no chamado (ver 0195/0196 em db/schema).
 * Nunca lança: ERP fora do ar ou bem não encontrado só deixam o chamado
 * sem descrição -- o patrimônio digitado continua valendo.
 */
export async function descricaoBemParaChamado(
  codEmp: string | null | undefined,
  patrimonio: string | null,
  usuarioId: string | null
): Promise<string | null> {
  if (!patrimonio) return null;

  try {
    const bem = await consultarBemErp(codEmp, patrimonio, usuarioId);
    return bem ? descricaoParaGravar(bem) : null;
  } catch (erro) {
    console.error("Descrição do patrimônio não obtida do ERP:", erro);
    return null;
  }
}
