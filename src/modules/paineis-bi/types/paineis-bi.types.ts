/*
 * Painéis BI (/paineis) -- tipos compartilhados entre servidor e tela.
 *
 * Um painel é uma DEFINIÇÃO no código (src/lib/paineis-bi/definicoes.ts):
 * quais widgets ele tem e, para cada um, qual dataset da API do ERP
 * (/api/bi/{dataset}) consultar e como. O navegador nunca escolhe dataset,
 * dimensão ou métrica: pede "dados do widget X do painel Y" com os filtros
 * da tela, e o servidor monta a chamada a partir da definição.
 */

export type AreaPainel = "Comercial" | "Financeiro" | "Suprimentos" | "Produção" | "Controladoria";

export type FormatoValor = "moeda" | "numero" | "percentual" | "dias" | "horas";

/* Datasets do ERP (rotas /api/bi/{dataset} da API Oracle_Db_FoccoERP). */
export type DatasetErp =
  | "faturamento"
  | "faturamento-liquido"
  | "devolucoes"
  | "pedidos"
  | "carteira"
  | "contas-receber"
  | "contas-pagar"
  | "ordens"
  | "producao"
  | "carga";

/* Vendas para empresas do próprio grupo (Usitec -> Triel etc.). */
export type OpcaoIntercompany = "incluir" | "excluir" | "apenas";

/* Produção: produto final (OP de topo), componente ou tudo. */
export type OpcaoNivel = "topo" | "componente" | "todos";

/* Período da tela. "todos" só existe em painel cujo período é opcional. */
export type PresetPeriodo =
  | "mes_atual"
  | "mes_anterior"
  | "ano_atual"
  | "ultimos_12_meses"
  | "todos"
  | "personalizado";

/*
 * Período de um widget/indicador:
 *  - "filtro": o da barra de filtros (padrão);
 *  - "mes_atual"/"ano_atual": fixo, independente da barra (ex.: card "Faturamento do mês");
 *  - "proximos_12_meses": do mês atual a +11 meses (vencimentos futuros);
 *  - "nenhum": sem período (saldo em aberto de tudo).
 */
export type PeriodoWidget =
  | "filtro"
  | "mes_atual"
  | "ano_atual"
  | "proximos_30_dias"
  | "proximos_90_dias"
  | "proximos_12_meses"
  | "nenhum";

export interface MetricaWidget {
  chave: string;
  rotulo: string;
  formato: FormatoValor;
}

export interface IndicadorDefinicao {
  id: string;
  rotulo: string;
  /* Métrica do dataset (ignorada quando `fonte` é "meta" ou "calculo"). */
  metrica: string;
  formato: FormatoValor;
  /* Dataset deste indicador, quando diferente do widget (ex.: % devolução no painel de devoluções). */
  dataset?: DatasetErp;
  periodo?: PeriodoWidget;
  /* Parâmetros fixos extras para este indicador (ex.: { situacao: "vencido" }). */
  parametros?: Record<string, string>;
  /* Texto curto abaixo do valor (ex.: "pedidos liberados e bloqueados"). */
  dica?: string;
  /* Destaque de status (vencido = danger). */
  variante?: "neutral" | "info" | "success" | "warning" | "danger";
  /*
   * Compara com o MESMO período do ano anterior ("+12,3% vs 2025"). Só
   * faz sentido em fluxo (faturamento, pedidos, devoluções), nunca em saldo
   * (contas a receber/pagar não têm foto do passado).
   */
  comparar?: boolean;
  /*
   * De onde vem o valor:
   *  - "erp" (padrão): totais do dataset;
   *  - "meta": soma das metas cadastradas no portal para o período e as
   *    empresas; `metrica` + `dataset` dizem qual realizado comparar (% atingido);
   *  - "contagem": quantas linhas o agrupamento por `contar` devolve;
   *  - "calculo": conta entre dois outros indicadores do mesmo widget --
   *    "diferenca" (mais - menos, padrão) ou "razao" (mais / menos x 100, em %).
   */
  fonte?: "erp" | "meta" | "calculo" | "contagem";
  /* fonte "contagem": quantos valores distintos desta dimensão o recorte tem (ex.: clientes com título vencido). */
  contar?: string;
  calculo?: { mais: string; menos: string; tipo?: "diferenca" | "razao" };
}

