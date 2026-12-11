import "server-only";

import { encerrarExecucoesOrfas, listarCatracas } from "./catracas";
import { catracaEmAndamento, coletarSomentePassagens, executarSincronizacao } from "./sincronizacao";

/*
 * Confere a cada minuto, para cada catraca ativa:
 *  - sincronização completa (pessoas + passagens), se passou o
 *    intervalo desde a última;
 *  - senão, só a coleta de passagens, se passou o intervalo dela desde a
 *    última coleta.
 * Mesmo esquema do agendador de matéria-prima: se corrige sozinho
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

    const passou = (desde: string | null, minutos: number) =>
      agora - (desde ? new Date(desde).getTime() : 0) >= minutos * 60 * 1000;

    for (const catraca of catracas) {
      if (catraca.emAndamento || catracaEmAndamento(catraca.id)) continue;

      const completaVencida =
        catraca.intervaloMinutos !== null &&
        catraca.empresas.length > 0 &&
        passou(catraca.ultimaSincronizacaoEm, catraca.intervaloMinutos);

      if (completaVencida) {
        try {
          await executarSincronizacao(catraca.id, null);
        } catch (error) {
          console.error(`Erro na sincronização automática da catraca ${catraca.nome}:`, error);
        }
        continue;
      }

      if (catraca.intervaloPassagensMinutos !== null && passou(catraca.ultimaColetaEm, catraca.intervaloPassagensMinutos)) {
        /* Erros já vão para o histórico (sem repetir o mesmo a cada minuto). */
        await coletarSomentePassagens(catraca.id, null).catch(() => undefined);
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
