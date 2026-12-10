import type {
  Ambiente3dx,
  Plugin3dx,
  FiltroStatusExecucao3dx,
  GatilhoExecucao3dx,
  ModoPlugin3dx,
  NivelEvento3dx,
  SituacaoArquivoVisualizacao3dx,
  SituacaoLinkable3dx,
  StatusExecucao3dx,
  StatusVerificacao3dx,
} from "../types/plugins3dx.types";

type VarianteBadge = "neutral" | "success" | "warning" | "danger" | "info" | "primary";

export const MODO: Record<ModoPlugin3dx, { label: string; variante: VarianteBadge; descricao: string }> = {
  DESLIGADO: {
    label: "Desligado",
    variante: "neutral",
    descricao: "Não faz nada e não registra nada.",
  },
  SIMULACAO: {
    label: "Simulação",
    variante: "info",
    descricao: "Não altera nada no 3DEXPERIENCE: só registra aqui o que faria.",
  },
  ATIVO: {
    label: "Ativo",
    variante: "success",
    descricao: "Faz as alterações no 3DEXPERIENCE e registra tudo aqui.",
  },
};

/* Dev (dev-plm) e produção dividem banco e fila: o ambiente aparece em tudo. */
export const AMBIENTE: Record<Ambiente3dx, { label: string; variante: VarianteBadge }> = {
  PRODUCAO: { label: "Produção", variante: "primary" },
  TESTE: { label: "Teste", variante: "info" },
};

/* Verificação do ambiente 3DX: status geral de cada item (versão do 3DSpace, padrão de visualização). */
export const STATUS_VERIFICACAO: Record<StatusVerificacao3dx, { label: string; variante: VarianteBadge }> = {
  ok: { label: "OK", variante: "success" },
  alerta: { label: "Atenção", variante: "warning" },
  erro: { label: "Erro", variante: "danger" },
};

/* Padrão de visualização ("Abrir com"): valor geral do nó e situação de cada arquivo. */
export const SITUACAO_VISUALIZACAO: Record<SituacaoArquivoVisualizacao3dx, { label: string; variante: VarianteBadge }> = {
  aplicado: { label: "Aplicado", variante: "success" },
  perdido: { label: "Perdido: reaplicar", variante: "warning" },
  mudou: { label: "Mudou: analisar no dev", variante: "danger" },
  ausente: { label: "Arquivo ausente", variante: "danger" },
};

/* Nome curto de cada plugin, para tabela, fila e detalhe (o nome completo vem do banco). */
export const NOME_CURTO_PLUGIN: Record<string, string> = {
  "duplicate-title": "Título na duplicação",
  "replace-revision": "Revisão nos conjuntos",
  "drawing-config-link": "Desenho por configuração",
  "maturity-state": "Estado pelo banco",
  "ief-checkin": "Salvamento do conector",
  "advanced-duplicate": "Duplicação avançada",
  "thumbnail-discovery": "Miniaturas: busca",
  "thumbnail-builder": "Miniaturas: gerador",
  "linkable-refresh": "Visualização 3D",
};

export function nomeCurtoPlugin(chave: string): string {
  return NOME_CURTO_PLUGIN[chave] ?? chave;
}

export const STATUS_EXECUCAO: Record<StatusExecucao3dx, { label: string; variante: VarianteBadge }> = {
  pendente: { label: "Na fila", variante: "neutral" },
  processando: { label: "Processando", variante: "info" },
  concluida: { label: "Concluída", variante: "success" },
  parcial: { label: "Parcial", variante: "warning" },
  falha: { label: "Falha", variante: "danger" },
  ignorada: { label: "Ignorada", variante: "neutral" },
  cancelada: { label: "Cancelada", variante: "neutral" },
};

/* Liberação que não se concretizou no 3DX: é uma "ignorada" com motivo próprio, mostrada à parte. */
export const STATUS_BARRADA: { label: string; variante: VarianteBadge; descricao: string } = {
  label: "Barrada",
  variante: "warning",
  descricao: "A liberação não se concretizou no 3DEXPERIENCE (barrada por regra, como filho não liberado, ou cancelada).",
};