/* Uma série de um gráfico comparativo (cada uma de um dataset), juntadas pela dimensão do eixo. */
export interface FonteComparativa {
  id: string;
  rotulo: string;
  dataset: DatasetErp;
  metrica: string;
  formato: FormatoValor;
  parametros?: Record<string, string>;
}

interface WidgetBase {
  id: string;
  /* Aba do painel em que o widget aparece (painel com `secoes`); sem aba = em todas. */
  secao?: string;
  titulo: string;
  descricao?: string;
  dataset: DatasetErp;
  periodo?: PeriodoWidget;
  parametros?: Record<string, string>;
  /* Em colunas do grid de 12: "inteira" (12), "metade" (6), "terco" (4). */
  largura?: "inteira" | "metade" | "terco";
}

export interface WidgetIndicadores extends WidgetBase {
  tipo: "indicadores";
  itens: IndicadorDefinicao[];
}

export interface WidgetGrafico extends WidgetBase {
  tipo: "colunas" | "barras" | "pizza" | "linha";
  /* Dimensão do eixo (ou das fatias). */
  agrupar: string;
  /* Segunda dimensão: vira uma série por valor (colunas empilhadas / linhas). */
  serie?: string;
  /* Uma ou duas métricas; com `serie`, só a primeira é usada. */
  metricas: MetricaWidget[];
  limite?: number;
  /* Ordena por valor (ranking) em vez da ordem que vem do ERP. */
  ordenarPorValor?: boolean;
  /*
   * O ERP ordena e corta o "limite" pela 1ª métrica DO DATASET (ex.: peças).
   * Quando o gráfico mostra outra (ex.: horas por centro), o portal ordena por
   * esta métrica -- peça `limite` alto (todos os grupos) e use `exibir`.
   */
  ordenarPor?: string;
  /* Quantos mostrar depois de ordenar (ex.: os 12 maiores). */
  exibir?: number;
  /*
   * Gráfico comparativo: uma série por fonte (ex.: a receber x a pagar),
   * cada uma de um dataset, juntadas pela dimensão `agrupar`. Com fontes,
   * `metricas` lista as mesmas séries (chave = id da fonte) para tabela e
   * exportação.
   */
  fontes?: FonteComparativa[];
  /* Linha de saldo (fonte `mais` menos fonte `menos`), acumulada se pedido. */
  saldo?: { rotulo: string; mais: string; menos: string; acumulado?: boolean };
  /* Linha com a meta mensal cadastrada no portal (eixo por mês). */
  meta?: boolean;
}

export interface WidgetRanking extends WidgetBase {
  tipo: "ranking";
  agrupar: string;
  metricas: MetricaWidget[];
  limite?: number;
  /* Mostra percentual, acumulado e classe ABC (o ERP calcula com uma dimensão só). */
  curvaAbc?: boolean;
  /*
   * Ordem e curva ABC por esta métrica, recalculadas no portal (o ERP faz pela
   * 1ª métrica do dataset). Peça `limite` alto: o ABC é sobre o que voltou.
   */
  ordenarPor?: string;
}

export type WidgetDefinicao = WidgetIndicadores | WidgetGrafico | WidgetRanking;

export interface PainelDefinicao {
  chave: string;
  titulo: string;
  descricao: string;
  area: AreaPainel;
  icone: string;
  periodo: {
    obrigatorio: boolean;
    padrao: PresetPeriodo;
    /* Como o período é aplicado neste painel (aparece na tela). */
    referencia: string;
  };
  /*
   * Abas do painel (ex.: Visão geral | Inadimplência | A vencer). Cada
   * widget diz a sua em `secao`. Filtros e cliques valem para todas as
   * abas; só a aba aberta é consultada e exportada.
   */
  secoes?: { id: string; titulo: string; descricao?: string }[];
  /* Filtros extras da barra deste painel. */
  filtros?: {
    intercompany?: boolean;
    /* Filtro "Nível" (produção), com o valor com que o painel abre. */
    nivel?: OpcaoNivel;
  };
  /*
   * Número principal do painel, mostrado no card da vitrine (/paineis):
   * um indicador do widget de indicadores, no período padrão do painel.
   */
  destaque?: { widget: string; indicador: string };
  widgets: WidgetDefinicao[];
}

/* ---- Estado administrável + permissão ---- */

