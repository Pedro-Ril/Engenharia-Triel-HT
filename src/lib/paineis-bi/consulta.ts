import "server-only";

import { ValidationError } from "@/lib/auth/errors";
import {
  CHAVE_SALDO_COMPARATIVO,
  DATASETS_COM_DETALHE,
  DATASETS_COM_NIVEL,
  DATASETS_COM_INTERCOMPANY,
  DIMENSOES_DETALHE,
  DIMENSOES_TEMPO,
  EMPRESAS_BI,
  FILTROS_CRUZADOS_DATASET,
  ROTULOS_DIMENSAO,
  VALORES_FILTRO_CRUZADO,
} from "@/lib/paineis-bi/definicoes";
import type {
  DadosWidget,
  DatasetErp,
  FiltroCruzado,
  FiltrosPainel,
  LinhaDados,
  OpcaoIntercompany,
  OpcaoNivel,
  PainelDefinicao,
  PeriodoWidget,
  ResultadoConsulta,
  ResultadoDetalhe,
  ResultadoIndicador,
  WidgetDefinicao,
  WidgetGrafico,
  WidgetIndicadores,
} from "@/modules/paineis-bi/types/paineis-bi.types";
import {
  dataIsoValida,
  intervaloAnoAnterior,
  intervaloDoMes,
  intervaloDoWidget,
  mesesNoIntervalo,
  type IntervaloDatas,
} from "@/modules/paineis-bi/utils/periodo";

import { consultarDatasetErp, consultarDetalheErp, ErroErpBi, type ConsultaErpBi } from "./erp-bi";
import { metasPorMes, somarMetas } from "./metas";

/*
 * Monta a chamada ao ERP de um widget a partir da DEFINIÇÃO do painel +
 * filtros da tela. Do navegador só entram: período, empresas, intragrupo e
 * os filtros de clique -- todos validados aqui; dataset, agrupamento,
 * métricas e parâmetros fixos vêm sempre do código.
 *
 * Restrição de empresa por usuário (portal_bi_usuarios_empresas) é aplicada
 * AQUI, em toda consulta: sem empresa escolhida, vale a lista permitida (e
 * não "todas"); empresa fora da lista é recusada.
 */

/* O ERP aceita até 120 meses. */
const MAXIMO_MESES = 120;
const LIMITE_PADRAO = 500;
/* Contagem de distintos (ex.: clientes com vencido): o ERP devolve até 5000 grupos. */
const LIMITE_CONTAGEM = 5000;
/* O ERP devolve no máximo 500 documentos por lista. */
const LIMITE_DETALHE = 500;
const CODIGOS_EMPRESA = new Set(EMPRESAS_BI.map((empresa) => empresa.codigo));
/* Código de cliente/representante/item/portador/UF: sem nada que vire outra coisa na URL. */
const CODIGO_VALIDO = /^[A-Za-z0-9._\-/ ]{1,40}$/;
const MAXIMO_FILTROS_CRUZADOS = 6;
const OPCOES_INTERCOMPANY = new Set<OpcaoIntercompany>(["incluir", "excluir", "apenas"]);
const OPCOES_NIVEL = new Set<OpcaoNivel>(["topo", "componente", "todos"]);
const ROTULO_INTERCOMPANY = "Vendas do grupo";
/* Valores de filtro que são grupos de outros (para o clique numa parte valer, ver montarConsulta). */
const GRUPOS_FILTRO: Record<string, Record<string, string[]>> = {
  situacao: { abertas: ["nao_iniciada", "em_producao", "aguardando_encerramento", "sem_roteiro"] },
};

export interface ContextoConsulta {
  usuario: { id: string; samAccountName: string };
  /* null = pode ver todas as empresas. */
  empresasPermitidas: number[] | null;
  atualizar: boolean;
}

