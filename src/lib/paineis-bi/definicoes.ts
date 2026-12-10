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
  ordens: {
    mes: "periodo",
    empresa: "cod_emp",
    situacao: "situacao",
    nivel: "nivel",
    item: "cod_item",
    cliente: "cod_cli",
  },
  producao: {
    mes: "periodo",
    empresa: "cod_emp",
    nivel: "nivel",
    item: "cod_item",
    cliente: "cod_cli",
    centro: "centro",
    tipo_apontamento: "tipo_apontamento",
  },
  carga: {
    mes_emissao: "periodo",
    empresa: "cod_emp",
    situacao: "situacao",
    nivel: "nivel",
    item: "cod_item",
    cliente: "cod_cli",
    centro: "centro",
  },
};

/*
 * Quando o código que a dimensão devolve não é o valor que o filtro aceita,
 * por "dataset.dimensao" (a mesma dimensão muda de código entre datasets:
 * a situação da carteira vem "LIB"/"BLQ" e o filtro é liberado|bloqueado;
 * a situação das OPs já vem no código do filtro). Com mapa, código fora
 * dele não filtra; sem mapa, o código vai como veio.
 */
const SITUACAO_PEDIDO = { LIB: "liberado", BLQ: "bloqueado" };
/* Clique em "Empresas do grupo" = só vendas intragrupo; em "Clientes externos" = sem elas. */
const INTERCOMPANY = { GRUPO: "apenas", EXTERNO: "excluir" };
export const VALORES_FILTRO_CRUZADO: Record<string, Record<string, string>> = {
  "carteira.situacao": SITUACAO_PEDIDO,
  "pedidos.situacao": SITUACAO_PEDIDO,
  "faturamento.intercompany": INTERCOMPANY,
  "faturamento-liquido.intercompany": INTERCOMPANY,
  "devolucoes.intercompany": INTERCOMPANY,
  "producao.tipo_apontamento": { TP: "tp", IH: "ih" },
};

/* Datasets de produção: aceitam o filtro "Nível" (produto final, componente, tudo). */
export const DATASETS_COM_NIVEL = new Set<DatasetErp>(["ordens", "producao", "carga"]);

export const ROTULOS_NIVEL: Record<string, string> = {
  topo: "Só produto final",
  componente: "Só componentes",
  todos: "Produto final e componentes",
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
  "ordens",
  "producao",
  "carga",
]);
export const DIMENSOES_DETALHE = new Set(["cliente", "fornecedor", "item", "representante", "centro"]);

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
export const DIMENSOES_TEMPO = new Set(["ano", "mes", "dia", "mes_entrega", "mes_vencimento", "mes_emissao"]);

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
  tipo: "Tipo de OP",
  faixa_idade: "Idade da OP",
  nivel: "Nível",
  centro: "Centro de trabalho",
  maquina: "Máquina",
  operacao: "Operação",
  operador: "Operador",
  tipo_apontamento: "Tipo de apontamento",
  mes_emissao: "Mês de emissão",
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

/*
 * Contas a receber e a pagar têm a mesma estrutura; muda o "outro lado"
 * (cliente x fornecedor), a natureza padrão e o que só existe no receber
 * (representante). Três abas:
 *   - Visão geral: saldo, aging, vencimentos, empresas, portadores, ranking;
 *   - Inadimplência/Vencidos: só títulos vencidos (situacao=vencido) --
 *     quem mais deve, há quanto tempo, quem acompanha a cobrança;
 *   - A vencer: só títulos a vencer (situacao=a_vencer) -- o que entra/sai.
 */
