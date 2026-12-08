export type StatusChamado =
  | "aberto"
  | "em_andamento"
  | "pausado"
  | "aguardando_confirmacao"
  | "resolvido"
  | "fechado";
export type PrioridadeChamado = "baixa" | "media" | "alta" | "urgente";
export type AutorTipoMensagem = "solicitante" | "atendente" | "sistema";

export interface SetorChamado {
  id: string;
  nome: string;
}

export interface CategoriaChamado {
  id: string;
  setorId: string;
  setorNome: string;
  nome: string;
  ativo: boolean;
  ordem: number;
}

export interface ChamadoAnexo {
  id: string;
  nomeArquivo: string;
  tipoMime: string;
  tamanhoBytes: number;
  criadoEm: string;
}

export interface ChamadoMensagem {
  id: string;
  autorNome: string;
  autorTipo: AutorTipoMensagem;
  interno: boolean;
  /* Texto puro quando formato = "texto"; HTML já limpo pelo servidor quando "html". */
  texto: string;
  formato: "texto" | "html";
  criadoEm: string;
  anexos: ChamadoAnexo[];
}

export interface ChamadoResumo {
  id: string;
  numero: number;
  setorId: string;
  setorNome: string;
  titulo: string;
  status: StatusChamado;
  /* Pausado com motivo cadastrado: o nome do motivo, que aparece no lugar de "Pausado". */
  motivoPausa: string | null;
  /* Pausa em aberto (só em chamado pausado) -- vai no tooltip do selo de status. */
  pausaAtual: PausaAtualResumo | null;
  prioridade: PrioridadeChamado;
  solicitanteNome: string;
  atendenteNome: string | null;
  empresa: string | null;
  /* Unidade da empresa -- id para filtro, nome como estava na abertura. */
  unidadeId: string | null;
  unidade: string | null;
  solicitanteDepartamento: string | null;
  categoriaId: string | null;
  categoriaNome: string | null;
  publico: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

/* Espelho de src/lib/chamados/chamados.ts (PausaAtualResumo). */
export interface PausaAtualResumo {
  /* "Motivo - observação" com motivo cadastrado; só a observação sem. */
  observacao: string;
  pausadoPorNome: string;
  pausadoEm: string;
}

/* Espelho de src/lib/empresas/unidades.ts (OpcoesUnidadeChamado). */
export interface UnidadeResumo {
  id: string;
  nome: string;
}

export interface OpcoesUnidadeChamado {
  modo: "nenhuma" | "fixa" | "escolher";
  unidades: UnidadeResumo[];
}

/* Filtro de empresa (fila/dashboard): filtra pelo código gravado no chamado, mostra o nome cadastrado. */
export interface OpcaoEmpresaFiltro {
  codigo: string;
  nome: string;
}

/* Listas para o atendente preencher empresa/unidade/departamento de um chamado aberto sem login. */
export interface OpcoesDadosSemLogin {
  empresas: OpcaoEmpresaFiltro[];
  /* Chave: código da empresa. */
  unidadesPorEmpresa: Record<string, UnidadeResumo[]>;
  departamentos: string[];
}

/* Filtro de unidade (fila/dashboard) -- ver listarUnidadesComChamados. */
export interface OpcaoUnidadeFiltro {
  id: string;
  rotulo: string;
}

export interface OpcaoAtendenteFiltro {
  id: string;
  nome: string;
}

/* Só a fila de atendimento devolve esse campo extra — ver listarFilaAtendimento no servidor. */
export interface ChamadoResumoFila extends ChamadoResumo {
  temInteracaoNova: boolean;
  /* Nomes dos atendentes adicionais -- "Responsável +N" na coluna Atendente, lista no tooltip. */
  atendentesAdicionaisNomes: string[];
  /* Colunas opcionais da fila (o atendente escolhe quais mostrar). */
  patrimonio: string | null;
  patrimonioDescricao: string | null;
  dataPrevistaConclusao: string | null;
  solicitanteContato: string | null;
}

export interface Chamado extends ChamadoResumo {
  solicitanteUsuarioId: string | null;
  solicitanteContato: string | null;
  atendenteUsuarioId: string | null;
  resolvidoEm: string | null;
  fechadoEm: string | null;
  dataPrevistaConclusao: string | null;
  /* Nº de patrimônio do equipamento, informado (opcionalmente) na abertura. */
  patrimonio: string | null;
  /* Descrição do bem no ERP (foto de quando o patrimônio foi informado; null = não achou). */
  patrimonioDescricao: string | null;
  criadoPorUsuarioId: string | null;
  criadoPorNome: string | null;
  /* Nome cadastrado da empresa (o `empresa` é o código); sem cadastro, o próprio código. */
  empresaNome: string | null;
  mensagens: ChamadoMensagem[];
  /* Pausas, da mais antiga para a mais nova (a aberta, se houver, por último). */
  pausas: ChamadoPausa[];
  /* Atendentes incluídos pelo responsável para trabalhar junto (o responsável não entra aqui). */
  atendentesAdicionais: AtendenteAdicionalChamado[];
  ehAtendente: boolean;
  ehDono: boolean;
  ehEmCopia: boolean;
}

/* Espelho de src/lib/chamados/chamados.ts (AtendenteAdicionalChamado). */
export interface AtendenteAdicionalChamado {
  usuarioId: string;
  nome: string;
  email: string | null;
}

/* Espelho de src/lib/chamados/chamados.ts (ChamadoPausa). */
export interface ChamadoPausa {
  id: string;
  pausadoEm: string;
  pausadoPorNome: string;
  /* Nome do motivo cadastrado (como era na hora da pausa); null = só observação. */
  motivoPausaNome: string | null;
  /* Texto completo: "Motivo - observação" com motivo, só a observação sem. */
  motivo: string;
  retomadoEm: string | null;
  retomadoPorNome: string | null;
  observacaoRetomada: string | null;
  /* Até a retomada; pausa ainda aberta conta até agora. */
  minutos: number;
}

/* Espelho de src/lib/chamados/bens-erp.ts (BemErp). */
export interface BemErp {
  patrimonio: string;
  descricao: string;
  /* Só na consulta exata; na busca vem null. */
  descricaoCompleta: string | null;
  situacao: "ATIVO" | "BAIXADO" | "PARCIAL" | null;
  local: string | null;
  centroCusto: string | null;
  dataAquisicao: string | null;
}

/* Espelho de src/lib/chamados/motivos-pausa.ts (MotivoPausaChamado). */
export interface MotivoPausaChamado {
  id: string;
  setorId: string;
  setorNome: string;
  nome: string;
  ativo: boolean;
  ordem: number;
}

/* Opção da tela de pausar (GET /api/chamados/[numero]/motivos-pausa). */
export interface OpcaoMotivoPausa {
  id: string;
  nome: string;
}

export interface UsuarioCopiaChamado {
  usuarioId: string;
  nome: string;
  email: string | null;
}

export interface ChamadosAtendente {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  setorId: string;
  setorNome: string;
}

/* Espelho de src/lib/chamados/visualizadores-dashboard.ts -- vê o dashboard do setor sem ser atendente. */
export interface VisualizadorDashboardChamados {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  setorId: string;
  setorNome: string;
}

export interface SetorAceiteChamados {
  id: string;
  nome: string;
  aceitaChamados: boolean;
  /* Prazo próprio de fechamento automático, em horas: null = padrão geral, 0 = não fecha sozinho. */
  autoResolucaoHoras: number | null;
}

export interface TotaisPorStatus {
  total: number;
  aberto: number;
  emAndamento: number;
  pausado: number;
  aguardandoConfirmacao: number;
  resolvido: number;
  fechado: number;
}

export interface ContagemPrioridade {
  prioridade: PrioridadeChamado;
  total: number;
}

export interface ContagemSetor {
  setorId: string;
  setorNome: string;
  total: number;
}

export interface ContagemDia {
  dia: string;
  total: number;
}

export interface ContagemAtendente {
  atendenteNome: string;
  total: number;
}

export interface ContagemEmpresa {
  empresa: string;
  total: number;
}

export interface ContagemDepartamento {
  departamento: string;
  total: number;
}

export interface ContagemUnidade {
  unidade: string;
  total: number;
}

export interface ContagemCategoria {
  categoria: string;
  total: number;
}

/* Linha da lista do relatório exportado do dashboard (ver listarChamadosRelatorio). */
export interface ChamadoRelatorio {
  numero: number;
  titulo: string;
  setorNome: string;
  categoriaNome: string | null;
  empresa: string | null;
  unidade: string | null;
  solicitanteNome: string;
  solicitanteDepartamento: string | null;
  atendenteNome: string | null;
  status: StatusChamado;
  prioridade: PrioridadeChamado;
  criadoEm: string;
  resolvidoEm: string | null;
  fechadoEm: string | null;
  dataPrevistaConclusao: string | null;
}

export interface RelatorioChamados {
  itens: ChamadoRelatorio[];
  total: number;
  limite: number;
}

/* Espelho de src/lib/chamados/painel-tv.ts (BI de chamados para TV). */
export interface ChamadoTv {
  numero: number;
  titulo: string;
  setorNome: string;
  categoriaNome: string | null;
  solicitanteNome: string;
  solicitanteDepartamento: string | null;
  atendenteNome: string | null;
  status: StatusChamado;
  /* Pausado com motivo cadastrado: o nome do motivo (aparece no lugar de "Pausado"). */
  motivoPausa: string | null;
  prioridade: PrioridadeChamado;
  criadoEm: string;
  minutosAberto: number;
}

export interface PainelTvChamados {
  atualizadoEm: string;
  setorNome: string | null;
  totais: {
    emAberto: number;
    semAtendente: number;
    urgentesEmAberto: number;
    emAndamento: number;
    aguardandoConfirmacao: number;
    abertosHoje: number;
    resolvidosHoje: number;
    tempoMedioResolucaoHoras: number | null;
  };
  porDia: { dia: string; abertos: number; resolvidos: number }[];
  porPrioridade: { prioridade: PrioridadeChamado; total: number }[];
  porCategoria: { categoria: string; total: number }[];
  porAtendente: { atendente: string; total: number }[];
  aguardandoAtendente: ChamadoTv[];
  resolvidosRecentes: { numero: number; titulo: string; atendenteNome: string | null; resolvidoEm: string }[];
  emAberto: ChamadoTv[];
  emAbertoTotal: number;
}

export type EventoNotificacaoChamado =
  | "aberto"
  | "aceito"
  | "nova_resposta"
  | "resolvido_pendente"
  | "resolvido_automatico"
  | "reaberto"
  | "fechado"
  | "nova_mensagem_solicitante"
  | "adicionado_copia"
  | "aberto_atendente"
  | "solicitante_atribuido"
  | "solicitante_removido"
  | "pausado"
  | "retomado"
  | "atendente_adicionado";

export interface NotificacaoEmailChamado {
  id: string;
  chamadoNumero: number;
  chamadoTitulo: string;
  evento: EventoNotificacaoChamado;
  destinatarioEmail: string;
  destinatarioNome: string | null;
  assunto: string;
  sucesso: boolean;
  erroMensagem: string | null;
  enviadoEm: string;
}

export interface EstatisticasChamados {
  totais: TotaisPorStatus;
  tempoMedioResolucaoHoras: number | null;
  porPrioridade: ContagemPrioridade[];
  porSetor: ContagemSetor[];
  porDia: ContagemDia[];
  porAtendente: ContagemAtendente[];
  porEmpresa: ContagemEmpresa[];
  porUnidade: ContagemUnidade[];
  porDepartamento: ContagemDepartamento[];
  porCategoria: ContagemCategoria[];
}