export function validarFiltros(
  painel: PainelDefinicao,
  bruto: unknown,
  empresasPermitidas: number[] | null
): FiltrosPainel {
  const o = typeof bruto === "object" && bruto !== null ? (bruto as Record<string, unknown>) : {};

  const dtInicio = typeof o.dtInicio === "string" && o.dtInicio ? o.dtInicio : null;
  const dtFim = typeof o.dtFim === "string" && o.dtFim ? o.dtFim : null;

  if ((dtInicio === null) !== (dtFim === null)) {
    throw new ValidationError("Informe a data inicial e a final do período.");
  }
  if (dtInicio && dtFim) {
    if (!dataIsoValida(dtInicio) || !dataIsoValida(dtFim)) {
      throw new ValidationError("Período inválido.");
    }
    if (dtInicio > dtFim) {
      throw new ValidationError("A data inicial é depois da data final.");
    }
    if (mesesNoIntervalo(dtInicio, dtFim) > MAXIMO_MESES) {
      throw new ValidationError(`O período pode ter no máximo ${MAXIMO_MESES / 12} anos.`);
    }
  } else if (painel.periodo.obrigatorio) {
    throw new ValidationError("Este painel precisa de um período.");
  }

  const permitida = (codigo: number) =>
    CODIGOS_EMPRESA.has(codigo) && (empresasPermitidas === null || empresasPermitidas.includes(codigo));

  const empresas = Array.isArray(o.empresas) ? o.empresas : [];
  const empresasValidas = [...new Set(empresas.map(Number))].filter(permitida);
  if (empresasValidas.length !== empresas.length) {
    throw new ValidationError("Empresa inválida ou sem permissão no filtro.");
  }

  const cruzadosBrutos = Array.isArray(o.cruzados) ? o.cruzados : [];
  if (cruzadosBrutos.length > MAXIMO_FILTROS_CRUZADOS) {
    throw new ValidationError("Filtros demais selecionados nos gráficos.");
  }

  const dimensoesConhecidas = new Set(Object.values(FILTROS_CRUZADOS_DATASET).flatMap((mapa) => Object.keys(mapa)));
  const cruzados: FiltroCruzado[] = cruzadosBrutos.map((item) => {
    const c = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    const dimensao = typeof c.dimensao === "string" ? c.dimensao : "";
    const codigo = typeof c.codigo === "string" ? c.codigo.trim() : "";
    const rotulo = typeof c.rotulo === "string" ? c.rotulo.slice(0, 120) : codigo;

    if (!dimensoesConhecidas.has(dimensao) || !CODIGO_VALIDO.test(codigo)) {
      throw new ValidationError("Filtro de gráfico inválido.");
    }
    if (dimensao === "empresa" && !permitida(Number(codigo))) {
      throw new ValidationError("Empresa sem permissão.");
    }
    return { dimensao, codigo, rotulo };
  });

  let intercompany: OpcaoIntercompany | undefined;
  if (o.intercompany !== undefined && o.intercompany !== null) {
    if (!painel.filtros?.intercompany || !OPCOES_INTERCOMPANY.has(o.intercompany as OpcaoIntercompany)) {
      throw new ValidationError("Filtro de vendas do grupo inválido.");
    }
    intercompany = o.intercompany as OpcaoIntercompany;
  }

  let nivel: OpcaoNivel | undefined;
  if (o.nivel !== undefined && o.nivel !== null) {
    if (!painel.filtros?.nivel || !OPCOES_NIVEL.has(o.nivel as OpcaoNivel)) {
      throw new ValidationError("Filtro de nível inválido.");
    }
    nivel = o.nivel as OpcaoNivel;
  }

  /* Um filtro por dimensão: o clique novo substitui o anterior. */
  const porDimensao = new Map(cruzados.map((filtro) => [filtro.dimensao, filtro]));

  return { dtInicio, dtFim, empresas: empresasValidas, cruzados: [...porDimensao.values()], intercompany, nivel };
}

/* Empresas que a consulta usa: as escolhidas; sem escolha, as permitidas (vazio = todas). */
function empresasEfetivas(filtros: FiltrosPainel, ctx: ContextoConsulta): number[] {
  if (filtros.empresas.length > 0) return filtros.empresas;
  return ctx.empresasPermitidas ?? [];
}

