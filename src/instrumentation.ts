/*
 * Hook do Next.js (App Router) chamado uma única vez quando o
 * servidor sobe — usado aqui pra iniciar o agendador em processo
 * que sincroniza automaticamente o catálogo de matéria-prima
 * (Engenharia de Manufatura) quando um intervalo é configurado em
 * Administração > Matéria-Prima. Ver src/lib/materias-primas/scheduler.ts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  /* Processos locais (TV, Bloco de Notas, câmeras) sobem em qualquer ambiente; não disputam o banco. */
  const { iniciarSignalingSeNecessario } = await import(
    "@/lib/tv/signaling-processo"
  );
  iniciarSignalingSeNecessario();

  /* Edição ao vivo do Bloco de Notas (páginas compartilhadas) -- processo à parte, porta 3012. */
  const { iniciarColaboracaoSeNecessario } = await import(
    "@/lib/bloco-notas/colaboracao-processo"
  );
  iniciarColaboracaoSeNecessario();

  const { iniciarMediaMtxSeNecessario } = await import(
    "@/lib/semaforo/mediamtx-processo"
  );
  iniciarMediaMtxSeNecessario().then(async (online) => {
    if (!online) return;

    const { registrarTodasCamerasAtivasNoMediaMtx } = await import(
      "@/lib/semaforo/cameras"
    );
    await registrarTodasCamerasAtivasNoMediaMtx();
  });

  /* Agendadores só no Portal de produção (ver agendadoresLigados). */
  const { agendadoresLigados } = await import("@/lib/agendadores");
  if (!agendadoresLigados()) {
    console.warn(
      "[agendadores] Desligados neste servidor (NODE_ENV=%s). Para ligar num teste: AGENDADORES_ATIVOS=1.",
      process.env.NODE_ENV
    );
    return;
  }

  const { iniciarAgendadorMateriaPrima } = await import(
    "@/lib/materias-primas/scheduler"
  );
  iniciarAgendadorMateriaPrima();

  const { iniciarMonitoramentoAd } = await import(
    "@/lib/monitoramento/scheduler-apis"
  );
  iniciarMonitoramentoAd();

  const { iniciarLimpezaTransferencias } = await import(
    "@/lib/transferencia/scheduler"
  );
  iniciarLimpezaTransferencias();

  const { iniciarAgendadorNfEntrada } = await import(
    "@/lib/estoque-equipamentos-usados/nf-entrada-scheduler"
  );
  iniciarAgendadorNfEntrada();

  const { iniciarAgendadorExtratoErp } = await import(
    "@/lib/estoque-equipamentos-usados/extrato-scheduler"
  );
  iniciarAgendadorExtratoErp();

  const { iniciarAgendadorAutoResolucaoChamados } = await import(
    "@/lib/chamados/scheduler"
  );
  iniciarAgendadorAutoResolucaoChamados();

  const { iniciarAgendadorLiberacaoDesenhos } = await import(
    "@/lib/3dexperience/liberacao-agendada"
  );
  iniciarAgendadorLiberacaoDesenhos();

  const { iniciarAgendadorWorkstationsNvidia } = await import(
    "@/lib/workstations-nvidia/scheduler"
  );
  iniciarAgendadorWorkstationsNvidia();

  /* Plugins 3DX: avisos por e-mail (revisão trocada, falhas) e limpeza diária dos registros antigos. */
  const { iniciarAgendadorPlugins3dx } = await import("@/lib/plugins-3dx/notificacoes");
  iniciarAgendadorPlugins3dx();

  const { iniciarAgendadorAmbiente3dx } = await import("@/lib/plugins-3dx/ambiente-3dx");
  iniciarAgendadorAmbiente3dx();

  /* Plugins 3DX: relatório diário de uso (dia anterior, às 7h) para a lista do evento "relatorio_diario". */
  const { iniciarAgendadorRelatorioPlugins3dx } = await import("@/lib/plugins-3dx/relatorio-diario");
  iniciarAgendadorRelatorioPlugins3dx();

  /* Catracas Topdata: colaboradores do SIA -> catraca e coleta de passagens, no intervalo de cada catraca. */
  const { iniciarAgendadorCatracas } = await import("@/lib/catracas/scheduler");
  iniciarAgendadorCatracas();
}

/*
 * Hook do Next.js (App Router) chamado automaticamente pra
 * QUALQUER erro não tratado em rota de API, Server Component ou
 * Server Action — sem precisar adicionar `try/catch` manual em
 * cada uma das dezenas de rotas do portal. Alimenta a tabela
 * `portal_logs`, usada na tela de Monitoramento (Administração).
 *
 * Erros que uma rota já captura e responde como
 * `{ ok: false, message: ... }` (validação, regra de negócio)
 * NÃO passam por aqui — só o que realmente "vazou" sem
 * tratamento, que é o sinal que importa para saúde do sistema.
 */
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string; headers: NodeJS.Dict<string | string[]> },
  context: { routerKind: string; routePath: string; routeType: string }
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    const { registrarLog } = await import("@/lib/monitoramento/logs");

    const forwardedFor = request.headers["x-forwarded-for"];
    const ipOrigem = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)
      ?.split(",")[0]
      ?.trim();

    const mensagem = error instanceof Error ? error.message : String(error);
    const detalhes = error instanceof Error ? error.stack ?? null : null;

    await registrarLog({
      nivel: "erro",
      origem: `${context.routerKind} · ${context.routeType}`,
      mensagem,
      detalhes,
      metodo: request.method,
      caminho: request.path,
      ipOrigem: ipOrigem ?? null,
    });
  } catch (erroAoRegistrar) {
    console.error("Erro ao registrar log via onRequestError:", erroAoRegistrar);
  }
}
