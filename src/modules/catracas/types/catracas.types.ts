/* Espelho dos tipos de src/lib/catracas/catracas.ts (sem senha nem hash de digital). */

export interface Catraca {
  id: string;
  nome: string;
  host: string;
  usuario: string;
  ativo: boolean;
  intervaloMinutos: number | null;
  /* Coleta automática só de passagens; null = só junto com a sincronização ou pelo botão. */
  intervaloPassagensMinutos: number | null;
  empresas: string[];
  numeroSerie: string | null;
  versaoFirmware: string | null;
  digitosCartao: number | null;
  ultimaSincronizacaoEm: string | null;
  ultimaColetaEm: string | null;
  ultimoBilheteId: number | null;
  ultimoErro: string | null;
  totalPessoas: number;
  totalComDigital: number;
  emAndamento: boolean;
  criadoEm: string;
  atualizadoEm: string;
  atualizadoPor: string | null;
}

export interface InfoCatraca {
  nomeProduto: string;
  numeroSerial: string;
  versaoFirmware: string;
  moduloBiometrico: boolean;
  digitosCartao: number;
}

export interface ResultadoTesteCatraca {
  sucesso: boolean;
  mensagem: string;
  info: InfoCatraca | null;
}

export interface PessoaCatraca {
  cartao: string;
  codEmpresa: string;
  codFuncionario: number;
  nome: string;
  qtdDigitais: number;
  sincronizadoEm: string;
}

/* completa = cadastro de todo mundo + passagens; pessoas = só as escolhidas + passagens; passagens = só a coleta. */
export type TipoExecucao = "completa" | "pessoas" | "passagens";

export type StatusExecucao = "em_andamento" | "sucesso" | "parcial" | "erro" | "cancelado";

export interface ExecucaoCatraca {
  id: string;
  catracaId: string;
  catracaNome: string;
  iniciadoEm: string;
  finalizadoEm: string | null;
  status: StatusExecucao;
  disparadoPor: string | null;
  incluidos: number;
  atualizados: number;
  removidos: number;
  digitaisEnviadas: number;
  passagensColetadas: number;
  avisos: string[];
  mensagemErro: string | null;
  /* Quantas pessoas, quando foi só de pessoas escolhidas; null = completa. */
  pessoasEscolhidas: number | null;
  tipo: TipoExecucao;
}

export interface ResumoExecucao {
  incluidos: number;
  atualizados: number;
  removidos: number;
  digitaisEnviadas: number;
  passagensColetadas: number;
  avisos: string[];
}

/* Funcionário do SIA na busca para escolher quem sincronizar. */
export interface FuncionarioSiaCatraca {
  codEmpresa: string;
  codFuncionario: number;
  nome: string;
  ativo: boolean;
  cartao: string | null;
  qtdDigitais: number;
  naCatraca: boolean;
}

export interface Passagem {
  id: number;
  catracaId: string;
  catracaNome: string;
  tipo: number;
  dataHora: string;
  cartao: string;
  codEmpresa: string | null;
  codFuncionario: number | null;
  nome: string | null;
  /* Do mapa de eventos; null = código ainda sem descrição. */
  eventoDescricao: string | null;
  eventoCategoria: CategoriaEvento | null;
}

/* Todas as passagens do filtro (até o teto), para exportar. */
export interface PassagensExportacao {
  itens: Passagem[];
  total: number;
  truncado: boolean;
}

export interface PassagensPaginadas {
  itens: Passagem[];
  totalRegistros: number;
  totalPaginas: number;
  pagina: number;
}

export type CategoriaEvento = "entrada" | "saida" | "bloqueado" | "funcao" | "outro";

export interface EventoCatraca {
  codigo: number;
  descricao: string;
  categoria: CategoriaEvento;
  totalPassagens: number;
  atualizadoEm: string;
  atualizadoPor: string | null;
}

export interface CodigoSemDescricao {
  codigo: number;
  totalPassagens: number;
  ultimaEm: string;
}

export interface MapaEventos {
  eventos: EventoCatraca[];
  semDescricao: CodigoSemDescricao[];
}