/* Rótulo e cor da execução: o status do banco, ou "Barrada" quando é uma liberação que não se concretizou. */
export function situacaoExecucao(execucao: { status: StatusExecucao3dx; barrada?: boolean }): {
  label: string;
  variante: VarianteBadge;
} {
  return execucao.barrada ? STATUS_BARRADA : STATUS_EXECUCAO[execucao.status];
}

/* Opções do filtro de status: os do banco, com "Barrada" logo depois de "Ignorada". */
export const OPCOES_FILTRO_STATUS: { value: FiltroStatusExecucao3dx; label: string }[] = (
  Object.entries(STATUS_EXECUCAO) as [StatusExecucao3dx, { label: string }][]
).flatMap(([valor, info]): { value: FiltroStatusExecucao3dx; label: string }[] =>
  valor === "ignorada"
    ? [
        { value: valor, label: info.label },
        { value: "barrada" as const, label: STATUS_BARRADA.label },
      ]
    : [{ value: valor, label: info.label }]
);

export function rotuloFiltroStatus(status: FiltroStatusExecucao3dx): string {
  return status === "barrada" ? STATUS_BARRADA.label : STATUS_EXECUCAO[status].label;
}

/*
 * Trabalho na fila que espera a hora de rodar (ex.: conferir de novo se a liberação foi gravada):
 * "próxima conferência às 18:20:35". null quando roda assim que um nó estiver livre.
 */
