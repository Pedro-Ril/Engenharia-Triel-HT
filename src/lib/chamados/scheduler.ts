import "server-only";

import { buscarConfigChamados } from "./chamados-config";
import {
  buscarChamadoPorNumero,
  listarChamadosParaAutoResolucao,
  resolverAutomaticamente,
} from "./chamados";
import { notificarSolicitanteChamado } from "./notificacoes-email";

/*
 * Checa a cada 10 minutos se algum chamado está parado em
 * "aguardando_confirmacao" além do prazo configurado em
 * Administração → Chamados: o prazo próprio do setor
 * (portal_setores.auto_resolucao_horas, em horas; 0 = não fecha) ou,
 * sem ele, o padrão geral em dias (portal_chamados_config.dias_auto_resolucao,
 * NULL = desligado) -- ver listarChamadosParaAutoResolucao. Mesmo padrão
 * de setInterval fixo de src/lib/materias-primas/scheduler.ts. 10 min é só
 * a granularidade da checagem; com prazo em horas, 1 h atrasaria demais.
 */
const INTERVALO_VERIFICACAO_MS = 10 * 60 * 1000;

let verificandoAgora = false;

/*
 * Sem Request disponível aqui (não é uma rota de API) -- ao contrário
 * de origemPublicaEfetivaChamados, que cai de volta pro origin da
 * requisição quando url_publica não está configurada, aqui só resta a
 * própria config. Se não estiver configurada, o link do e-mail sai
 * quebrado, mas a resolução automática acontece de qualquer jeito --
 * não faz sentido travar a auto-resolução por causa do e-mail.
 */
async function verificarEResolverPendentes() {
  if (verificandoAgora) return;
  verificandoAgora = true;

  try {
    const config = await buscarConfigChamados();

    const origem = config.urlPublica ?? "";
    const chamados = await listarChamadosParaAutoResolucao(config.diasAutoResolucao);

    for (const { id, numero, horasLimite } of chamados) {
      try {
        const sucesso = await resolverAutomaticamente(id, horasLimite);
        if (!sucesso) continue;

        const chamado = await buscarChamadoPorNumero(numero);
        if (!chamado) continue;

        await notificarSolicitanteChamado({
          chamado,
          evento: "resolvido_automatico",
          origem,
        });
      } catch (error) {
        console.error(`Erro ao auto-resolver o chamado #${numero}:`, error);
      }
    }
  } catch (error) {
    console.error("Erro no agendador de auto-resolução de chamados:", error);
  } finally {
    verificandoAgora = false;
  }
}

declare global {
  var engChamadosAutoResolucaoSchedulerIniciado: boolean | undefined;
}

export function iniciarAgendadorAutoResolucaoChamados() {
  if (global.engChamadosAutoResolucaoSchedulerIniciado) return;
  global.engChamadosAutoResolucaoSchedulerIniciado = true;

  setInterval(() => {
    verificarEResolverPendentes().catch((error) => {
      console.error("Erro inesperado no agendador de auto-resolução de chamados:", error);
    });
  }, INTERVALO_VERIFICACAO_MS);
}
