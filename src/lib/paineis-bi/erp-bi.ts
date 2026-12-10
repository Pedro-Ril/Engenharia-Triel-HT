import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import { cabecalhoUsuarioErp } from "@/lib/erp/usuario-erp";
import { fetchMonitorado } from "@/lib/monitoramento/integracao-externa";
import { EMPRESAS_BI } from "@/lib/paineis-bi/definicoes";
import type {
  ColunaDetalhe,
  DatasetErp,
  LinhaDados,
  ResultadoConsulta,
  ResultadoDetalhe,
  TipoColunaDetalhe,
  ValorCelulaDetalhe,
  ValorDimensao,
} from "@/modules/paineis-bi/types/paineis-bi.types";

/*
 * Datasets de BI da API Oracle_Db_FoccoERP:
 *
 *   GET {base}/{dataset}?cod_emp=&dt_inicio=&dt_fim=&agrupar=&limite=&atualizar=
 *
 * Cada dataset é um SQL fixo e revisado na API (com as regras de negócio
 * do Agile BI); o portal só escolhe período, empresa, agrupamento e
 * filtros de uma lista permitida -- valor fora dela volta 400. A API
 * guarda cache de 10 min; "atualizar=true" ignora o cache.
 *
 * Faturamento e contas a pagar/receber são dados sensíveis: a resposta de
 * sucesso NÃO vai para o log de chamadas externas (respostaSomenteEmFalha).
 */

/* ERP_BI_URL troca o endereço (ex.: um ERP simulado para testar a tela sem dado real). */
const API_BI = process.env.ERP_BI_URL?.trim() || "http://proserver.trielht.com.br:1000/api/bi";
/* O ERP responde em 75-750 ms (1 ms do cache); 20 s cobre consulta pesada sem prender a tela para sempre. */
const TEMPO_MAX_MS = 20_000;
const MODULO_CHAVE = "paineis-bi";

export class ErroErpBi extends Error {}

type Bruto = Record<string, unknown>;

function obj(valor: unknown): Bruto | null {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Bruto) : null;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const s = String(valor).replace(/\s+/g, " ").trim();
  return s ? s : null;
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

/* Dimensão de cadastro vem {codigo, descricao}; de tempo, texto ("2026-03"). */
function valorDimensao(bruto: unknown): ValorDimensao {
  const o = obj(bruto);
  if (o) {
    const codigo = texto(o.codigo) ?? texto(o.descricao) ?? "";
    return { codigo, rotulo: texto(o.descricao) ?? (codigo || "(sem descrição)") };
  }
  const s = texto(bruto) ?? "";
  return { codigo: s, rotulo: s || "(vazio)" };
}

/*
 * Empresa: o ERP manda a razão social ("TRIEL-HT INDUSTRIAL E PARTICIPACOES
 * S/A MATRIZ" e "TRIEL HT INDUSTRIAL E PARTICIPACOES S.A" -- iguais quando
 * cortadas na legenda). Troca pelo nome curto do grupo (Matriz, Filial...).
 */
const NOME_CURTO_EMPRESA = new Map(EMPRESAS_BI.map((empresa) => [String(empresa.codigo), empresa.nome]));

/* Dimensões cujo "descricao" vem como código cru do filtro ("previsao", "devolucao"). */
const ROTULOS_CODIGO: Record<string, Record<string, string>> = {
  natureza: {
    receber: "A receber",
    pagar: "A pagar",
    adiantamento: "Adiantamento",
    previsao: "Previsão",
    devolucao: "Devolução",
    perda: "Perda",
  },
};

/*
 * Grupo sem valor ({codigo: null, descricao: null}): na Triel a máquina e o
 * operador só vêm nos apontamentos via API, então "sem máquina" é a maior
 * fatia -- mostrar com nome, não esconder (e não deixa clicar: código vazio).
 */
const ROTULO_VAZIO: Record<string, string> = {
  maquina: "Sem máquina",
  operador: "Sem operador",
  cliente: "Sem cliente",
  centro: "Sem centro de trabalho",
  representante: "Sem representante",
  portador: "Sem portador",
  item: "Sem item",
};

function valorDaDimensao(dimensao: string, bruto: unknown): ValorDimensao {
  const valor = valorDimensao(bruto);
  if (!valor.codigo && (valor.rotulo === "(sem descrição)" || valor.rotulo === "(vazio)")) {
    return { codigo: "", rotulo: ROTULO_VAZIO[dimensao] ?? "Não informado" };
  }
  if (dimensao === "empresa") {
    const curto = NOME_CURTO_EMPRESA.get(valor.codigo);
    if (curto) return { codigo: valor.codigo, rotulo: curto };
  }
  const rotulo = ROTULOS_CODIGO[dimensao]?.[valor.codigo.toLowerCase()];
  if (rotulo) return { codigo: valor.codigo, rotulo };
  return valor;
}

function normalizarLinha(bruto: unknown, dimensoes: string[], metricas: string[]): LinhaDados | null {
  const o = obj(bruto);
  if (!o) return null;

  return {
    dimensoes: Object.fromEntries(dimensoes.map((dim) => [dim, valorDaDimensao(dim, o[dim])])),
    metricas: Object.fromEntries(metricas.map((m) => [m, numero(o[m])])),
    percentual: numero(o.percentual),
    percentualAcumulado: numero(o.percentualAcumulado),
    classe: texto(o.classe),
  };
}

