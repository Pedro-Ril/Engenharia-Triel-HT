import type {
  DatasetErp,
  EmpresaBi,
  PainelDefinicao,
  WidgetDefinicao,
} from "@/modules/paineis-bi/types/paineis-bi.types";

/*
 * Catálogo dos Painéis BI (/paineis). Compartilhado entre servidor (monta a
 * chamada ao ERP) e tela (desenha os widgets) -- por isso sem "server-only".
 *
 * Painel novo: acrescente aqui com uma chave nova. Ele nasce INATIVO (só
 * administradores veem, com selo DEV) até ser ativado em Administração >
 * Painéis BI, onde também se libera quem vê.
 *
 * As regras de negócio (o que é receita, o que é título a receber de
 * verdade etc.) moram nos datasets da API do ERP, não aqui -- foram
 * escritas lá com as mesmas regras do Agile BI, para os números baterem.
 */

/*
 * O que cada dataset do ERP aceita como filtro vindo de um clique num
 * gráfico: dimensão clicada -> parâmetro da API. "periodo" = a dimensão é
 * de tempo e o clique vira dt_inicio/dt_fim daquele mês. Dimensão fora do
 * mapa não filtra aquele dataset (o widget avisa "não filtrado por ...").
 */
export const FILTROS_CRUZADOS_DATASET: Record<DatasetErp, Record<string, string>> = {
  faturamento: {
    mes: "periodo",
    empresa: "cod_emp",
    cliente: "cod_cli",
    representante: "cod_rep",
    item: "cod_item",
    uf: "uf",
    intercompany: "intercompany",
  },
  "faturamento-liquido": {
    mes: "periodo",
    empresa: "cod_emp",
    cliente: "cod_cli",
    representante: "cod_rep",
    item: "cod_item",
    uf: "uf",
    intercompany: "intercompany",
  },
  devolucoes: {
    mes: "periodo",
    empresa: "cod_emp",
    cliente: "cod_cli",
    representante: "cod_rep",
    item: "cod_item",
    intercompany: "intercompany",
  },
  pedidos: {
    mes: "periodo",
    empresa: "cod_emp",
    cliente: "cod_cli",
    representante: "cod_rep",
    item: "cod_item",
    situacao: "situacao",
  },
  carteira: {
    mes_entrega: "periodo",
    empresa: "cod_emp",
    cliente: "cod_cli",
    representante: "cod_rep",
    item: "cod_item",
    situacao: "situacao",
  },
  "contas-receber": {
    mes_vencimento: "periodo",
    empresa: "cod_emp",
    cliente: "cod_cli",
    representante: "cod_rep",
    portador: "cod_por",
  },
  "contas-pagar": {
    mes_vencimento: "periodo",
    empresa: "cod_emp",
    fornecedor: "cod_for",
    portador: "cod_por",
  },
};

/*
 * Quando o código que a dimensão devolve não é o valor que o filtro aceita:
 * a situação da carteira vem "LIB"/"BLQ" (código do ERP), mas o filtro é
 * situacao=liberado|bloqueado. Código fora do mapa não filtra.
 */
export const VALORES_FILTRO_CRUZADO: Record<string, Record<string, string>> = {
  situacao: { LIB: "liberado", BLQ: "bloqueado" },
  /* Clique em "Empresas do grupo" = só vendas intragrupo; em "Clientes externos" = sem elas. */
  intercompany: { GRUPO: "apenas", EXTERNO: "excluir" },
};

/*
 * Datasets com lista de documentos (GET /api/bi/{dataset}/detalhe) e as
 * dimensões que servem de recorte para abri-la (o ERP exige cliente,
 * fornecedor, item ou representante -- ou período curto).
 */
export const DATASETS_COM_DETALHE = new Set<DatasetErp>([
  "faturamento",
  "devolucoes",
  "pedidos",
  "carteira",
  "contas-receber",
  "contas-pagar",
]);
export const DIMENSOES_DETALHE = new Set(["cliente", "fornecedor", "item", "representante"]);

/* Métrica calculada dos gráficos comparativos (fonte A - fonte B), desenhada como linha. */
export const CHAVE_SALDO_COMPARATIVO = "saldo";

/* Datasets que aceitam o filtro intercompany (vendas entre empresas do grupo). */
export const DATASETS_COM_INTERCOMPANY = new Set<DatasetErp>(["faturamento", "faturamento-liquido", "devolucoes"]);