interface OpcoesMontagem {
  dataset: DatasetErp;
  periodo: PeriodoWidget;
  parametros?: Record<string, string>;
  /* Dimensões pedidas ao ERP; a primeira é o eixo (não se filtra por ela). */
  dimensoes: string[];
  metricas: string[];
  limite: number;
  /* Mesmo período do ano anterior (comparação). */
  anoAnterior?: boolean;
  /*
   * Aplica também o clique na dimensão do eixo. Gráfico não se filtra pelo
   * próprio eixo (só destaca), mas uma CONTAGEM sim: clicou num cliente,
   * "clientes com vencido" tem de virar 1 (ou 0).
   */
  filtrarProprioEixo?: boolean;
}

interface Montagem {
  consulta: ConsultaErpBi;
  filtrosIgnorados: string[];
  intervalo: IntervaloDatas | null;
}

function montarConsulta(
  painel: PainelDefinicao,
  filtros: FiltrosPainel,
  ctx: ContextoConsulta,
  opcoes: OpcoesMontagem
): Montagem {
  const mapa = FILTROS_CRUZADOS_DATASET[opcoes.dataset];
  const parametros = new URLSearchParams();
  const filtrosIgnorados: string[] = [];

  let intervalo: IntervaloDatas | null =
    opcoes.periodo === "filtro"
      ? filtros.dtInicio && filtros.dtFim
        ? { dtInicio: filtros.dtInicio, dtFim: filtros.dtFim }
        : null
      : intervaloDoWidget(opcoes.periodo);

  let empresas = empresasEfetivas(filtros, ctx);
  const extras = new Map<string, string>();

  if (filtros.intercompany && filtros.intercompany !== "incluir") {
    if (DATASETS_COM_INTERCOMPANY.has(opcoes.dataset)) extras.set("intercompany", filtros.intercompany);
    else filtrosIgnorados.push(ROTULO_INTERCOMPANY);
  }

  /* Nível da barra (produção); o clique numa fatia de nível, abaixo, vence. */
  if (filtros.nivel && DATASETS_COM_NIVEL.has(opcoes.dataset)) extras.set("nivel", filtros.nivel);

  for (const filtro of filtros.cruzados) {
    /*
     * O gráfico não se filtra pela dimensão do PRÓPRIO EIXO: só destaca o valor
     * clicado (senão sobraria uma barra só). A série (ex.: empresa nas colunas
     * por mês) filtra normalmente -- clicou em Usitec, a pilha mostra só Usitec.
     */
    if (!opcoes.filtrarProprioEixo && opcoes.dimensoes[0] === filtro.dimensao) continue;

    const parametro = mapa[filtro.dimensao];
    const rotulo = ROTULOS_DIMENSAO[filtro.dimensao] ?? filtro.dimensao;

    if (!parametro) {
      filtrosIgnorados.push(rotulo);
      continue;
    }

    if (parametro === "periodo") {
      /* Indicador de período fixo ("Faturamento do mês") não muda com o clique num mês. */
      if (opcoes.periodo !== "filtro") {
        filtrosIgnorados.push(rotulo);
        continue;
      }
      const mes = intervaloDoMes(filtro.codigo);
      if (mes) intervalo = mes;
      continue;
    }

    if (parametro === "cod_emp") {
      empresas = [Number(filtro.codigo)];
      continue;
    }

    const traducao = VALORES_FILTRO_CRUZADO[`${opcoes.dataset}.${filtro.dimensao}`];
    if (traducao) {
      const valor = traducao[filtro.codigo.toUpperCase()];
      if (!valor) {
        filtrosIgnorados.push(rotulo);
        continue;
      }
      extras.set(parametro, valor);
      continue;
    }

    extras.set(parametro, filtro.codigo);
  }

  if (intervalo && opcoes.anoAnterior) intervalo = intervaloAnoAnterior(intervalo);

  if (intervalo) {
    parametros.set("dt_inicio", intervalo.dtInicio);
    parametros.set("dt_fim", intervalo.dtFim);
  } else if (painel.periodo.obrigatorio && opcoes.periodo === "filtro") {
    throw new ValidationError("Este painel precisa de um período.");
  }

  if (empresas.length > 0) parametros.set("cod_emp", empresas.join(","));
  if (opcoes.dimensoes.length > 0) parametros.set("agrupar", opcoes.dimensoes.join(","));
  parametros.set("limite", String(opcoes.limite));

  for (const [chave, valor] of extras) parametros.set(chave, valor);
  /*
   * Parâmetro fixo da definição (ex.: situacao=liberado) vence o do clique --
   * exceto quando o fixo é um GRUPO e o clique é parte dele (fixo
   * situacao=abertas + clique em "Em produção" = em_producao).
   */
  for (const [chave, valor] of Object.entries(opcoes.parametros ?? {})) {
    if (chave === "cod_emp") continue;
    const doClique = extras.get(chave);
    if (doClique && GRUPOS_FILTRO[chave]?.[valor]?.includes(doClique)) continue;
    parametros.set(chave, valor);
  }

  /*
   * Empresa fixa na definição (ex.: ranking só da Usitec) NUNCA amplia o que
   * o usuário pode ver: cruza com as empresas da consulta (filtro, clique ou
   * restrição do usuário). Sem interseção, o widget não tem o que mostrar.
   */
  const empresaFixa = opcoes.parametros?.cod_emp;
  if (empresaFixa) {
    const fixas = empresaFixa.split(",").map(Number);
    const permitidas = empresas.length > 0 ? fixas.filter((codigo) => empresas.includes(codigo)) : fixas;
    if (permitidas.length === 0) {
      throw new ValidationError("Este gráfico é de uma empresa que está fora do filtro de empresas.");
    }
    parametros.set("cod_emp", permitidas.join(","));
  }

  if (ctx.atualizar) parametros.set("atualizar", "true");

  return {
    consulta: { dataset: opcoes.dataset, parametros, dimensoes: opcoes.dimensoes, metricas: opcoes.metricas },
    filtrosIgnorados,
    intervalo,
  };
}