function veioDoCache(cache: unknown): boolean {
  if (typeof cache === "boolean") return cache;
  const o = obj(cache);
  if (o) return o.hit === true || o.doCache === true || o.origem === "cache";
  return typeof cache === "string" && /hit|cache/i.test(cache);
}

export interface ConsultaErpBi {
  dataset: DatasetErp;
  parametros: URLSearchParams;
  dimensoes: string[];
  metricas: string[];
}

/* Chamada comum (agregado e detalhe): erro do ERP vira ErroErpBi/ValidationError com mensagem legível. */
async function chamarApiBi(
  caminho: string,
  parametros: URLSearchParams,
  usuario: { id: string; samAccountName: string }
): Promise<Bruto> {
  const url = `${API_BI}/${caminho}?${parametros.toString()}`;

  let resposta: Response;
  try {
    resposta = await fetchMonitorado(
      url,
      {
        cache: "no-store",
        headers: cabecalhoUsuarioErp(usuario.samAccountName),
        signal: AbortSignal.timeout(TEMPO_MAX_MS),
      },
      { servico: "erp_bi", moduloChave: MODULO_CHAVE, usuarioId: usuario.id, respostaSomenteEmFalha: true }
    );
  } catch (erro) {
    console.error("Erro ao falar com a API do ERP (BI):", erro);
    throw new ErroErpBi("Não foi possível consultar o ERP agora.");
  }

  const json = obj(await resposta.json().catch(() => null));

  if (resposta.status === 400) {
    /* A definição do painel pediu algo que o dataset não aceita: é bug nosso, não do usuário. */
    console.error(`ERP (BI) recusou ${caminho}:`, json?.message ?? json?.error);
    throw new ValidationError(texto(json?.message) ?? texto(json?.error) ?? "O ERP recusou a consulta.");
  }

  /* 404 sem JSON = a API do ERP não tem a rota (serviço sem as rotas de BI), não "dado não encontrado". */
  if (resposta.status === 404 && !json) {
    throw new ErroErpBi("Os dados de BI ainda não estão disponíveis no ERP. Avise a TI.");
  }

  if (!resposta.ok || !json || json.success === false) {
    throw new ErroErpBi(texto(json?.message) ?? texto(json?.error) ?? `O ERP respondeu ${resposta.status}.`);
  }

  return json;
}

export async function consultarDatasetErp(
  consulta: ConsultaErpBi,
  usuario: { id: string; samAccountName: string }
): Promise<ResultadoConsulta> {
  const json = await chamarApiBi(consulta.dataset, consulta.parametros, usuario);

  const totaisBrutos = obj(json.totais) ?? {};
  const linhas = (Array.isArray(json.data) ? json.data : [])
    .map((linha) => normalizarLinha(linha, consulta.dimensoes, consulta.metricas))
    .filter((linha): linha is LinhaDados => linha !== null);

  return {
    linhas,
    totais: Object.fromEntries(Object.entries(totaisBrutos).map(([chave, valor]) => [chave, numero(valor)])),
    total: numero(json.total) ?? linhas.length,
    possuiMais: json.possuiMais === true,
    geradoEm: texto(json.geradoEm),
    doCache: veioDoCache(json.cache),
  };
}

const TIPOS_COLUNA = new Set<TipoColunaDetalhe>(["texto", "data", "moeda", "numero", "booleano", "cadastro"]);

function celula(coluna: ColunaDetalhe, bruto: unknown): ValorCelulaDetalhe {
  if (bruto === null || bruto === undefined) return null;
  switch (coluna.tipo) {
    case "cadastro":
      return valorDaDimensao(coluna.id, bruto);
    case "moeda":
    case "numero":
      return numero(bruto);
    case "booleano":
      return bruto === true || bruto === "S" || bruto === 1;
    default:
      return texto(bruto);
  }
}

/*
 * Lista de documentos (notas, pedidos, títulos) de um recorte:
 *   GET {base}/{dataset}/detalhe?<mesmos parâmetros do agregado>&limite=
 * O ERP descreve as colunas (id, descrição, tipo); o portal só formata.
 */
export async function consultarDetalheErp(
  dataset: DatasetErp,
  parametros: URLSearchParams,
  usuario: { id: string; samAccountName: string }
): Promise<Omit<ResultadoDetalhe, "filtrosIgnorados">> {
  const json = await chamarApiBi(`${dataset}/detalhe`, parametros, usuario);

  const colunas: ColunaDetalhe[] = (Array.isArray(json.colunas) ? json.colunas : [])
    .map((bruto) => {
      const coluna = obj(bruto);
      const id = texto(coluna?.id);
      const tipo = texto(coluna?.tipo) as TipoColunaDetalhe | null;
      if (!id || !tipo || !TIPOS_COLUNA.has(tipo)) return null;
      return { id, descricao: texto(coluna?.descricao) ?? id, tipo };
    })
    .filter((coluna): coluna is ColunaDetalhe => coluna !== null);

  const linhas = (Array.isArray(json.data) ? json.data : []).map((bruto) => {
    const linha = obj(bruto) ?? {};
    return Object.fromEntries(colunas.map((coluna) => [coluna.id, celula(coluna, linha[coluna.id])]));
  });

  const totaisBrutos = obj(json.totais) ?? {};
  return {
    colunas,
    linhas,
    totais: Object.fromEntries(Object.entries(totaisBrutos).map(([chave, valor]) => [chave, numero(valor)])),
    total: numero(json.total) ?? linhas.length,
    possuiMais: json.possuiMais === true,
    geradoEm: texto(json.geradoEm),
  };
}