export function proximaTentativa(execucao: { status: StatusExecucao3dx; executarApos: string | null }): string | null {
  if (execucao.status !== "pendente" || !execucao.executarApos) return null;
  const data = new Date(execucao.executarApos);
  if (Number.isNaN(data.getTime()) || data.getTime() <= Date.now()) return null;
  return data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export const GATILHO: Record<GatilhoExecucao3dx, string> = {
  liberacao: "Liberação",
  duplicacao: "Duplicação",
  noturna: "Rotina noturna",
  manual: "Manual (Portal)",
  consulta: "Consulta (integrador)",
  salvamento: "Salvamento (conector)",
  descoberta: "Busca periódica",
  carga_antiga: "Carga antiga",
  reagendado: "Nova tentativa (reserva)",
  vigia: "Vigia de duplicidade",
};

export const NIVEL_EVENTO: Record<NivelEvento3dx, { label: string; variante: VarianteBadge }> = {
  info: { label: "Info", variante: "info" },
  aviso: { label: "Aviso", variante: "warning" },
  erro: { label: "Erro", variante: "danger" },
};

/* Ações registradas pelos plugins em cada item (as "seria_*" são da simulação). */
export const ACAO_ITEM: Record<string, string> = {
  titulo_alterado: "Título alterado",
  seria_titulo_alterado: "Título seria alterado",
  instancia_substituida: "Revisão trocada no conjunto",
  seria_instancia_substituida: "Revisão seria trocada",
  revisao_obsoleta: "Revisão obsoletada",
  seria_revisao_obsoleta: "Revisão seria obsoletada",
  pai_nao_liberado: "Conjunto não liberado (mantido)",
  pai_reservado: "Conjunto reservado (troca adiada)",
  seria_adiado_reservado: "Conjunto reservado (seria adiado)",
  pai_reservado_pendente: "Conjunto ainda reservado (não trocado)",
  pai_ja_atualizado: "Conjunto já atualizado (nada a trocar)",
  duplicidade_encontrada: "Componente duplicado no conjunto",
  duplicidade_ja_avisada: "Duplicidade já avisada",
  vinculo_criado: "Vínculo criado",
  seria_vinculo_criado: "Vínculo seria criado",
  estado_corrigido: "Estado entregue do banco",
  seria_estado_corrigido: "Estado seria entregue do banco",
  /* miniaturas: busca (thumbnail-discovery) e gerador (thumbnail-builder) */
  enfileirado: "Na fila do gerador",
  seria_enfileirado: "Iria para a fila do gerador",
  nao_confirmada: "Miniatura não apareceu",
  miniatura_gerada: "Miniatura gerada",
  seria_gerada: "Miniatura seria gerada",
  miniatura_confirmada: "Miniatura conferida no 3DSpace",
  falha_lote: "Lote do gerador falhou",
  /* visualização 3D (linkable-refresh) */
  familia_enfileirada: "Enviada para geração do linkable",
  seria_gerado: "Linkable seria pedido ao conversor",
  job_criado: "Job do linkable criado no conversor",
  ja_na_fila: "Já havia job no conversor",
  linkable_confirmado: "Linkable conferido no 3DSpace",
  linkable_falhou: "Linkable não foi gerado",
};

/* Situação de uma família na lista de pendências do linkable (portal_3dx_linkable_pendencias). */
export const SITUACAO_LINKABLE: Record<SituacaoLinkable3dx, { label: string; variante: VarianteBadge; descricao: string }> = {
  sem: { label: "Sem linkable", variante: "warning", descricao: "Alguma configuração não tem o linkable (3D na web)." },
  defasado: {
    label: "Desatualizado",
    variante: "warning",
    descricao: "A peça foi salva de novo e o linkable ficou da versão anterior.",
  },
  na_fila: { label: "No conversor", variante: "info", descricao: "Job criado; aguardando o conversor (SLDSRV)." },
  falhou: {
    label: "Falhou",
    variante: "danger",
    descricao: "O conversor falhou ou não pegou o job. Só é pedido de novo se a peça for salva ou pelo botão Gerar.",
  },
};

/*
 * O agente de miniaturas (Windows) grava core_versao "agente" no heartbeat: não usa o núcleo do 3DSpace, então a
 * tela troca os textos de nó do 3DSpace (núcleo, triel-plugins.properties, STAGING) pelos do agente.
 */
export const CORE_VERSAO_AGENTE = "agente";

export function ehNoAgente(no: { coreVersao: string | null }): boolean {
  return no.coreVersao === CORE_VERSAO_AGENTE;
}

export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  /* O banco devolve hora local sem fuso (CONVERT 126): o navegador interpreta como hora local, que é o esperado. */
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/* Sem segundos: para textos curtos (quem alterou e quando). */
export function formatarDataHoraCurta(iso: string | null | undefined): string {
  if (!iso) return "—";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/* Data de lançamento de uma versão vem como AAAA-MM-DD (sem hora): formata sem passar por Date (evita fuso). */
export function formatarDataLancamento(data: string | null): string {
  if (!data) return "";
  const [ano, mes, dia] = data.split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data;
}

/* Versões antigas dos plugins eram só "5", "4": mostra sempre com "v". */
export function rotuloVersao(versao: string): string {
  return `v${versao}`;
}

export function formatarDuracao(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1).replace(".", ",")} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s % 60)} s`;
}

export function rotuloObjeto(nome: string | null, revisao: string | null, titulo: string | null): string {
  const base = [nome, revisao].filter(Boolean).join(" ");
  return titulo && titulo !== nome ? `${base} — ${titulo}` : base || "—";
}

/* Nó do 3DSpace vem como "host:/App/Tomee/Tomee3DSpaceNode1" — mostra só o essencial. */
export function rotuloNo(no: string | null): string {
  if (!no) return "—";
  const [host, base] = no.split(":", 2);
  const pasta = base?.split("/").filter(Boolean).pop();
  return pasta ? `${host} · ${pasta}` : no;
}

/* Componente do núcleo comum na tabela de versões (os plugins usam a própria chave). */
export const NUCLEO = "core";
/* Padrão de visualização do "Abrir com": melhoria sem plugin (sem modo nem nós), só com histórico de versões. */
export const VISUALIZACAO = "visualizacao";
/* Gerador de miniaturas: roda no agente Windows (sem nós do 3DSpace) e mostra o ritmo da fila. */
export const CHAVE_GERADOR = "thumbnail-builder";

/*
 * Grupos da visão geral e uma linha do que cada plugin faz (o nome completo e a descrição longa vêm do banco).
 * Plugin novo fora desta lista aparece em "Outros" até ganhar o seu grupo aqui.
 */
export const GRUPOS_PLUGIN: { grupo: string; descricao: string; plugins: { chave: string; resumo: string }[] }[] = [
  {
    grupo: "Liberação e estrutura",
    descricao: "Agem quando um item é duplicado ou liberado.",
    plugins: [
      { chave: "duplicate-title", resumo: "Título automático na duplicação" },
      { chave: "replace-revision", resumo: "Troca a revisão nos conjuntos liberados" },
      { chave: "drawing-config-link", resumo: "Liga o desenho a todas as configurações da peça" },
      { chave: "maturity-state", resumo: "Estado de maturidade lido do banco para o integrador" },
    ],
  },
  {
    grupo: "Conector CAD",
    descricao: "Salvamento e duplicação pelo SOLIDWORKS e pela janela do 3DEXPERIENCE.",
    plugins: [
      { chave: "ief-checkin", resumo: "Correção do salvamento pelo conector" },
      { chave: "advanced-duplicate", resumo: "Janela de duplicação avançada" },
    ],
  },
  {
    grupo: "Visualização",
    descricao: "Miniaturas e o 3D na web das peças SOLIDWORKS.",
    plugins: [
      { chave: "thumbnail-discovery", resumo: "Acha os itens sem miniatura" },
      { chave: "thumbnail-builder", resumo: "Gera as miniaturas (agente Windows)" },
      { chave: "linkable-refresh", resumo: "Gera o linkable que falta ou está desatualizado" },
    ],
  },
];

export function grupoDoPlugin(chave: string): { grupo: string; resumo: string | null } {
  for (const g of GRUPOS_PLUGIN) {
    const p = g.plugins.find((item) => item.chave === chave);
    if (p) return { grupo: g.grupo, resumo: p.resumo };
  }
  return { grupo: "Outros", resumo: null };
}

/* Um ponto de atenção da visão geral (cada um abre a página do plugin). */
export interface AlertaPlugin3dx {
  chave: string;
  nivel: "danger" | "warning";
  texto: string;
}

/*
 * O que pede atenção agora, a partir dos dados da visão geral: nó sem contato ou sem ambiente, autoteste com
 * falha, modo em uso diferente do configurado, falhas nas últimas 24 h e job de linkable que o conversor não pegou.
 * Agentes do gerador sem contato há dias são esperados (máquina desligada) e entram como aviso, não erro. Nó parado
 * de um ambiente em que o plugin está desligado não gera alerta nenhum.
 */
export function alertasPlugins(plugins: Plugin3dx[]): AlertaPlugin3dx[] {
  const lista: AlertaPlugin3dx[] = [];
  for (const p of plugins) {
    const nome = nomeCurtoPlugin(p.chave);
    const ativos = p.ambientes.PRODUCAO.modo !== "DESLIGADO" || p.ambientes.TESTE.modo !== "DESLIGADO";
    for (const no of p.nos) {
      const ondeNo = rotuloNo(no.no).split(" · ")[0];
      const modoEsperado = no.ambiente ? p.ambientes[no.ambiente].modo : "DESLIGADO";
      if (!no.ambiente) {
        lista.push({ chave: p.chave, nivel: "danger", texto: `${nome}: ${ondeNo} sem ambiente (plugins desligados nele)` });
      }
      if (no.atrasado && modoEsperado !== "DESLIGADO") {
        lista.push({
          chave: p.chave,
          nivel: ehNoAgente(no) ? "warning" : "danger",
          texto: `${nome}: ${ondeNo} sem contato desde ${formatarDataHoraCurta(no.ultimoContato)}`,
        });
      }
      // nó parado de um ambiente desligado (ex.: agente de teste desativado): o último autoteste é velho, não alerta
      if (no.autoteste === "falha" && !(no.atrasado && modoEsperado === "DESLIGADO")) {
        lista.push({ chave: p.chave, nivel: "danger", texto: `${nome}: autoteste falhou em ${ondeNo}` });
      }
      if (no.modoEmUso && no.ambiente && no.modoEmUso !== modoEsperado && !no.atrasado) {
        lista.push({
          chave: p.chave,
          nivel: "warning",
          texto: `${nome}: ${ondeNo} usando ${MODO[no.modoEmUso].label} (configurado ${MODO[modoEsperado].label})`,
        });
      }
    }
    if (ativos && p.estatisticas.falhas24h > 0) {
      lista.push({
        chave: p.chave,
        nivel: "warning",
        texto: `${nome}: ${p.estatisticas.falhas24h} execução(ões) com falha nas últimas 24 h`,
      });
    }
    for (const r of p.linkable ?? []) {
      if (r.conversorParado > 0) {
        lista.push({
          chave: p.chave,
          nivel: "danger",
          texto: `${nome}: ${r.conversorParado} job(s) que o conversor não pegou em ${AMBIENTE[r.ambiente].label} (conferir a SLDSRV)`,
        });
      }
    }
  }
  return lista.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "danger" ? -1 : 1));
}