function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ValidationError) return erro.message;
  if (erro instanceof ErroErpBi) return erro.message;
  return "Não foi possível consultar o ERP agora.";
}

/* Mesma consulta pedida por vários indicadores sai uma vez só. */
function chaveDaConsulta(consulta: ConsultaErpBi): string {
  return `${consulta.dataset}?${consulta.parametros.toString()}`;
}

export async function carregarDadosWidget(
  painel: PainelDefinicao,
  widget: WidgetDefinicao,
  filtros: FiltrosPainel,
  ctx: ContextoConsulta,
  /* Só estes indicadores (ex.: o número de destaque do card da vitrine). */
  somenteItens?: string[]
): Promise<DadosWidget> {
  if (widget.tipo === "indicadores") return carregarIndicadores(painel, widget, filtros, ctx, somenteItens);
  if (widget.tipo !== "ranking" && widget.fontes?.length) return carregarComparativo(painel, widget, filtros, ctx);

  const dimensoes = [widget.agrupar, ...(widget.tipo !== "ranking" && widget.serie ? [widget.serie] : [])];
  const { consulta, filtrosIgnorados, intervalo } = montarConsulta(painel, filtros, ctx, {
    dataset: widget.dataset,
    periodo: widget.periodo ?? "filtro",
    parametros: widget.parametros,
    dimensoes,
    metricas: widget.metricas.map((metrica) => metrica.chave),
    limite: widget.limite ?? LIMITE_PADRAO,
  });

  const [resultadoErp, metas] = await Promise.all([
    consultarDatasetErp(consulta, ctx.usuario),
    widget.tipo !== "ranking" && widget.meta && intervalo
      ? metasPorMes(intervalo, empresasDaConsulta(consulta))
      : Promise.resolve(undefined),
  ]);

  const resultado = reordenar(widget, resultadoErp);
  return { widgetId: widget.id, resultado, metas, filtrosIgnorados, geradoEm: resultado.geradoEm };
}

/*
 * O ERP ordena, corta o limite e calcula a curva ABC pela 1ª métrica do
 * dataset (ex.: peças). Widget com `ordenarPor` (horas por centro, quantidade
 * por operador) é reordenado aqui pela métrica que ele mostra, com o ABC
 * recalculado sobre as linhas que voltaram e o corte em `exibir`.
 */