export const ROTULOS_INTERCOMPANY: Record<string, string> = {
  incluir: "Incluir vendas entre empresas do grupo",
  excluir: "Só clientes externos",
  apenas: "Só vendas entre empresas do grupo",
};

/* Dimensões de tempo: vêm como "2026-03" (mês) ou "2026" (ano). */
export const DIMENSOES_TEMPO = new Set(["ano", "mes", "dia", "mes_entrega", "mes_vencimento"]);

export const ROTULOS_DIMENSAO: Record<string, string> = {
  ano: "Ano",
  mes: "Mês",
  dia: "Dia",
  mes_entrega: "Mês de entrega",
  mes_vencimento: "Mês de vencimento",
  empresa: "Empresa",
  cliente: "Cliente",
  fornecedor: "Fornecedor",
  representante: "Representante",
  item: "Item",
  uf: "UF",
  tipo_nota: "Tipo de nota",
  divisao: "Divisão",
  situacao: "Situação",
  origem: "Origem",
  faixa: "Faixa de vencimento",
  portador: "Portador",
  tipo_documento: "Tipo de documento",
  natureza: "Natureza",
  intercompany: "Tipo de cliente",
};

/*
 * Empresas do grupo no ERP (cod_emp), na ordem do seletor. Nomes curtos
 * iguais aos da DRE do Agile BI.
 */
export const EMPRESAS_BI: EmpresaBi[] = [
  { codigo: 2, nome: "Triel-HT Matriz" },
  { codigo: 10, nome: "Triel-HT Filial" },
  { codigo: 25, nome: "Triel-HT ES" },
  { codigo: 30, nome: "Usitec" },
  { codigo: 40, nome: "Versátil" },
];