function painelFinanceiro(lado: "receber" | "pagar"): PainelDefinicao {
  const receber = lado === "receber";
  const dataset: DatasetErp = receber ? "contas-receber" : "contas-pagar";
  const parte = receber ? "cliente" : "fornecedor";
  const rotuloParte = receber ? "Clientes" : "Fornecedores";
  const vencido = { situacao: "vencido" };
  const aVencer = { situacao: "a_vencer" };

  const geral: WidgetDefinicao[] = [
    {
      id: "indicadores",
      secao: "geral",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset,
      largura: "inteira",
      itens: [
        { id: "saldo", rotulo: receber ? "Saldo a receber" : "Saldo a pagar", metrica: "saldo", formato: "moeda" },
        { id: "vencido", rotulo: "Vencido", metrica: "vencido", formato: "moeda", variante: "danger" },
        {
          id: "percentual-vencido",
          rotulo: "% vencido",
          metrica: "",
          formato: "percentual",
          fonte: "calculo",
          calculo: { mais: "vencido", menos: "saldo", tipo: "razao" },
          dica: "do saldo em aberto",
        },
        { id: "a-vencer", rotulo: "A vencer", metrica: "aVencer", formato: "moeda" },
        { id: "vence-mes", rotulo: "Vencimento no mês", metrica: "saldo", formato: "moeda", periodo: "mes_atual" },
        { id: "titulos", rotulo: "Títulos em aberto", metrica: "titulos", formato: "numero" },
      ],
    },
    {
      id: "aging",
      secao: "geral",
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
      secao: "geral",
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
      secao: "geral",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset,
      largura: "metade",
      agrupar: "empresa",
      metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
    },
    receber
      ? {
          id: "por-portador",
          secao: "geral",
          tipo: "barras",
          titulo: "Por portador (banco)",
          dataset,
          largura: "metade",
          agrupar: "portador",
          metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
          limite: 10,
          ordenarPorValor: true,
        }
      : {
          /* No pagar, a natureza (adiantamento, previsão) faz par com a empresa. */
          id: "por-natureza",
          secao: "geral",
          tipo: "pizza",
          titulo: "Composição por natureza",
          descricao: "Inclui adiantamentos e previsões, que ficam fora do saldo a pagar.",
          dataset,
          largura: "metade",
          agrupar: "natureza",
          parametros: { natureza: "todas" },
          metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" }],
        },
    ...(receber
      ? []
      : [
          {
            id: "por-portador",
            secao: "geral",
            tipo: "barras" as const,
            titulo: "Por portador (banco)",
            dataset,
            largura: "inteira" as const,
            agrupar: "portador",
            metricas: [{ chave: "saldo", rotulo: "Saldo", formato: "moeda" as const }],
            limite: 10,
            ordenarPorValor: true,
          },
        ]),
    {
      id: `ranking-${parte}`,
      secao: "geral",
      tipo: "ranking",
      titulo: rotuloParte,
      descricao: "Clique no cabeçalho para ordenar (ex.: por Vencido).",
      dataset,
      largura: "inteira",
      agrupar: parte,
      metricas: [
        { chave: "saldo", rotulo: "Saldo", formato: "moeda" },
        { chave: "vencido", rotulo: "Vencido", formato: "moeda" },
        { chave: "aVencer", rotulo: "A vencer", formato: "moeda" },
        { chave: "titulos", rotulo: "Títulos", formato: "numero" },
        { chave: "diasAtrasoMedio", rotulo: "Atraso médio", formato: "dias" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ];

  const inadimplencia: WidgetDefinicao[] = [
    {
      id: "indicadores-vencidos",
      secao: "vencidos",
      tipo: "indicadores",
      titulo: receber ? "Inadimplência" : "Vencidos",
      dataset,
      largura: "inteira",
      itens: [
        { id: "vencido", rotulo: "Vencido", metrica: "saldo", formato: "moeda", parametros: vencido, variante: "danger" },
        { id: "saldo", rotulo: "Saldo em aberto", metrica: "saldo", formato: "moeda" },
        {
          id: "percentual",
          rotulo: "% vencido",
          metrica: "",
          formato: "percentual",
          fonte: "calculo",
          calculo: { mais: "vencido", menos: "saldo", tipo: "razao" },
          dica: "do saldo em aberto",
        },
        {
          id: "com-vencido",
          rotulo: receber ? "Clientes com vencido" : "Fornecedores com vencido",
          metrica: "",
          formato: "numero",
          fonte: "contagem",
          contar: parte,
          parametros: vencido,
        },
        { id: "titulos", rotulo: "Títulos vencidos", metrica: "titulos", formato: "numero", parametros: vencido },
        { id: "atraso", rotulo: "Atraso médio", metrica: "diasAtrasoMedio", formato: "dias", parametros: vencido, dica: "ponderado pelo saldo" },
      ],
    },
    {
      id: `vencido-${parte}`,
      secao: "vencidos",
      tipo: "ranking",
      titulo: receber ? "Clientes com mais vencido" : "Fornecedores com mais vencido",
      descricao: "Só títulos vencidos. Clique numa linha para filtrar o painel ou no ícone para ver os títulos.",
      dataset,
      largura: "inteira",
      agrupar: parte,
      parametros: vencido,
      metricas: [
        { chave: "saldo", rotulo: "Vencido", formato: "moeda" },
        { chave: "titulos", rotulo: "Títulos", formato: "numero" },
        { chave: "diasAtrasoMedio", rotulo: "Atraso médio", formato: "dias" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "vencido-faixa",
      secao: "vencidos",
      tipo: "colunas",
      titulo: "Há quanto tempo venceu",
      dataset,
      largura: "metade",
      agrupar: "faixa",
      parametros: vencido,
      metricas: [{ chave: "saldo", rotulo: "Vencido", formato: "moeda" }],
    },
    {
      id: "vencido-mes",
      secao: "vencidos",
      tipo: "colunas",
      titulo: "Vencido por mês de vencimento",
      descricao: "Idade da dívida: em que mês cada valor venceu.",
      dataset,
      largura: "metade",
      agrupar: "mes_vencimento",
      parametros: vencido,
      metricas: [{ chave: "saldo", rotulo: "Vencido", formato: "moeda" }],
      limite: 1000,
    },
    receber
      ? {
          id: "vencido-representante",
          secao: "vencidos",
          tipo: "ranking",
          titulo: "Vencido por representante",
          descricao: "Quem acompanha a cobrança de cada carteira.",
          dataset,
          largura: "metade",
          agrupar: "representante",
          parametros: vencido,
          metricas: [
            { chave: "saldo", rotulo: "Vencido", formato: "moeda" },
            { chave: "titulos", rotulo: "Títulos", formato: "numero" },
          ],
          limite: 200,
          curvaAbc: true,
        }
      : {
          id: "vencido-tipo-documento",
          secao: "vencidos",
          tipo: "barras",
          titulo: "Vencido por tipo de documento",
          dataset,
          largura: "metade",
          agrupar: "tipo_documento",
          parametros: vencido,
          metricas: [{ chave: "saldo", rotulo: "Vencido", formato: "moeda" }],
          limite: 10,
          ordenarPorValor: true,
        },
    {
      id: "vencido-portador",
      secao: "vencidos",
      tipo: "barras",
      titulo: "Vencido por portador (banco)",
      dataset,
      largura: "metade",
      agrupar: "portador",
      parametros: vencido,
      metricas: [{ chave: "saldo", rotulo: "Vencido", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
  ];

  const futuro: WidgetDefinicao[] = [
    {
      id: "indicadores-a-vencer",
      secao: "a-vencer",
      tipo: "indicadores",
      titulo: "A vencer",
      dataset,
      largura: "inteira",
      itens: [
        { id: "a-vencer", rotulo: "A vencer", metrica: "saldo", formato: "moeda", parametros: aVencer },
        { id: "30-dias", rotulo: "Em 30 dias", metrica: "saldo", formato: "moeda", parametros: aVencer, periodo: "proximos_30_dias" },
        { id: "90-dias", rotulo: "Em 90 dias", metrica: "saldo", formato: "moeda", parametros: aVencer, periodo: "proximos_90_dias" },
        { id: "titulos", rotulo: "Títulos a vencer", metrica: "titulos", formato: "numero", parametros: aVencer },
        {
          id: "com-a-vencer",
          rotulo: receber ? "Clientes" : "Fornecedores",
          metrica: "",
          formato: "numero",
          fonte: "contagem",
          contar: parte,
          parametros: aVencer,
          dica: "com títulos a vencer",
        },
      ],
    },
    {
      id: "a-vencer-meses",
      secao: "a-vencer",
      tipo: "colunas",
      titulo: receber ? "Recebimentos dos próximos 12 meses" : "Pagamentos dos próximos 12 meses",
      descricao: "Por empresa. Só títulos ainda não vencidos.",
      dataset,
      largura: "inteira",
      periodo: "proximos_12_meses",
      agrupar: "mes_vencimento",
      serie: "empresa",
      parametros: aVencer,
      metricas: [{ chave: "saldo", rotulo: "A vencer", formato: "moeda" }],
      limite: 1000,
    },
    {
      id: `a-vencer-${parte}`,
      secao: "a-vencer",
      tipo: "ranking",
      titulo: receber ? "Clientes com mais a vencer" : "Fornecedores com mais a vencer",
      dataset,
      largura: "metade",
      agrupar: parte,
      parametros: aVencer,
      metricas: [
        { chave: "saldo", rotulo: "A vencer", formato: "moeda" },
        { chave: "titulos", rotulo: "Títulos", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "a-vencer-portador",
      secao: "a-vencer",
      tipo: "barras",
      titulo: "A vencer por portador (banco)",
      dataset,
      largura: "metade",
      agrupar: "portador",
      parametros: aVencer,
      metricas: [{ chave: "saldo", rotulo: "A vencer", formato: "moeda" }],
      limite: 10,
      ordenarPorValor: true,
    },
  ];

  return {
    chave: receber ? "financeiro-contas-receber" : "financeiro-contas-pagar",
    titulo: receber ? "Contas a receber" : "Contas a pagar",
    descricao: receber
      ? "Títulos a receber em aberto: inadimplência por cliente e representante, aging, vencimentos futuros e portadores."
      : "Títulos a pagar em aberto: vencidos por fornecedor, aging, vencimentos futuros e portadores.",
    area: "Financeiro",
    icone: receber ? "HandCoins" : "Wallet",
    periodo: {
      obrigatorio: false,
      padrao: "todos",
      referencia: "data de vencimento do título",
    },
    secoes: [
      { id: "geral", titulo: "Visão geral" },
      { id: "vencidos", titulo: receber ? "Inadimplência" : "Vencidos" },
      { id: "a-vencer", titulo: "A vencer" },
    ],
    destaque: { widget: "indicadores", indicador: "saldo" },
    widgets: [...geral, ...inadimplencia, ...futuro],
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

/* ======================== Produção ======================== */

/*
 * Regras validadas com o Pedro em 09/12/2026 (detalhes na API do ERP):
 *  - peça = apontamento da ÚLTIMA operação do roteiro (igual ao Agile);
 *  - nível: produto final (OP de topo) x componente -- na Triel 82% das peças
 *    são componentes; "Peças produzidas" abre em produto final;
 *  - atraso por prazo só na Usitec (Triel/Versátil têm previsão = emissão):
 *    nas outras vale a IDADE da OP aberta;
 *  - situação: não iniciada, em produção, aguardando encerramento (roteiro
 *    todo concluído, OP não encerrada), sem roteiro, encerrada;
 *  - horas: padrão (quantidade x tempo do roteiro) e reais só no IH da
 *    Usitec. Sem eficiência até o roteiro da Usitec ser revisado.
 */
const abertas = { situacao: "abertas" };

const ordensProducao: PainelDefinicao = {
  chave: "producao-ordens",
  titulo: "Ordens de produção",
  descricao: "OPs emitidas, produzido x planejado e a carteira em aberto: situação, idade das OPs e itens.",
  area: "Produção",
  icone: "ClipboardCheck",
  periodo: {
    obrigatorio: true,
    padrao: "ultimos_12_meses",
    referencia: "data de emissão da OP (a aba Em aberto mostra todas as OPs abertas, de qualquer data)",
  },
  filtros: { nivel: "todos" },
  secoes: [
    { id: "abertas", titulo: "Em aberto" },
    { id: "emitidas", titulo: "Emitidas no período" },
  ],
  destaque: { widget: "indicadores-abertas", indicador: "abertas" },
  widgets: [
    {
      id: "indicadores-abertas",
      secao: "abertas",
      tipo: "indicadores",
      titulo: "OPs em aberto",
      dataset: "ordens",
      largura: "inteira",
      periodo: "nenhum",
      parametros: abertas,
      itens: [
        { id: "abertas", rotulo: "OPs em aberto", metrica: "ordens", formato: "numero" },
        { id: "nao-iniciadas", rotulo: "Não iniciadas", metrica: "ordens", formato: "numero", parametros: { situacao: "nao_iniciada" } },
        { id: "em-producao", rotulo: "Em produção", metrica: "ordens", formato: "numero", parametros: { situacao: "em_producao" } },
        {
          id: "aguardando",
          rotulo: "Aguardando encerramento",
          metrica: "ordens",
          formato: "numero",
          parametros: { situacao: "aguardando_encerramento" },
          variante: "warning",
          dica: "roteiro concluído, OP não encerrada",
        },
        { id: "idade", rotulo: "Idade média", metrica: "idadeMedia", formato: "dias", dica: "desde a emissão" },
        {
          id: "atrasadas",
          rotulo: "Atrasadas",
          metrica: "atrasadas",
          formato: "numero",
          variante: "danger",
          dica: "só Usitec (única com previsão)",
        },
      ],
    },
    {
      id: "idade-abertas",
      secao: "abertas",
      tipo: "colunas",
      titulo: "Idade das OPs em aberto",
      descricao: "Há quantos dias cada OP aberta foi emitida, por situação.",
      dataset: "ordens",
      largura: "inteira",
      periodo: "nenhum",
      parametros: abertas,
      agrupar: "faixa_idade",
      serie: "situacao",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
      limite: 100,
    },
    {
      id: "situacao-abertas",
      secao: "abertas",
      tipo: "pizza",
      titulo: "Por situação",
      descricao: "Clique numa fatia para filtrar.",
      dataset: "ordens",
      largura: "terco",
      periodo: "nenhum",
      parametros: abertas,
      agrupar: "situacao",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
    },
    {
      id: "empresa-abertas",
      secao: "abertas",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset: "ordens",
      largura: "terco",
      periodo: "nenhum",
      parametros: abertas,
      agrupar: "empresa",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
    },
    {
      id: "nivel-abertas",
      secao: "abertas",
      tipo: "pizza",
      titulo: "Produto final x componentes",
      dataset: "ordens",
      largura: "terco",
      periodo: "nenhum",
      parametros: abertas,
      agrupar: "nivel",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
    },
    {
      id: "itens-abertas",
      secao: "abertas",
      tipo: "ranking",
      titulo: "Itens com mais OPs em aberto",
      descricao: "Ícone da linha: lista das OPs do item.",
      dataset: "ordens",
      largura: "inteira",
      periodo: "nenhum",
      parametros: abertas,
      agrupar: "item",
      metricas: [
        { chave: "ordens", rotulo: "OPs", formato: "numero" },
        { chave: "qtdePlanejada", rotulo: "Qtd. planejada", formato: "numero" },
        { chave: "qtdeProduzida", rotulo: "Já produzido", formato: "numero" },
        { chave: "idadeMedia", rotulo: "Idade média", formato: "dias" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "clientes-abertas",
      secao: "abertas",
      tipo: "ranking",
      titulo: "Clientes com OPs em aberto (Usitec)",
      descricao: "Só a Usitec vincula OP a pedido/cliente.",
      dataset: "ordens",
      largura: "inteira",
      periodo: "nenhum",
      parametros: { ...abertas, cod_emp: "30" },
      agrupar: "cliente",
      metricas: [
        { chave: "ordens", rotulo: "OPs", formato: "numero" },
        { chave: "atrasadas", rotulo: "Atrasadas", formato: "numero" },
        { chave: "idadeMedia", rotulo: "Idade média", formato: "dias" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "indicadores-emitidas",
      secao: "emitidas",
      tipo: "indicadores",
      titulo: "Emitidas no período",
      dataset: "ordens",
      largura: "inteira",
      itens: [
        { id: "ordens", rotulo: "OPs emitidas", metrica: "ordens", formato: "numero", comparar: true },
        { id: "planejada", rotulo: "Qtd. planejada", metrica: "qtdePlanejada", formato: "numero", comparar: true },
        { id: "produzida", rotulo: "Qtd. produzida", metrica: "qtdeProduzida", formato: "numero", comparar: true },
        { id: "concluido", rotulo: "% concluído", metrica: "percentualConcluido", formato: "percentual", dica: "produzido / planejado" },
        { id: "ainda-abertas", rotulo: "Ainda em aberto", metrica: "abertas", formato: "numero", dica: "das emitidas no período" },
      ],
    },
    {
      id: "emitidas-mes",
      secao: "emitidas",
      tipo: "colunas",
      titulo: "OPs emitidas por mês",
      descricao: "Por empresa. Clique num mês para filtrar o painel.",
      dataset: "ordens",
      largura: "inteira",
      agrupar: "mes",
      serie: "empresa",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
      limite: 1000,
    },
    {
      id: "planejado-produzido",
      secao: "emitidas",
      tipo: "colunas",
      titulo: "Planejado x produzido por mês",
      dataset: "ordens",
      largura: "inteira",
      agrupar: "mes",
      metricas: [
        { chave: "qtdePlanejada", rotulo: "Planejado", formato: "numero" },
        { chave: "qtdeProduzida", rotulo: "Produzido", formato: "numero" },
      ],
      limite: 1000,
    },
    {
      id: "situacao-emitidas",
      secao: "emitidas",
      tipo: "pizza",
      titulo: "Situação das emitidas",
      dataset: "ordens",
      largura: "metade",
      agrupar: "situacao",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
    },
    {
      id: "tipo-emitidas",
      secao: "emitidas",
      tipo: "barras",
      titulo: "Por tipo de OP",
      descricao: "OFA (MRP) e OFM (manual) viram OFE ao encerrar.",
      dataset: "ordens",
      largura: "metade",
      agrupar: "tipo",
      metricas: [{ chave: "ordens", rotulo: "OPs", formato: "numero" }],
      ordenarPorValor: true,
    },
    {
      id: "itens-emitidas",
      secao: "emitidas",
      tipo: "ranking",
      titulo: "Itens com mais OPs emitidas",
      dataset: "ordens",
      largura: "inteira",
      agrupar: "item",
      /* 1ª métrica = a do ranking do ERP (OPs): milhares de itens, não dá para trazer todos e reordenar. */
      metricas: [
        { chave: "ordens", rotulo: "OPs", formato: "numero" },
        { chave: "qtdePlanejada", rotulo: "Qtd. planejada", formato: "numero" },
        { chave: "qtdeProduzida", rotulo: "Qtd. produzida", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
  ],
};

const pecasProduzidas: PainelDefinicao = {
  chave: "producao-pecas",
  titulo: "Peças produzidas",
  descricao: "Produção pelos apontamentos: peças por mês, item, centro de trabalho, máquina e operador.",
  area: "Produção",
  icone: "Factory",
  periodo: {
    obrigatorio: true,
    padrao: "ultimos_12_meses",
    referencia: "data do apontamento (peça = apontamento da última operação do roteiro)",
  },
  filtros: { nivel: "topo" },
  destaque: { widget: "indicadores", indicador: "pecas" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Indicadores",
      dataset: "producao",
      largura: "inteira",
      itens: [
        { id: "pecas", rotulo: "Peças produzidas", metrica: "pecas", formato: "numero", comparar: true },
        { id: "ordens", rotulo: "OPs produzidas", metrica: "ordensProduzidas", formato: "numero", comparar: true },
        { id: "apontamentos", rotulo: "Apontamentos", metrica: "apontamentos", formato: "numero" },
        { id: "horas-padrao", rotulo: "Horas padrão", metrica: "horasPadrao", formato: "horas", dica: "qtd x tempo do roteiro" },
        { id: "horas-reais", rotulo: "Horas reais", metrica: "horasReais", formato: "horas", dica: "só Usitec (início/fim)" },
      ],
    },
    {
      id: "pecas-mes",
      tipo: "colunas",
      titulo: "Peças produzidas por mês",
      descricao: "Por empresa. Clique num mês para filtrar o painel.",
      dataset: "producao",
      largura: "inteira",
      agrupar: "mes",
      serie: "empresa",
      metricas: [{ chave: "pecas", rotulo: "Peças", formato: "numero" }],
      limite: 1000,
    },
    {
      id: "horas-centro",
      tipo: "barras",
      titulo: "Horas por centro de trabalho",
      descricao: "Horas padrão apontadas em todas as operações.",
      dataset: "producao",
      largura: "metade",
      agrupar: "centro",
      metricas: [{ chave: "horasPadrao", rotulo: "Horas padrão", formato: "horas" }],
      limite: 500,
      ordenarPor: "horasPadrao",
      exibir: 12,
    },
    {
      id: "quantidade-maquina",
      tipo: "barras",
      titulo: "Quantidade apontada por máquina",
      descricao: "Todas as operações. Na Triel a máquina só vem nos apontamentos pelo portal.",
      dataset: "producao",
      largura: "metade",
      agrupar: "maquina",
      metricas: [{ chave: "quantidadeApontada", rotulo: "Quantidade", formato: "numero" }],
      limite: 500,
      ordenarPor: "quantidadeApontada",
      exibir: 12,
    },
    {
      id: "itens",
      tipo: "ranking",
      titulo: "Itens mais produzidos",
      descricao: "Ícone da linha: os apontamentos do item.",
      dataset: "producao",
      largura: "metade",
      agrupar: "item",
      metricas: [
        { chave: "pecas", rotulo: "Peças", formato: "numero" },
        { chave: "ordensProduzidas", rotulo: "OPs", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "operadores",
      tipo: "ranking",
      titulo: "Operadores",
      descricao: "Quantidade apontada em todas as operações.",
      dataset: "producao",
      largura: "metade",
      agrupar: "operador",
      metricas: [
        { chave: "quantidadeApontada", rotulo: "Quantidade", formato: "numero" },
        { chave: "apontamentos", rotulo: "Apontamentos", formato: "numero" },
        { chave: "horasPadrao", rotulo: "Horas padrão", formato: "horas" },
      ],
      /* Operador de operação intermediária tem 0 peça: ordem e ABC pela quantidade apontada. */
      limite: 1000,
      ordenarPor: "quantidadeApontada",
      curvaAbc: true,
    },
    {
      id: "horas-reais-centro",
      tipo: "barras",
      titulo: "Horas reais por centro (Usitec)",
      descricao: "Só os apontamentos com hora de início e fim (IH). Eficiência fica para depois da revisão do roteiro.",
      dataset: "producao",
      largura: "inteira",
      agrupar: "centro",
      parametros: { tipo_apontamento: "ih" },
      metricas: [{ chave: "horasReais", rotulo: "Horas reais", formato: "horas" }],
      limite: 500,
      ordenarPor: "horasReais",
      exibir: 12,
    },
  ],
};

const cargaProducao: PainelDefinicao = {
  chave: "producao-carga",
  titulo: "Carga de produção",
  descricao: "O que falta produzir: horas e peças pendentes por centro de trabalho, idade das OPs e itens.",
  area: "Produção",
  icone: "Gauge",
  periodo: {
    obrigatorio: false,
    padrao: "todos",
    referencia: "data de emissão da OP",
  },
  filtros: { nivel: "todos" },
  destaque: { widget: "indicadores", indicador: "horas" },
  widgets: [
    {
      id: "indicadores",
      tipo: "indicadores",
      titulo: "Pendente",
      dataset: "carga",
      largura: "inteira",
      itens: [
        { id: "horas", rotulo: "Horas pendentes", metrica: "horasPendentes", formato: "horas", dica: "tempo padrão, sem preparação" },
        { id: "preparacao", rotulo: "Horas de preparação", metrica: "horasPreparacao", formato: "horas" },
        { id: "operacoes", rotulo: "Operações pendentes", metrica: "operacoes", formato: "numero" },
        { id: "ordens", rotulo: "OPs com pendência", metrica: "ordens", formato: "numero" },
        { id: "pecas", rotulo: "Peças pendentes", metrica: "qtdePendente", formato: "numero" },
        { id: "idade", rotulo: "Idade média", metrica: "idadeMedia", formato: "dias", dica: "das OPs, desde a emissão" },
      ],
    },
    {
      id: "horas-centro",
      tipo: "barras",
      titulo: "Horas pendentes por centro de trabalho",
      descricao: "Onde está o gargalo. Clique num centro para filtrar o painel.",
      dataset: "carga",
      largura: "inteira",
      agrupar: "centro",
      metricas: [{ chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" }],
      limite: 15,
      ordenarPorValor: true,
    },
    {
      id: "horas-idade",
      tipo: "colunas",
      titulo: "Horas pendentes pela idade da OP",
      dataset: "carga",
      largura: "metade",
      agrupar: "faixa_idade",
      serie: "situacao",
      metricas: [{ chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" }],
      limite: 100,
    },
    {
      id: "horas-empresa",
      tipo: "pizza",
      titulo: "Por empresa",
      dataset: "carga",
      largura: "metade",
      agrupar: "empresa",
      metricas: [{ chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" }],
    },
    {
      id: "horas-mes-emissao",
      tipo: "colunas",
      titulo: "Horas pendentes por mês de emissão da OP",
      descricao: "Quanto do pendente é de OPs antigas.",
      dataset: "carga",
      largura: "inteira",
      agrupar: "mes_emissao",
      metricas: [{ chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" }],
      limite: 1000,
    },
    {
      id: "centros",
      tipo: "ranking",
      titulo: "Centros de trabalho",
      descricao: "Ícone da linha: as operações pendentes do centro.",
      dataset: "carga",
      largura: "inteira",
      agrupar: "centro",
      metricas: [
        { chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" },
        { chave: "operacoes", rotulo: "Operações", formato: "numero" },
        { chave: "ordens", rotulo: "OPs", formato: "numero" },
        { chave: "qtdePendente", rotulo: "Peças pendentes", formato: "numero" },
        { chave: "idadeMedia", rotulo: "Idade média", formato: "dias" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "itens",
      tipo: "ranking",
      titulo: "Itens com mais carga",
      dataset: "carga",
      largura: "metade",
      agrupar: "item",
      metricas: [
        { chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" },
        { chave: "qtdePendente", rotulo: "Peças", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
    },
    {
      id: "operacoes",
      tipo: "ranking",
      titulo: "Operações",
      dataset: "carga",
      largura: "metade",
      agrupar: "operacao",
      metricas: [
        { chave: "horasPendentes", rotulo: "Horas pendentes", formato: "horas" },
        { chave: "operacoes", rotulo: "Pendentes", formato: "numero" },
      ],
      limite: 200,
      curvaAbc: true,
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
  ordensProducao,
  pecasProduzidas,
  cargaProducao,
];

export function buscarDefinicaoPainel(chave: string): PainelDefinicao | null {
  return PAINEIS_BI.find((painel) => painel.chave === chave) ?? null;
}

export function buscarWidget(painel: PainelDefinicao, widgetId: string): WidgetDefinicao | null {
  return painel.widgets.find((widget) => widget.id === widgetId) ?? null;
}
