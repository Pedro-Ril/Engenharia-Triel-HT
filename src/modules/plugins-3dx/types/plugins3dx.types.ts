/*
 * Plugins 3DX: o que roda dentro do 3DSpace (jars triel-3dx-core + 1 por plugin) e registra no banco do Portal.
 * Espelha as tabelas da migração 0172_plugins_3dx.sql.
 */

export type ModoPlugin3dx = "DESLIGADO" | "SIMULACAO" | "ATIVO";

/* Dev (dev-plm) e produção gravam no mesmo banco: tudo é separado por ambiente (migração 0173). */
export type Ambiente3dx = "PRODUCAO" | "TESTE";

export const AMBIENTES_3DX: Ambiente3dx[] = ["PRODUCAO", "TESTE"];

export type StatusExecucao3dx =
  | "pendente"
  | "processando"
  | "concluida"
  | "parcial"
  | "falha"
  | "ignorada"
  | "cancelada";

/*
 * Filtro de status da tela: os status do banco + "barrada" (liberação que não se concretizou no 3DX: status
 * ignorada, gatilho liberação, resumo do plugin dizendo que o objeto não ficou RELEASED). Não existe no banco.
 */
export type FiltroStatusExecucao3dx = StatusExecucao3dx | "barrada";

/*
 * consulta: o plugin maturity-state achou estado divergente na busca/estrutura que o integrador lê.
 * salvamento: o plugin ief-checkin registrou um salvamento pelo conector CAD que terminou com erro no servidor.
 * descoberta / carga_antiga: item sem miniatura achado pela busca periódica ou pela carga antiga (miniaturas).
 * reagendado: replace-revision voltando aos conjuntos que estavam reservados na hora da troca.
 * vigia: replace-revision conferindo se algum conjunto atualizado ficou com o componente duplicado.
 */
export type GatilhoExecucao3dx =
  | "liberacao"
  | "duplicacao"
  | "noturna"
  | "manual"
  | "consulta"
  | "salvamento"
  | "descoberta"
  | "carga_antiga"
  | "reagendado"
  | "vigia";

export type NivelEvento3dx = "info" | "aviso" | "erro";

export interface NoPlugin3dx {
  no: string;
  /* null = o nó não informou ambiente= no triel-plugins.properties (fica com todos os plugins desligados) */
  ambiente: Ambiente3dx | null;
  versao: string | null;
  jarMd5: string | null;
  coreVersao: string | null;
  modoEmUso: ModoPlugin3dx | null;
  iniciadoEm: string | null;
  ultimoContato: string;
  filaPendente: number | null;
  ultimoErro: string | null;
  ultimoErroEm: string | null;
  /* calculado: sem contato há mais de 3 minutos */
  atrasado: boolean;
  /*
   * Autoteste do núcleo (1.3.0+): as partes internas da Dassault que o plugin usa existem neste 3DSpace?
   * null = núcleo antigo, sem autoteste. "falha" depois de um hotfix = o plugin vai falhar até ser ajustado.
   */
  autoteste: "ok" | "falha" | null;
  /* o que faltou (classe ou classe#método), quando falhou */
  autotesteDetalhe: string | null;
}

export interface EstatisticasPlugin3dx {
  execucoes24h: number;
  itens24h: number;
  falhas24h: number;
  execucoes7d: number;
  itens7d: number;
  falhas7d: number;
  pendentes: number;
  ultimaExecucaoEm: string | null;
}

/* Modo e parâmetros de um plugin num ambiente. */
export interface ConfigAmbiente3dx {
  modo: ModoPlugin3dx;
  parametros: Record<string, unknown>;
  atualizadoPorNome: string | null;
  atualizadoEm: string | null;
}

export interface Plugin3dx {
  chave: string;
  nome: string;
  descricao: string | null;
  /* sempre com os dois ambientes, independente do filtro */
  ambientes: Record<Ambiente3dx, ConfigAmbiente3dx>;
  /* estatisticas, nos: já filtrados pelo ambiente pedido (sem filtro = ambos) */
  estatisticas: EstatisticasPlugin3dx;
  nos: NoPlugin3dx[];
  /* só no gerador de miniaturas (thumbnail-builder): ritmo das últimas 24 h e previsão da fila */
  ritmo?: RitmoGerador3dx;
  /* só na Visualização 3D (linkable-refresh): situação por ambiente; null = tabelas ainda não criadas (0190) */
  linkable?: ResumoLinkable3dx[] | null;
}