function reordenar(widget: WidgetDefinicao, resultado: ResultadoConsulta): ResultadoConsulta {
  if (widget.tipo === "indicadores" || !widget.ordenarPor) return resultado;
  const metrica = widget.ordenarPor;
  const valor = (linha: LinhaDados) => linha.metricas[metrica] ?? 0;

  let linhas = [...resultado.linhas].sort((a, b) => valor(b) - valor(a));

  if (widget.tipo === "ranking" && widget.curvaAbc) {
    const total = linhas.reduce((soma, linha) => soma + Math.max(valor(linha), 0), 0);
    let acumulado = 0;
    linhas = linhas.map((linha) => {
      const percentual = total > 0 ? (Math.max(valor(linha), 0) / total) * 100 : 0;
      acumulado += percentual;
      const classe = acumulado <= 80 + 1e-9 || percentual === acumulado ? "A" : acumulado <= 95 + 1e-9 ? "B" : "C";
      return {
        ...linha,
        percentual: Math.round(percentual * 100) / 100,
        percentualAcumulado: Math.round(acumulado * 100) / 100,
        classe,
      };
    });
  }

  const exibir = widget.tipo !== "ranking" ? widget.exibir : undefined;
  const cortado = exibir !== undefined && linhas.length > exibir;
  if (cortado) linhas = linhas.slice(0, exibir);

  return { ...resultado, linhas, total: linhas.length, possuiMais: resultado.possuiMais || cortado };
}

/* Empresas efetivamente consultadas (inclui o clique numa empresa); vazio = todas. */
function empresasDaConsulta(consulta: ConsultaErpBi): number[] {
  const valor = consulta.parametros.get("cod_emp");
  return valor ? valor.split(",").map(Number) : [];
}

/*
 * Indicadores: uma chamada por combinação diferente de dataset/período/
 * parâmetros (os "do período" saem todos da mesma chamada, em `totais`).
 * Um indicador que falha não derruba os outros.
 */