export interface PainelResumo {
  chave: string;
  titulo: string;
  descricao: string;
  area: AreaPainel;
  icone: string;
  ativo: boolean;
  ordem: number;
}

export interface PainelAdmin extends PainelResumo {
  usuariosComAcesso: number;
  acessos30Dias: number;
  ultimoAcessoEm: string | null;
}

export interface PermissaoPainelBi {
  id: string;
  painelChave: string;
  usuarioId: string;
  usuarioNome: string;
  criadoEm: string;
}

/* ---- Filtros enviados pela tela ---- */

/* Filtro vindo de um clique num gráfico (dimensão + código do valor clicado). */
export interface FiltroCruzado {
  dimensao: string;
  codigo: string;
  rotulo: string;
}

export interface FiltrosPainel {
  /* YYYY-MM-DD; ambos null = sem período (só em painel de período opcional). */
  dtInicio: string | null;
  dtFim: string | null;
  /* Códigos de empresa do ERP; vazio = todas (as que o usuário pode ver). */
  empresas: number[];
  cruzados: FiltroCruzado[];
  /* Só em painel com filtros.intercompany; ausente = "incluir" (padrão do ERP). */
  intercompany?: OpcaoIntercompany;
  /* Só em painel com filtros.nivel. */
  nivel?: OpcaoNivel;
}

/* ---- Resposta normalizada de um widget ---- */

export interface ValorDimensao {
  codigo: string;
  rotulo: string;
}

export interface LinhaDados {
  /* Valor de cada dimensão pedida em `agrupar`. */
  dimensoes: Record<string, ValorDimensao>;
  metricas: Record<string, number | null>;
  percentual: number | null;
  percentualAcumulado: number | null;
  classe: string | null;
}

export interface ResultadoConsulta {
  linhas: LinhaDados[];
  totais: Record<string, number | null>;
  /* Linhas DEVOLVIDAS (não o total de grupos existentes); possuiMais diz se havia mais. */
  total: number;
  possuiMais: boolean;
  geradoEm: string | null;
  doCache: boolean;
}

export interface ResultadoIndicador {
  valor: number | null;
  erro: string | null;
  /* Mesmo período do ano anterior (indicador com `comparar`). */
  anterior?: number | null;
  /* Ano do período comparado (para o texto "vs 2025"). */
  anoAnterior?: number | null;
  /* Indicador de meta: realizado / meta, em %. */
  atingido?: number | null;
}

export interface DadosWidget {
  widgetId: string;
  /* Para "indicadores": um resultado por indicador (id do indicador). */
  indicadores?: Record<string, ResultadoIndicador>;
  resultado?: ResultadoConsulta;
  /* Gráfico com `meta`: meta somada por mês ("2026-03" -> valor). */
  metas?: Record<string, number>;
  /* Filtros cruzados que este widget NÃO conseguiu aplicar (dataset sem o filtro). */
  filtrosIgnorados: string[];
  geradoEm: string | null;
}

/* ---- Detalhamento (lista de documentos de um cliente/fornecedor/item) ---- */

export type TipoColunaDetalhe = "texto" | "data" | "moeda" | "numero" | "booleano" | "cadastro";

export interface ColunaDetalhe {
  id: string;
  descricao: string;
  tipo: TipoColunaDetalhe;
}

/* Valor de uma célula já normalizado: cadastro vira {codigo, rotulo}. */
export type ValorCelulaDetalhe = string | number | boolean | ValorDimensao | null;

export interface ResultadoDetalhe {
  colunas: ColunaDetalhe[];
  linhas: Record<string, ValorCelulaDetalhe>[];
  /* Métricas do agregado do MESMO recorte (todas as linhas, mesmo com possuiMais). */
  totais: Record<string, number | null>;
  total: number;
  possuiMais: boolean;
  geradoEm: string | null;
  filtrosIgnorados: string[];
}

export interface EmpresaBi {
  codigo: number;
  nome: string;
}

/* ---- Administração: empresas por usuário, metas, exportações ---- */

export interface EmpresasUsuarioBi {
  usuarioId: string;
  /* Vazio = todas. */
  empresas: number[];
}

export interface MetaBi {
  ano: number;
  mes: number;
  codEmp: number;
  valor: number;
}

export interface ExportacaoBi {
  id: string;
  painelChave: string;
  usuarioNome: string;
  formato: "pdf" | "excel";
  filtros: string | null;
  exportadoEm: string;
}
