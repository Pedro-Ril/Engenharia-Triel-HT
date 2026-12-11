import "server-only";

import { encerrarExecucoesOrfas, listarCatracas } from "./catracas";
import { catracaEmAndamento, executarSincronizacao } from "./sincronizacao";

/*
 * Confere a cada minuto quais catracas ativas, com intervalo
 * automático, já passaram do intervalo desde a última sincronização --
 * mesmo esquema do agendador de matéria-prima: se corrige sozinho
 * depois de reiniciar o servidor. Roda uma catraca por vez.
 */
const INTERVALO_VERIFICACAO_MS = 60 * 1000;

let verificando = false;

async function sincronizarVencidas() {
  if (verificando) return;
  verificando = true;

  try {
    const agora = Date.now();
    const catracas = await listarCatracas(true);

    for (const catraca of catracas) {
      if (!catraca.intervaloMinutos || catraca.empresas.length === 0) continue;
      if (catraca.emAndamento || catracaEmAndamento(catraca.id)) continue;

      const ultima = catraca.ultimaSincronizacaoEm ? new Date(catraca.ultimaSincronizacaoEm).getTime() : 0;
      if (agora - ultima < catraca.intervaloMinutos * 60 * 1000) continue;

      try {
        await executarSincronizacao(catraca.id, null);
      } catch (error) {
        console.error(`Erro na sincronização automática da catraca ${catraca.nome}:`, error);
      }
    }
  } catch (error) {
    console.error("Erro no agendador de catracas:", error);
  } finally {
    verificando = false;
  }
}

declare global {
  var portalCatracasSchedulerIniciado: boolean | undefined;
}

export function iniciarAgendadorCatracas() {
  if (global.portalCatracasSchedulerIniciado) return;
  global.portalCatracasSchedulerIniciado = true;

  /* Execução que ficou "em andamento" quando o servidor caiu nunca vai terminar sozinha. */
  encerrarExecucoesOrfas().catch((error) => {
    console.error("Erro ao encerrar execuções órfãs das catracas:", error);
  });

  setInterval(() => {
    sincronizarVencidas().catch((error) => {
      console.error("Erro inesperado no agendador de catracas:", error);
    });
  }, INTERVALO_VERIFICACAO_MS);
}