async function carregarIndicadores(
  painel: PainelDefinicao,
  widgetCompleto: WidgetIndicadores,
  filtros: FiltrosPainel,
  ctx: ContextoConsulta,
  somenteItens?: string[]
): Promise<DadosWidget> {
  /* Recorte de itens: os pedidos + o que um calculado pedido precisa (saldo = a receber - a pagar). */
  let widget = widgetCompleto;
  if (somenteItens?.length) {
    const ids = new Set(somenteItens);
    for (const item of widgetCompleto.itens) {
      if (ids.has(item.id) && item.calculo) {
        ids.add(item.calculo.mais);
        ids.add(item.calculo.menos);
      }
    }
    widget = { ...widgetCompleto, itens: widgetCompleto.itens.filter((item) => ids.has(item.id)) };
    if (widget.itens.length === 0) throw new ValidationError("Indicador não encontrado.");
  }

  const chamadas = new Map<string, Promise<ResultadoConsulta>>();
  const ignorados = new Set<string>();
  let geradoEm: string | null = null;

  const consultar = (montagem: Montagem) => {
    const chave = chaveDaConsulta(montagem.consulta);
    if (!chamadas.has(chave)) {
      chamadas.set(
        chave,
        consultarDatasetErp(montagem.consulta, ctx.usuario).then((resultado) => {
          if (resultado.geradoEm && (!geradoEm || resultado.geradoEm < geradoEm)) geradoEm = resultado.geradoEm;
          return resultado;
        })
      );
    }
    return chamadas.get(chave) as Promise<ResultadoConsulta>;
  };

  const indicadores: Record<string, ResultadoIndicador> = {};

  await Promise.all(
    widget.itens
      .filter((item) => item.fonte !== "calculo")
      .map(async (item) => {
        try {
          const opcoes: OpcoesMontagem = {
            dataset: item.dataset ?? widget.dataset,
            periodo: item.periodo ?? widget.periodo ?? "filtro",
            parametros: { ...widget.parametros, ...item.parametros },
            dimensoes: [],
            metricas: [],
            limite: 1,
          };
          if (item.fonte === "contagem" && item.contar) {
            /* Quantos clientes/fornecedores/itens distintos o recorte tem: linhas do agrupamento. */
            const contagem = montarConsulta(painel, filtros, ctx, {
              ...opcoes,
              dimensoes: [item.contar],
              limite: LIMITE_CONTAGEM,
              filtrarProprioEixo: true,
            });
            contagem.filtrosIgnorados.forEach((rotulo) => ignorados.add(rotulo));
            const resultado = await consultar(contagem);
            /* O ERP só devolve grupo com saldo no recorte -- cada linha é um cliente/fornecedor. */
            indicadores[item.id] = { valor: resultado.linhas.length, erro: null };
            return;
          }

          const montagem = montarConsulta(painel, filtros, ctx, opcoes);
          montagem.filtrosIgnorados.forEach((rotulo) => ignorados.add(rotulo));

          if (item.fonte === "meta") {
            const [meta, realizado] = await Promise.all([
              montagem.intervalo ? somarMetas(montagem.intervalo, empresasDaConsulta(montagem.consulta)) : null,
              consultar(montagem),
            ]);
            const feito = realizado.totais[item.metrica] ?? null;
            indicadores[item.id] = {
              valor: meta,
              erro: null,
              atingido: meta && meta > 0 && feito !== null ? (feito / meta) * 100 : null,
            };
            return;
          }

          const comparacao = item.comparar ? montarConsulta(painel, filtros, ctx, { ...opcoes, anoAnterior: true }) : null;
          const [atual, anterior] = await Promise.all([
            consultar(montagem),
            comparacao && comparacao.intervalo ? consultar(comparacao) : Promise.resolve(null),
          ]);

          indicadores[item.id] = {
            valor: atual.totais[item.metrica] ?? null,
            erro: null,
            ...(anterior && comparacao?.intervalo
              ? {
                  anterior: anterior.totais[item.metrica] ?? null,
                  anoAnterior: Number(comparacao.intervalo.dtInicio.slice(0, 4)),
                }
              : {}),
          };
        } catch (falha) {
          console.error(`Indicador ${item.id} do painel ${painel.chave} falhou:`, falha);
          indicadores[item.id] = { valor: null, erro: mensagemDeErro(falha) };
        }
      })
  );

  /* Calculados (ex.: saldo = a receber - a pagar) depois que os outros chegaram. */
  for (const item of widget.itens.filter((indicador) => indicador.fonte === "calculo" && indicador.calculo)) {
    const mais = indicadores[item.calculo!.mais];
    const menos = indicadores[item.calculo!.menos];
    const temOsDois =
      mais?.valor !== null && mais?.valor !== undefined && menos?.valor !== null && menos?.valor !== undefined;
    if (!temOsDois) {
      indicadores[item.id] = { valor: null, erro: mais?.erro ?? menos?.erro ?? null };
    } else if (item.calculo!.tipo === "razao") {
      /* Razão em %: sem base (0) não há percentual. */
      indicadores[item.id] = { valor: menos!.valor ? (mais!.valor! / menos!.valor!) * 100 : null, erro: null };
    } else {
      indicadores[item.id] = { valor: mais!.valor! - menos!.valor!, erro: null };
    }
  }

  return {
    widgetId: widget.id,
    indicadores,
    /* Indicador de período fixo ignorar o clique no mês é esperado -- não vale aviso. */
    filtrosIgnorados: [...ignorados].filter((rotulo) => !rotulo.startsWith("Mês")),
    geradoEm,
  };
}

/*
 * Gráfico comparativo: uma consulta por fonte (cada uma no seu dataset),
 * juntadas pelo código da dimensão do eixo. Opcionalmente uma linha de saldo
 * (fonte A - fonte B), acumulada na ordem do eixo.
 */