const faturamento: PainelDefinicao = {
  chave: "comercial-faturamento",
  titulo: "Faturamento",
  descricao: "Faturamento bruto e líquido, devoluções, meta, evolução mensal e curva ABC de clientes e representantes.",
  area: "Comercial",
  icone: "Receipt",
  periodo: {
    obrigatorio: true,
    padrao: "ultimos_12_meses",
    referencia: "data de emissão da nota",
  },
  filtros: { intercompany: true },
  destaque: { widget: "indicadores", indicador: "bruto" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset: "faturamento-liquido",
      largura: "inteira",
      itens: [
        { id: "bruto", rotulo: "Faturamento bruto", metrica: "bruto", formato: "moeda", comparar: true },
        { id: "liquido", rotulo: "Faturamento líquido", metrica: "liquido", formato: "moeda", comparar: true },
        {
          id: "meta",
          rotulo: "Meta do período",
          metrica: "valor",
          dataset: "faturamento",
          formato: "moeda",
          fonte: "meta",
          dica: "faturamento bruto",
        },
        { id: "notas", rotulo: "Notas emitidas", metrica: "notas", dataset: "faturamento", formato: "numero", comparar: true },
        { id: "clientes", rotulo: "Clientes faturados", metrica: "clientes", dataset: "faturamento", formato: "numero", comparar: true },
      ],
    },
    {
      id: "por-mes",
      tipo: "colunas",
      titulo: "Faturamento por mês",
      descricao: "Bruto, por empresa, com a linha da meta. Clique num mês para filtrar o painel.",
      dataset: "faturamento",
      largura: "inteira",
      agrupar: "mes",
      serie: "empresa",
      metricas: [{ chave: "valor", rotulo: "Faturamento", formato: "moeda" }],
      limite: 1000,
      meta: true,
    },
    {
      id: "por-empresa",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset: "faturamento",
      largura: "terco",
      agrupar: "empresa",
      metricas: [{ chave: "valor", rotulo: "Faturamento", formato: "moeda" }],
    },
    {
      id: "por-tipo-cliente",
      tipo: "pizza",
      titulo: "Clientes externos x grupo",
      descricao: "Vendas entre empresas do grupo (ex.: Usitec para a Triel).",
      dataset: "faturamento",
      largura: "terco",
      agrupar: "intercompany",
      metricas: [{ chave: "valor", rotulo: "Faturamento", formato: "moeda" }],
    },
    {
      id: "por-uf",
      tipo: "barras",
      titulo: "Por estado (UF)",
      dataset: "faturamento",
      largura: "terco",
      agrupar: "uf",
      metricas: [{ chave: "valor", rotulo: "Faturamento", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
    {
      id: "abc-clientes",
      tipo: "ranking",
      titulo: "Curva ABC de clientes",
      dataset: "faturamento",
      largura: "metade",
      agrupar: "cliente",
      metricas: [
        { chave: "valor", rotulo: "Faturamento", formato: "moeda" },
        { chave: "notas", rotulo: "Notas", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "abc-representantes",
      tipo: "ranking",
      titulo: "Curva ABC de representantes",
      dataset: "faturamento",
      largura: "metade",
      agrupar: "representante",
      metricas: [
        { chave: "valor", rotulo: "Faturamento", formato: "moeda" },
        { chave: "clientes", rotulo: "Clientes", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "itens",
      tipo: "ranking",
      titulo: "Itens mais faturados",
      dataset: "faturamento",
      largura: "inteira",
      agrupar: "item",
      metricas: [
        { chave: "valor", rotulo: "Faturamento", formato: "moeda" },
        { chave: "quantidade", rotulo: "Quantidade", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ],
};

const carteira: PainelDefinicao = {
  chave: "comercial-carteira",
  titulo: "Carteira de pedidos",
  descricao: "Saldo a faturar dos pedidos em aberto: atrasos, liberados x bloqueados, entregas por mês e clientes.",
  area: "Comercial",
  icone: "ClipboardList",
  periodo: {
    obrigatorio: false,
    padrao: "todos",
    referencia: "data de entrega do pedido",
  },
  destaque: { widget: "indicadores", indicador: "valor" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset: "carteira",
      largura: "inteira",
      itens: [
        { id: "valor", rotulo: "Saldo a faturar", metrica: "valor", formato: "moeda", dica: "líquido, com IPI" },
        { id: "atrasado", rotulo: "Atrasado", metrica: "valorAtrasado", formato: "moeda", variante: "danger" },
        { id: "liberado", rotulo: "Liberado", metrica: "valor", formato: "moeda", parametros: { situacao: "liberado" } },
        {
          id: "bloqueado",
          rotulo: "Bloqueado",
          metrica: "valor",
          formato: "moeda",
          parametros: { situacao: "bloqueado" },
          variante: "warning",
        },
        { id: "pedidos", rotulo: "Pedidos em aberto", metrica: "pedidos", formato: "numero" },
        {
          id: "orcamentos",
          rotulo: "Orçamentos em aberto",
          metrica: "valor",
          formato: "moeda",
          parametros: { tipo: "orcamento" },
        },
      ],
    },
    {
      id: "por-mes-entrega",
      tipo: "colunas",
      titulo: "Saldo por mês de entrega",
      descricao: "Liberado x bloqueado. Clique num mês para filtrar o painel.",
      dataset: "carteira",
      largura: "inteira",
      agrupar: "mes_entrega",
      serie: "situacao",
      metricas: [{ chave: "valor", rotulo: "Saldo a faturar", formato: "moeda" }],
      limite: 1000,
    },
    {
      id: "por-empresa",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset: "carteira",
      largura: "terco",
      agrupar: "empresa",
      metricas: [{ chave: "valor", rotulo: "Saldo a faturar", formato: "moeda" }],
    },
    {
      id: "por-situacao",
      tipo: "pizza",
      titulo: "Liberado x bloqueado",
      descricao: "Clique numa fatia para ver só os pedidos liberados ou só os bloqueados.",
      dataset: "carteira",
      largura: "terco",
      agrupar: "situacao",
      metricas: [{ chave: "valor", rotulo: "Saldo a faturar", formato: "moeda" }],
    },
    {
      id: "por-origem",
      tipo: "barras",
      titulo: "Por origem",
      dataset: "carteira",
      largura: "terco",
      agrupar: "origem",
      metricas: [{ chave: "valor", rotulo: "Saldo a faturar", formato: "moeda" }],
      ordenarPorValor: true,
    },
    {
      id: "abc-clientes",
      tipo: "ranking",
      titulo: "Clientes com maior saldo",
      dataset: "carteira",
      largura: "metade",
      agrupar: "cliente",
      metricas: [
        { chave: "valor", rotulo: "Saldo", formato: "moeda" },
        { chave: "valorAtrasado", rotulo: "Atrasado", formato: "moeda" },
        { chave: "pedidos", rotulo: "Pedidos", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "abc-representantes",
      tipo: "ranking",
      titulo: "Representantes",
      dataset: "carteira",
      largura: "metade",
      agrupar: "representante",
      metricas: [
        { chave: "valor", rotulo: "Saldo", formato: "moeda" },
        { chave: "valorAtrasado", rotulo: "Atrasado", formato: "moeda" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ],
};

/* Contas a receber e a pagar têm a mesma estrutura; muda o "outro lado" e a natureza padrão. */
function painelFinanceiro(lado: "receber" | "pagar"): PainelDefinicao {
  const receber = lado === "receber";
  const dataset: DatasetErp = receber ? "contas-receber" : "contas-pagar";
  const parte = receber ? "cliente" : "fornecedor";
  const rotuloParte = receber ? "Clientes" : "Fornecedores";

  const widgets: WidgetDefinicao[] = [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset,
      largura: "inteira",
      itens: [
        { id: "saldo", rotulo: receber ? "Saldo a receber" : "Saldo a pagar", metrica: "saldo", formato: "moeda" },
        { id: "vencido", rotulo: "Vencido", metrica: "vencido", formato: "moeda", variante: "danger" },
        { id: "a-vencer", rotulo: "A vencer", metrica: "aVencer", formato: "moeda" },
        {
          id: "vence-mes",
          rotulo: "Vencimento no mês",
          metrica: "saldo",
          formato: "moeda",
          periodo: "mes_atual",
        },
        { id: "titulos", rotulo: "Títulos em aberto", metrica: "titulos", formato: "numero" },
        {
          id: "atraso",
          rotulo: "Atraso médio",
          metrica: "diasAtrasoMedio",
          formato: "dias",
          dica: "dos títulos vencidos",
          parametros: { situacao: "vencido" },
        },
      ],
    },
    {
      id: "aging",
      tipo: "colunas",
      titulo: "Por faixa de vencimento",
      descricao: "Quanto está a vencer e há quanto tempo o restante venceu.",
      dataset,
      largura: "metade",
      agrupar: "faixa",
      metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
    },
    {
      id: "proximos-meses",
      tipo: "colunas",
      titulo: "Vencimentos nos próximos 12 meses",
      dataset,
      largura: "metade",
      periodo: "proximos_12_meses",
      agrupar: "mes_vencimento",
      metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
      limite: 100,
    },
    {
      id: "por-empresa",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset,
      largura: "metade",
      agrupar: "empresa",
      metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
    },
    {
      id: "por-portador",
      tipo: "barras",
      titulo: "Por portador (banco)",
      dataset,
      largura: "metade",
      agrupar: "portador",
      metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
    {
      id: `ranking-${parte}`,
      tipo: "ranking",
      titulo: rotuloParte,
      dataset,
      largura: "inteira",
      agrupar: parte,
      metricas: [
        { chave: "saldo", rotulo: "Saldo", formato: "moeda" },
        { chave: "vencido", rotulo: "Vencido", formato: "moeda" },
        { chave: "titulos", rotulo: "Títulos", formato: "numero" },
        { chave: "diasAtrasoMedio", rotulo: "Atraso médio", formato: "dias" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ];

  /*
   * Contas a pagar: a natureza (adiantamento, previsão) faz par com
   * "Por empresa" na mesma linha, e o portador vai para a linha inteira --
   * cada linha da grade soma 12 (docs/paineis-bi/padrao.md).
   */
  if (!receber) {
    const indicePortador = widgets.findIndex((widget) => widget.id === "por-portador");
    widgets[indicePortador] = { ...widgets[indicePortador], largura: "inteira" };
    widgets.splice(indicePortador, 0, {
      id: "por-natureza",
      tipo: "pizza",
      titulo: "Composição por natureza",
      descricao: "Inclui adiantamentos e previsões, que ficam fora do saldo a pagar.",
      dataset,
      largura: "metade",
      agrupar: "natureza",
      parametros: { natureza: "todas" },
      metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
    });
  }

  return {
    chave: receber ? "financeiro-contas-receber" : "financeiro-contas-pagar",
    titulo: receber ? "Contas a receber" : "Contas a pagar",
    descricao: receber
      ? "Títulos a receber em aberto: vencidos, aging, vencimentos futuros, portadores e clientes."
      : "Títulos a pagar em aberto: vencidos, aging, vencimentos futuros, portadores e fornecedores.",
    area: "Financeiro",
    icone: receber ? "HandCoins" : "Wallet",
    periodo: {
      obrigatorio: false,
      padrao: "todos",
      referencia: "data de vencimento do título",
    },
    destaque: { widget: "indicadores", indicador: "saldo" },
    widgets,
  };
}

const entradaPedidos: PainelDefinicao = {
  chave: "comercial-pedidos",
  titulo: "Entrada de pedidos",
  descricao: "Pedidos emitidos (já sem o cancelado): evolução mensal, pedidos x faturamento, divisões, clientes e representantes.",
  area: "Comercial",
  icone: "ShoppingCart",
  periodo: {
    obrigatorio: true,
    padrao: "ultimos_12_meses",
    referencia: "data de emissão do pedido",
  },
  destaque: { widget: "indicadores", indicador: "valor" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset: "pedidos",
      largura: "inteira",
      itens: [
        { id: "valor", rotulo: "Valor em pedidos", metrica: "valor", formato: "moeda", comparar: true },
        { id: "pedidos", rotulo: "Pedidos emitidos", metrica: "pedidos", formato: "numero", comparar: true },
        { id: "clientes", rotulo: "Clientes", metrica: "clientes", formato: "numero", comparar: true },
        {
          id: "pendente",
          rotulo: "Ainda a faturar",
          metrica: "valorPendente",
          formato: "moeda",
          dica: "destes pedidos",
        },
        {
          id: "orcamentos",
          rotulo: "Orçamentos emitidos",
          metrica: "valor",
          formato: "moeda",
          parametros: { tipo: "orcamento" },
          comparar: true,
        },
      ],
    },
    {
      id: "pedidos-x-faturamento",
      tipo: "colunas",
      titulo: "Pedidos x faturamento por mês",
      descricao: "Entrou mais do que saiu? Pedidos emitidos ao lado do faturamento bruto do mesmo mês.",
      dataset: "pedidos",
      largura: "inteira",
      agrupar: "mes",
      metricas: [
        { chave: "pedidos", rotulo: "Pedidos", formato: "moeda" },
        { chave: "faturamento", rotulo: "Faturamento", formato: "moeda" },
      ],
      fontes: [
        { id: "pedidos", rotulo: "Pedidos", dataset: "pedidos", metrica: "valor", formato: "moeda" },
        { id: "faturamento", rotulo: "Faturamento", dataset: "faturamento", metrica: "valor", formato: "moeda" },
      ],
      limite: 1000,
    },
    {
      id: "por-mes",
      tipo: "colunas",
      titulo: "Pedidos por mês",
      descricao: "Por empresa. Clique num mês para filtrar o painel.",
      dataset: "pedidos",
      largura: "inteira",
      agrupar: "mes",
      serie: "empresa",
      metricas: [{ chave: "valor", rotulo: "Pedidos", formato: "moeda" }],
      limite: 1000,
    },
    {
      id: "por-situacao",
      tipo: "pizza",
      titulo: "Liberado x bloqueado",
      dataset: "pedidos",
      largura: "terco",
      agrupar: "situacao",
      metricas: [{ chave: "valor", rotulo: "Pedidos", formato: "moeda" }],
    },
    {
      id: "por-divisao",
      tipo: "barras",
      titulo: "Por divisão",
      dataset: "pedidos",
      largura: "terco",
      agrupar: "divisao",
      metricas: [{ chave: "valor", rotulo: "Pedidos", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
    {
      id: "por-origem",
      tipo: "barras",
      titulo: "Por origem",
      dataset: "pedidos",
      largura: "terco",
      agrupar: "origem",
      metricas: [{ chave: "valor", rotulo: "Pedidos", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
    {
      id: "ranking-representantes",
      tipo: "ranking",
      titulo: "Representantes",
      dataset: "pedidos",
      largura: "metade",
      agrupar: "representante",
      metricas: [
        { chave: "valor", rotulo: "Pedidos", formato: "moeda" },
        { chave: "pedidos", rotulo: "Qtd. pedidos", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "ranking-clientes",
      tipo: "ranking",
      titulo: "Clientes",
      dataset: "pedidos",
      largura: "metade",
      agrupar: "cliente",
      metricas: [
        { chave: "valor", rotulo: "Pedidos", formato: "moeda" },
        { chave: "pedidos", rotulo: "Qtd. pedidos", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ],
};

const devolucoes: PainelDefinicao = {
  chave: "comercial-devolucoes",
  titulo: "Devoluções",
  descricao: "Devoluções de venda: quanto, quem devolve, quais itens e o percentual sobre o faturamento.",
  area: "Comercial",
  icone: "Undo2",
  periodo: {
    obrigatorio: true,
    padrao: "ultimos_12_meses",
    referencia: "data de entrada da nota de devolução",
  },
  filtros: { intercompany: true },
  destaque: { widget: "indicadores", indicador: "valor" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset: "devolucoes",
      largura: "inteira",
      itens: [
        { id: "valor", rotulo: "Valor devolvido", metrica: "valor", formato: "moeda", comparar: true, variante: "warning" },
        {
          id: "percentual",
          rotulo: "% do faturamento",
          metrica: "percentualDevolucao",
          dataset: "faturamento-liquido",
          formato: "percentual",
          comparar: true,
        },
        { id: "notas", rotulo: "Notas de devolução", metrica: "notas", formato: "numero", comparar: true },
        { id: "clientes", rotulo: "Clientes que devolveram", metrica: "clientes", formato: "numero" },
        {
          id: "sem-vinculo",
          rotulo: "Itens sem nota de venda",
          metrica: "itensSemVinculo",
          formato: "numero",
          dica: "devolução sem vínculo com a venda",
        },
      ],
    },
    {
      id: "por-mes",
      tipo: "colunas",
      titulo: "Devoluções por mês",
      descricao: "Por empresa. Clique num mês para filtrar o painel.",
      dataset: "devolucoes",
      largura: "inteira",
      agrupar: "mes",
      serie: "empresa",
      metricas: [{ chave: "valor", rotulo: "Devolvido", formato: "moeda" }],
      limite: 1000,
    },
    {
      id: "por-empresa",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset: "devolucoes",
      largura: "metade",
      agrupar: "empresa",
      metricas: [{ chave: "valor", rotulo: "Devolvido", formato: "moeda" }],
    },
    {
      id: "por-tipo-nota",
      tipo: "barras",
      titulo: "Por tipo de nota",
      dataset: "devolucoes",
      largura: "metade",
      agrupar: "tipo_nota",
      metricas: [{ chave: "valor", rotulo: "Devolvido", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
    {
      id: "ranking-clientes",
      tipo: "ranking",
      titulo: "Clientes que mais devolveram",
      dataset: "devolucoes",
      largura: "metade",
      agrupar: "cliente",
      metricas: [
        { chave: "valor", rotulo: "Devolvido", formato: "moeda" },
        { chave: "notas", rotulo: "Notas", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "ranking-representantes",
      tipo: "ranking",
      titulo: "Por representante da venda",
      dataset: "devolucoes",
      largura: "metade",
      agrupar: "representante",
      metricas: [
        { chave: "valor", rotulo: "Devolvido", formato: "moeda" },
        { chave: "notas", rotulo: "Notas", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "ranking-itens",
      tipo: "ranking",
      titulo: "Itens mais devolvidos",
      dataset: "devolucoes",
      largura: "inteira",
      agrupar: "item",
      metricas: [
        { chave: "valor", rotulo: "Devolvido", formato: "moeda" },
        { chave: "quantidade", rotulo: "Quantidade", formato: "numero" },
        { chave: "notas", rotulo: "Notas", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ],
};

/*
 * Fluxo de caixa projetado: contas a receber x a pagar em aberto, juntados
 * pelo vencimento. Saldo = a receber - a pagar (não considera saldo bancário
 * atual, que não está no ERP pelos datasets).
 */
const fluxoCaixa: PainelDefinicao = {
  chave: "financeiro-fluxo-caixa",
  titulo: "Fluxo de caixa projetado",
  descricao: "A receber x a pagar pelos vencimentos: próximos 30 e 90 dias, os próximos 12 meses e o saldo acumulado.",
  area: "Financeiro",
  icone: "ArrowLeftRight",
  periodo: {
    obrigatorio: false,
    padrao: "todos",
    referencia: "data de vencimento do título (os gráficos de projeção usam os próximos meses)",
  },
  destaque: { widget: "indicadores", indicador: "saldo-30" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Próximos dias",
      dataset: "contas-receber",
      largura: "inteira",
      itens: [
        { id: "receber-30", rotulo: "A receber em 30 dias", metrica: "saldo", formato: "moeda", periodo: "proximos_30_dias" },
        {
          id: "pagar-30",
          rotulo: "A pagar em 30 dias",
          metrica: "saldo",
          dataset: "contas-pagar",
          formato: "moeda",
          periodo: "proximos_30_dias",
        },
        {
          id: "saldo-30",
          rotulo: "Saldo em 30 dias",
          metrica: "",
          formato: "moeda",
          fonte: "calculo",
          calculo: { mais: "receber-30", menos: "pagar-30" },
          dica: "a receber - a pagar",
        },
        { id: "receber-90", rotulo: "A receber em 90 dias", metrica: "saldo", formato: "moeda", periodo: "proximos_90_dias" },
        {
          id: "pagar-90",
          rotulo: "A pagar em 90 dias",
          metrica: "saldo",
          dataset: "contas-pagar",
          formato: "moeda",
          periodo: "proximos_90_dias",
        },
        {
          id: "saldo-90",
          rotulo: "Saldo em 90 dias",
          metrica: "",
          formato: "moeda",
          fonte: "calculo",
          calculo: { mais: "receber-90", menos: "pagar-90" },
          dica: "a receber - a pagar",
        },
      ],
    },
    {
      id: "projecao",
      tipo: "colunas",
      titulo: "Projeção dos próximos 12 meses",
      descricao: "A receber x a pagar por mês de vencimento, com o saldo acumulado.",
      dataset: "contas-receber",
      largura: "inteira",
      periodo: "proximos_12_meses",
      agrupar: "mes_vencimento",
      metricas: [
        { chave: "receber", rotulo: "A receber", formato: "moeda" },
        { chave: "pagar", rotulo: "A pagar", formato: "moeda" },
        { chave: "saldo", rotulo: "Saldo acumulado", formato: "moeda" },
      ],
      fontes: [
        { id: "receber", rotulo: "A receber", dataset: "contas-receber", metrica: "saldo", formato: "moeda" },
        { id: "pagar", rotulo: "A pagar", dataset: "contas-pagar", metrica: "saldo", formato: "moeda" },
      ],
      saldo: { rotulo: "Saldo acumulado", mais: "receber", menos: "pagar", acumulado: true },
      limite: 100,
    },
    {
      id: "faixas",
      tipo: "colunas",
      titulo: "Vencidos e a vencer por faixa",
      descricao: "Quanto de cada lado já venceu e há quanto tempo.",
      dataset: "contas-receber",
      largura: "metade",
      agrupar: "faixa",
      metricas: [
        { chave: "receber", rotulo: "A receber", formato: "moeda" },
        { chave: "pagar", rotulo: "A pagar", formato: "moeda" },
      ],
      fontes: [
        { id: "receber", rotulo: "A receber", dataset: "contas-receber", metrica: "saldo", formato: "moeda" },
        { id: "pagar", rotulo: "A pagar", dataset: "contas-pagar", metrica: "saldo", formato: "moeda" },
      ],
    },
    {
      id: "por-empresa",
      tipo: "barras",
      titulo: "Por empresa",
      descricao: "Tudo em aberto de cada empresa, a receber x a pagar.",
      dataset: "contas-receber",
      largura: "metade",
      agrupar: "empresa",
      metricas: [
        { chave: "receber", rotulo: "A receber", formato: "moeda" },
        { chave: "pagar", rotulo: "A pagar", formato: "moeda" },
      ],
      fontes: [
        { id: "receber", rotulo: "A receber", dataset: "contas-receber", metrica: "saldo", formato: "moeda" },
        { id: "pagar", rotulo: "A pagar", dataset: "contas-pagar", metrica: "saldo", formato: "moeda" },
      ],
    },
  ],
};

export const PAINEIS_BI: PainelDefinicao[] = [
  faturamento,
  entradaPedidos,
  carteira,
  devolucoes,
  painelFinanceiro("receber"),
  painelFinanceiro("pagar"),
  fluxoCaixa,
];

export function buscarDefinicaoPainel(chave: string): PainelDefinicao | null {
  return PAINEIS_BI.find((painel) => painel.chave === chave) ?? null;
}

export function buscarWidget(painel: PainelDefinicao, widgetId: string): WidgetDefinicao | null {
  return painel.widgets.find((widget) => widget.id === widgetId) ?? null;
}
