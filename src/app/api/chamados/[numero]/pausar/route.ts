import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredText } from "@/lib/auth/validation";
import { buscarChamadoPorNumero, LIMITE_OBSERVACAO_PAUSA, pausarChamado } from "@/lib/chamados/chamados";
import { origemPublicaEfetivaChamados } from "@/lib/chamados/chamados-config";
import { carregarContextoAcao } from "@/lib/chamados/api-helpers";
import { notificarSolicitanteChamado } from "@/lib/chamados/notificacoes-email";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

/* Corpo: { motivo } -- obrigatório; vira a observação da pausa e aparece no histórico. */
async function handlePOST(request: Request, context: RouteContext) {
  const { numero } = await context.params;

  const { contexto, erro } = await carregarContextoAcao(numero, null);
  if (erro) return erro;

  const { chamado, usuario, ehAtendente, ehDono } = contexto;

  if (!ehAtendente || !usuario) {
    return NextResponse.json(
      { ok: false, message: "Apenas atendentes deste setor podem pausar o chamado." },
      { status: 403 }
    );
  }

  try {
    const body: unknown = await request.json().catch(() => null);
    const motivo = requiredText(isObject(body) ? body.motivo : undefined, "observação", LIMITE_OBSERVACAO_PAUSA);

    const sucesso = await pausarChamado({
      chamadoId: chamado.id,
      usuarioId: usuario.id,
      usuarioNome: usuario.nomeExibicao,
      motivo,
    });

    if (!sucesso) {
      return NextResponse.json(
        { ok: false, message: "Só é possível pausar um chamado aberto ou em andamento." },
        { status: 409 }
      );
    }

    /* Ao solicitante, com a observação digitada (quem age no próprio chamado não recebe). */
    if (!ehDono) {
      await notificarSolicitanteChamado({
        chamado,
        evento: "pausado",
        origem: await origemPublicaEfetivaChamados(request),
        autorNome: usuario.nomeExibicao,
        mensagem: motivo ? { texto: motivo, formato: "texto" } : undefined,
      });
    }

    const atualizado = await buscarChamadoPorNumero(chamado.numero);
    return NextResponse.json({ ok: true, message: "Chamado pausado.", data: atualizado });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao pausar chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível pausar o chamado." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("chamados/[numero]/pausar", handlePOST);