async function carregarComparativo(
  painel: PainelDefinicao,
  widget: WidgetGrafico,
  filtros: FiltrosPainel,
  ctx: ContextoConsulta
): Promise<DadosWidget> {
  const fontes = widget.fontes ?? [];
  const montagens = fontes.map((fonte) =>
    montarConsulta(painel, filtros, ctx, {
      dataset: fonte.dataset,
      periodo: widget.periodo ?? "filtro",
      parametros: { ...widget.parametros, ...fonte.parametros },
      dimensoes: [widget.agrupar],
      metricas: [fonte.metrica],
      limite: widget.limite ?? LIMITE_PADRAO,
    })
  );

  const resultados = await Promise.all(montagens.map((montagem) => consultarDatasetErp(montagem.consulta, ctx.usuario)));

  const linhas = new Map<string, LinhaDados>();
  resultados.forEach((resultado, indice) => {
    const fonte = fontes[indice];
    for (const linha of resultado.linhas) {
      const eixo = linha.dimensoes[widget.agrupar];
      if (!eixo) continue;
      const atual = linhas.get(eixo.codigo) ?? {
        dimensoes: { [widget.agrupar]: eixo },
        metricas: Object.fromEntries(fontes.map((item) => [item.id, 0])),
        percentual: null,
        percentualAcumulado: null,
        classe: null,
      };
      atual.metricas[fonte.id] = (atual.metricas[fonte.id] ?? 0) + (linha.metricas[fonte.metrica] ?? 0);
      linhas.set(eixo.codigo, atual);
    }
  });

  const lista = [...linhas.values()];
  const codigo = (linha: LinhaDados) => linha.dimensoes[widget.agrupar]?.codigo ?? "";
  if (DIMENSOES_TEMPO.has(widget.agrupar)) {
    lista.sort((a, b) => codigo(a).localeCompare(codigo(b)));
  } else if (widget.agrupar === "faixa") {
    lista.sort((a, b) => Number(codigo(a)) - Number(codigo(b)));
  } else {
    const primeira = fontes[0]?.id;
    lista.sort((a, b) => (b.metricas[primeira] ?? 0) - (a.metricas[primeira] ?? 0));
  }

  if (widget.saldo) {
    let acumulado = 0;
    for (const linha of lista) {
      const diferenca = (linha.metricas[widget.saldo.mais] ?? 0) - (linha.metricas[widget.saldo.menos] ?? 0);
      acumulado += diferenca;
      linha.metricas[CHAVE_SALDO_COMPARATIVO] = widget.saldo.acumulado ? acumulado : diferenca;
    }
  }

  const totais: Record<string, number | null> = {};
  resultados.forEach((resultado, indice) => {
    totais[fontes[indice].id] = resultado.totais[fontes[indice].metrica] ?? null;
  });

  const geradoEm = resultados.map((resultado) => resultado.geradoEm).filter((valor): valor is string => Boolean(valor)).sort()[0] ?? null;

  return {
    widgetId: widget.id,
    resultado: {
      linhas: lista,
      totais,
      total: lista.length,
      possuiMais: resultados.some((resultado) => resultado.possuiMais),
      geradoEm,
      doCache: resultados.every((resultado) => resultado.doCache),
    },
    filtrosIgnorados: [...new Set(montagens.flatMap((montagem) => montagem.filtrosIgnorados))],
    geradoEm,
  };
}

/*
 * Lista de documentos de um recorte clicado num ranking (cliente,
 * fornecedor, item ou representante), com os MESMOS filtros do painel
 * (período, empresas, cliques, intragrupo) -- a soma bate com o agregado.
 */
export async function carregarDetalhe(
  painel: PainelDefinicao,
  widget: WidgetDefinicao,
  filtros: FiltrosPainel,
  ctx: ContextoConsulta,
  dimensao: string,
  codigo: string
): Promise<ResultadoDetalhe> {
  if (widget.tipo === "indicadores" || (widget.tipo !== "ranking" && widget.fontes?.length)) {
    throw new ValidationError("Este gráfico não tem lista de documentos.");
  }
  if (!DATASETS_COM_DETALHE.has(widget.dataset) || !DIMENSOES_DETALHE.has(dimensao) || dimensao !== widget.agrupar) {
    throw new ValidationError("Este gráfico não tem lista de documentos.");
  }
  const parametro = FILTROS_CRUZADOS_DATASET[widget.dataset][dimensao];
  if (!parametro || !CODIGO_VALIDO.test(codigo)) {
    throw new ValidationError("Recorte inválido para a lista de documentos.");
  }

  const { consulta, filtrosIgnorados } = montarConsulta(painel, filtros, ctx, {
    dataset: widget.dataset,
    periodo: widget.periodo ?? "filtro",
    parametros: widget.parametros,
    dimensoes: [],
    metricas: [],
    limite: LIMITE_DETALHE,
  });
  consulta.parametros.set(parametro, codigo);

  const resultado = await consultarDetalheErp(widget.dataset, consulta.parametros, ctx.usuario);
  return { ...resultado, filtrosIgnorados };
}