/*
 * Ritmo do gerador de miniaturas nas últimas 24 h, contando só o tempo em que ele estava gerando (soma da duração
 * dos lotes + a pausa entre lotes configurada), para a previsão não cair quando a fila ficou vazia.
 */
export interface RitmoGerador3dx {
  lotes24h: number;
  itens24h: number;
  geradas24h: number;
  /* null = menos de 3 itens em 24 h (pouco para estimar) */
  itensPorHora: number | null;
  /* minutos para esvaziar a fila atual nesse ritmo; null = sem ritmo ou fila vazia */
  minutosParaEsvaziar: number | null;
}

export interface EventoPlugin3dx {
  id: string;
  pluginChave: string | null;
  ambiente: Ambiente3dx | null;
  no: string | null;
  nivel: NivelEvento3dx;
  mensagem: string;
  detalhe: string | null;
  execucaoId: string | null;
  criadoEm: string;
}

export interface VisaoGeralPlugins3dx {
  plugins: Plugin3dx[];
}

/* Filtro do card "Avisos e erros recentes" (null = os dois). */
export type NivelAviso3dx = Extract<NivelEvento3dx, "aviso" | "erro">;

export interface PaginaEventos3dx {
  eventos: EventoPlugin3dx[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
}

export interface Execucao3dx {
  id: string;
  pluginChave: string;
  ambiente: Ambiente3dx;
  gatilho: GatilhoExecucao3dx;
  modo: ModoPlugin3dx;
  status: StatusExecucao3dx;
  correlacaoId: string | null;
  objetoNome: string | null;
  objetoRevisao: string | null;
  objetoTitulo: string | null;
  objetoTipo: string | null;
  atorLogin: string | null;
  atorNome: string | null;
  solicitadoPorNome: string | null;
  no: string | null;
  tentativas: number;
  enfileiradoEm: string;
  iniciadoEm: string | null;
  finalizadoEm: string | null;
  duracaoMs: number | null;
  totalItens: number | null;
  totalOk: number | null;
  totalFalhas: number | null;
  resumo: string | null;
  erro: string | null;
  /* trabalho na fila esperando a hora de rodar (ex.: conferir de novo se a liberação já foi gravada) */
  executarApos: string | null;
  /* calculado: liberação que não se concretizou no 3DX (barrada por regra ou cancelada) */
  barrada: boolean;
}

export interface ItemExecucao3dx {
  id: string;
  ordem: number;
  acao: string;
  sucesso: boolean;
  alvoNome: string | null;
  alvoRevisao: string | null;
  alvoTitulo: string | null;
  alvoTipo: string | null;
  alvoEstado: string | null;
  alvoOwner: string | null;
  valorAntes: string | null;
  valorDepois: string | null;
  mensagem: string | null;
}

export interface DetalheExecucao3dx {
  execucao: Execucao3dx;
  itens: ItemExecucao3dx[];
  eventos: EventoPlugin3dx[];
  relacionadas: Execucao3dx[];
}

export interface PaginaExecucoes3dx {
  execucoes: Execucao3dx[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
}

export interface FiltrosExecucoes3dx {
  ambiente?: Ambiente3dx | null;
  plugin?: string | null;
  status?: FiltroStatusExecucao3dx | null;
  gatilho?: GatilhoExecucao3dx | null;
  busca?: string | null;
  de?: string | null;
  ate?: string | null;
  pagina: number;
}

/* O ambiente diz qual 3DSpace processa (só os nós daquele ambiente pegam o trabalho). */
export type AcaoManual3dx = { ambiente: Ambiente3dx } & (
  | { plugin: "replace-revision"; acao: "reprocessar"; nome: string }
  /* Confere os conjuntos atualizados pelo plugin nos últimos dias procurando componente duplicado (só leitura). */
  | { plugin: "replace-revision"; acao: "vigia"; dias: number }
  | { plugin: "drawing-config-link"; acao: "reprocessar"; nome: string }
  | { plugin: "drawing-config-link"; acao: "varredura"; limite: number }
  /* Miniaturas: busca no período (datas AAAA-MM-DD) e manda os itens sem miniatura para o gerador. */
  | { plugin: "thumbnail-discovery"; acao: "carga_antiga"; de: string; ate: string; maxItens: number }
  /* Miniaturas: manda um item (última revisão) para o gerador, mesmo que já tenha miniatura. */
  | { plugin: "thumbnail-discovery"; acao: "gerar"; nome: string }
  /* Visualização 3D: pede o linkable de uma peça (família CAD) ao conversor, mesmo que esteja em dia. */
  | { plugin: "linkable-refresh"; acao: "gerar"; nome: string }
  /* Visualização 3D: confere a base inteira (de/ate null) ou as peças alteradas no período e refaz a lista. */
  | { plugin: "linkable-refresh"; acao: "varredura"; de: string | null; ate: string | null }
);

/* O que a carga antiga de miniaturas ainda deixa na fila de um ambiente. */
export interface CargaAntigaPendente3dx {
  /* itens pendentes no gerador (gatilho carga_antiga) */
  itens: number;
  /* buscas de carga antiga pedidas no Portal que ainda não começaram */
  buscas: number;
  /* buscas em andamento (não dá para cancelar: continuam mandando itens até terminar) */
  buscasRodando: number;
}

export interface Destinatario3dx {
  id: string;
  /* null = aviso geral do ambiente 3DX (evento ambiente_3dx), não de um plugin */
  pluginChave: string | null;
  evento: string;
  /* null = recebe dos dois ambientes */
  ambiente: Ambiente3dx | null;
  usuarioId: string | null;
  usuarioNome: string | null;
  email: string | null;
  nome: string | null;
  emailEfetivo: string | null;
  ativo: boolean;
  criadoEm: string;
}

export interface NovoDestinatario3dx {
  /* null para eventos gerais (EVENTOS_AVISO_3DX[evento].geral) */
  pluginChave: string | null;
  evento: string;
  ambiente?: Ambiente3dx | null;
  usuarioId?: string | null;
  email?: string | null;
  nome?: string | null;
}

/* Eventos que geram aviso por e-mail (a lista de destinatários é por plugin + evento). */
export const EVENTOS_AVISO_3DX: Record<
  string,
  { plugins: string[]; label: string; descricao: string; /* aviso do ambiente, sem plugin */ geral?: boolean }
> = {
  revisao_trocada: {
    plugins: ["replace-revision"],
    label: "Revisão trocada em conjuntos liberados",
    descricao: "Resumo: peça liberada, conjuntos atualizados e revisões que viraram obsoletas.",
  },
  falha: {
    plugins: [
      "duplicate-title",
      "replace-revision",
      "drawing-config-link",
      "maturity-state",
      "advanced-duplicate",
      "thumbnail-discovery",
      "thumbnail-builder",
    ],
    label: "Falha do plugin",
    descricao: "Execução terminou em falha ou parcial (algum objeto não foi tratado).",
  },
  /* ief-checkin: não é falha do plugin, é salvamento de usuário derrubado -- aviso à parte, em resumo. */
  salvamento_conector: {
    plugins: ["ief-checkin"],
    label: "Salvamento derrubado ou com erro (conector CAD)",
    descricao:
      "Resumo a cada 2 minutos: timer órfão ou verificação de cliente antiga de um salvamento cancelado derrubou a " +
      'sessão de um usuário (caixa em branco ou "Map.get … null" ao salvar), ou salvamento com erro no servidor.',
  },
  ambiente_3dx: {
    plugins: [],
    geral: true,
    label: "Ambiente 3DX (atualização e verificação)",
    descricao:
      "3DEXPERIENCE atualizado (hotfix), padrão de visualização perdido, nó do 3DSpace sem resposta, plugin sem " +
      "contato ou incompatível com a versão da Dassault -- e quando volta ao normal.",
  },
  relatorio_diario: {
    plugins: [],
    geral: true,
    label: "Relatório diário de uso",
    descricao:
      "Todo dia às 7h, o uso do dia anterior: resumo gerencial no e-mail e o detalhado em PDF e Excel anexos. " +
      "Destinatário com ambiente recebe só aquele ambiente; sem ambiente, os dois juntos.",
  },
};

/* Relatório diário (migração 0176): AMBOS = destinatário sem ambiente (produção e teste no mesmo relatório). */
export type EscopoRelatorio3dx = "AMBOS" | Ambiente3dx;

export interface EnvioRelatorio3dx {
  id: string;
  /* AAAA-MM-DD: o dia que o relatório cobre (o envio é no dia seguinte) */
  dataReferencia: string;
  escopo: EscopoRelatorio3dx;
  situacao: "pendente" | "enviado" | "falha";
  tentativas: number;
  destinatarios: string[];
  totalExecucoes: number | null;
  erro: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface EnviosRelatorio3dx {
  /* hora local em que o agendador manda o relatório do dia anterior */
  horaEnvio: number;
  envios: EnvioRelatorio3dx[];
}

/*
 * Nota de uma versão (migração 0174). Gravada pelo próprio jar na subida do nó: componente "core" (núcleo) ou a
 * chave do plugin. A lista vem da versão mais nova para a mais antiga em cada componente.
 */
export interface Versao3dx {
  componente: string;
  versao: string;
  lancadaEm: string | null;
  notas: string;
  registradoNo: string | null;
  registradoAmbiente: Ambiente3dx | null;
  registradoEm: string;
}

/*
 * Verificação do ambiente 3DX (migração 0175): o Portal confere cada nó do 3DSpace pela rede, sem login.
 *  - versao3dx: build do 3DSpace (muda quando a Dassault é atualizada);
 *  - visualizacao: padrão de visualização do "Abrir com" (4 arquivos estáticos).
 * status: ok | alerta (ex.: padrão perdido -- reaplicar o script) | erro (nó sem resposta, ou a Dassault mudou o
 * arquivo e precisa de análise no dev-plm).
 */
export type StatusVerificacao3dx = "ok" | "alerta" | "erro";
export type SituacaoArquivoVisualizacao3dx = "aplicado" | "perdido" | "mudou" | "ausente";

export interface ArquivoVisualizacao3dx {
  /* a partir de <contexto>/webapps/ */
  caminho: string;
  descricao: string;
  situacao: SituacaoArquivoVisualizacao3dx;
  mensagem: string | null;
}

export interface VerificacaoItem3dx {
  status: StatusVerificacao3dx;
  /* versao3dx: o build (ex.: 6.428.4.26105); visualizacao: aplicado | perdido | mudou */
  valor: string | null;
  mensagem: string | null;
  verificadoEm: string;
  /* desde quando está neste status/valor (ex.: quando a versão mudou) */
  mudouEm: string;
}

export interface Servidor3dx {
  id: string;
  nome: string;
  ambiente: Ambiente3dx;
  urlBase: string;
  ativo: boolean;
  /* null = ainda não verificado */
  versao3dx: VerificacaoItem3dx | null;
  visualizacao: (VerificacaoItem3dx & { arquivos: ArquivoVisualizacao3dx[] }) | null;
}

export interface VerificacaoAmbiente3dx {
  servidores: Servidor3dx[];
  intervaloMinutos: number;
  ultimaVerificacaoEm: string | null;
}

/* ------------------------------------------------------------------ visualização 3D (linkable-refresh) */

export type SituacaoLinkable3dx = "sem" | "defasado" | "na_fila" | "falhou";

export const SITUACOES_LINKABLE_3DX: SituacaoLinkable3dx[] = ["sem", "defasado", "na_fila", "falhou"];

/* Números de um ambiente: lista de pendências, últimos 7 dias e a última varredura completa. */
export interface ResumoLinkable3dx {
  ambiente: Ambiente3dx;
  modo: ModoPlugin3dx | null;
  sem: number;
  defasados: number;
  naFila: number;
  falhas: number;
  /* falhas porque o conversor não pegou o job no prazo (SLDSRV parada) */
  conversorParado: number;
  jobsCriados7d: number;
  confirmados7d: number;
  falhas7d: number;
  simulados7d: number;
  censo: {
    em: string;
    total: number;
    semLinkable: number;
    defasados: number;
    familias: number;
    duracaoMs: number | null;
  } | null;
}

export interface PendenciaLinkable3dx {
  id: string;
  ambiente: Ambiente3dx;
  familiaNome: string;
  revisao: string | null;
  titulo: string | null;
  situacao: SituacaoLinkable3dx;
  configuracoes: number;
  tentativas: number;
  ultimoJob: string | null;
  ultimoJobStatus: string | null;
  ultimoJobEm: string | null;
  ultimoErro: string | null;
  detectadoEm: string;
  atualizadoEm: string;
}

export interface PaginaLinkable3dx {
  resumo: ResumoLinkable3dx[];
  pendencias: PendenciaLinkable3dx[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
}

export interface FiltrosLinkable3dx {
  ambiente: Ambiente3dx | null;
  situacao: SituacaoLinkable3dx | null;
  busca: string | null;
  pagina: number;
}
