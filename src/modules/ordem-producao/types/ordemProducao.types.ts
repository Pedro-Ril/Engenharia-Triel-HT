/*
 * Consulta Ordem de Produção (Utilitários): o que a API do ERP
 * (/api/ordem-producao, porta 1000, Focco) devolve, já normalizado pelo
 * servidor do Portal (src/lib/ordem-producao/ordem-producao.ts).
 * Campo que o ERP não mandar vem null -- a tela mostra "-".
 *
 * Situações são os códigos do ERP: OP ABERTA | ENCERRADA; operação
 * NAO_INICIADA | INICIADA | CONCLUIDA; demanda PENDENTE | PARCIAL |
 * ATENDIDA. Tempos em minutos (o ERP converte; null quando a unidade da
 * operação não é de tempo, ex.: UN/KG -- aí vale o valor original).
 */

export interface RecursoOrdem {
  codRecurso: string | null;
  descRecurso: string | null;
}

export interface OrdemProducaoResumo {
  codEmp: number | null;
  empresa: string | null;
  numOrdem: string;
  codItem: string | null;
  descItem: string | null;
  unidMed: string | null;
  qtde: number | null;
  /* Entrada da peça pronta no estoque (TORDENS.QTDE_ENTREGUE) -- não é o apontamento. */
  qtdeProduzida: number | null;
  /* qtde - entrada no estoque. */
  qtdeSaldo: number | null;
  /* Qtde boa apontada na última operação do roteiro (null sem roteiro). */
  qtdeConcluidaUltimaOperacao: number | null;
  /* Saiu da última operação e ainda não entrou no estoque (na empresa 2 a entrada é um passo à parte). */
  qtdeAguardandoEntrada: number | null;
  situacao: string | null;
  situacaoDesc: string | null;
  tipo: string | null;
  tipoDesc: string | null;
  dtEmissao: string | null;
  dtInicioPrev: string | null;
  dtFimPrev: string | null;
  /* Entrega do pedido (na empresa 2 vem sempre null; vale o fim previsto). */
  dtEntrega: string | null;
  numPedido: string | null;
  cliente: string | null;
  qtdePedidos: number | null;
}

export interface OrdemPai {
  numOrdem: string | null;
  codItem: string | null;
  situacao: string | null;
}

export interface PedidoOrdem {
  numPedido: string | null;
  numItem: string | null;
  codCliente: string | null;
  cliente: string | null;
}

export interface OrdemProducaoCabecalho extends OrdemProducaoResumo {
  qtdeRefugo: number | null;
  dtLiberacao: string | null;
  /* Primeiro e último apontamento (o Focco não grava data real de encerramento). */
  dtInicioReal: string | null;
  dtUltimoApontamento: string | null;
  lote: string | null;
  almoxarifado: string | null;
  descAlmoxarifado: string | null;
  responsavel: string | null;
  criadaPor: string | null;
  observacao: string | null;
  observacaoInspecao: string | null;
  ordensPai: OrdemPai[];
  pedidos: PedidoOrdem[];
}

/* Material/componente empenhado para a OP. */
export interface DemandaOrdem {
  seq: string | null;
  codItem: string | null;
  descItem: string | null;
  unidMed: string | null;
  qtdeNecessaria: number | null;
  /* Quantidade já requisitada. */
  qtdeAtendida: number | null;
  qtdeSaldo: number | null;
  almoxarifado: string | null;
  descAlmoxarifado: string | null;
  /* Operação que consome o material. */
  seqOperacao: string | null;
  codOperacao: string | null;
  dtDemanda: string | null;
  situacao: string | null;
}

export interface OperacaoRoteiroOrdem {
  seq: string | null;
  codOperacao: string | null;
  descOperacao: string | null;
  codCentroTrabalho: string | null;
  descCentroTrabalho: string | null;
  recursos: RecursoOrdem[];
  unidTempo: string | null;
  tempoSetupPrevMin: number | null;
  /* Por peça. */
  tempoOperacaoPrevMin: number | null;
  tempoApontadoMin: number | null;
  qtdePrevista: number | null;
  qtdeBoa: number | null;
  qtdeRefugo: number | null;
  qtdeApontamentos: number | null;
  situacao: string | null;
  observacao: string | null;
  /* Vêm dos apontamentos; o fim só quando a operação está concluída. */
  dtInicioReal: string | null;
  dtFimReal: string | null;
}

export interface ApontamentoOrdem {
  id: string | null;
  seqOperacao: string | null;
  codOperacao: string | null;
  descOperacao: string | null;
  dtApontamento: string | null;
  /* Só no tipo IH (intervalo de hora). */
  dtInicio: string | null;
  dtFim: string | null;
  tempoMin: number | null;
  /* Valor e unidade originais, para quando a unidade não é de tempo. */
  tempo: number | null;
  unidTempo: string | null;
  qtdeBoa: number | null;
  qtdeRefugo: number | null;
  tipo: string | null;
  tipoDesc: string | null;
  tempoParadaMaquina: number | null;
  finalizaOperacao: boolean;
  matricula: string | null;
  operador: string | null;
  recursos: RecursoOrdem[];
  origem: string | null;
  registradoPor: string | null;
}

export interface OrdemProducaoDetalhe {
  ordem: OrdemProducaoCabecalho;
  demandas: DemandaOrdem[];
  roteiro: OperacaoRoteiroOrdem[];
  apontamentos: ApontamentoOrdem[];
}

export interface OrdensAbertas {
  ordens: OrdemProducaoResumo[];
  /* O ERP devolve no máximo `limite` OPs; limiteAtingido = há mais. */
  total: number;
  limite: number | null;
  limiteAtingido: boolean;
}

/* ------------------------------------------------------------------ busca por equipamento */

/*
 * OP raiz da estrutura do equipamento. "EQUIPAMENTO": o item configurado
 * tem o número na característica do configurador (nº do carro / nº de
 * série). "LOTE": OP sem pai, ligada só pelo lote da raiz (ex.: o
 * conjunto da carroceria, subconjuntos manuais do chassi).
 */
export interface RaizEquipamento {
  numOrdem: string;
  codItem: string | null;
  descItem: string | null;
  mascara: string | null;
  caracteristica: string | null;
  vinculo: string | null;
  lote: string | null;
  /* O lote junta mais de um equipamento (ex.: viaturas 2998 a 3002). */
  loteCompartilhado: boolean;
  situacao: string | null;
  totalOrdens: number | null;
}

/* Uma OP no caminho da raiz até a OP encontrada. */
export interface PassoCaminho {
  numOrdem: string;
  codItem: string | null;
  descItem: string | null;
  situacao: string | null;
  nivel: number | null;
}

/* OP do item procurado, dentro da estrutura do equipamento. */
export interface OrdemNaEstrutura extends OrdemProducaoResumo {
  /* Distância até a raiz (0 = a própria raiz). */
  nivel: number | null;
  /* Da raiz até a OP, inclusive -- o caminho mais curto. */
  caminho: PassoCaminho[];
  /* Outras OPs desta estrutura que esta OP também atende (o MRP junta necessidades). */
  outrosPaisNaEstrutura: number;
  /* Ela (ou uma ascendente) também atende OP fora deste equipamento. */
  compartilhada: boolean;
}

export interface BuscaEquipamento {
  numEquipamento: string;
  codItem: string;
  raizes: RaizEquipamento[];
  /* OPs distintas na estrutura inteira. */
  totalOrdens: number;
  limite: number | null;
  limiteAtingido: boolean;
  encontradas: OrdemNaEstrutura[];
}
