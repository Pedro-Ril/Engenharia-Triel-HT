import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalText, requiredText } from "@/lib/auth/validation";
import {
  buscarChamadoPorNumero,
  descreverObservacaoPausa,
  LIMITE_OBSERVACAO_PAUSA,
  pausarChamado,
} from "@/lib/chamados/chamados";
import { buscarMotivoPausaValido } from "@/lib/chamados/motivos-pausa";
import { origemPublicaEfetivaChamados } from "@/lib/chamados/chamados-config";
import { carregarContextoAcao } from "@/lib/chamados/api-helpers";
import { notificarSolicitanteChamado } from "@/lib/chamados/notificacoes-email";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * Corpo: { motivo, motivoPausaId? }. `motivo` é a observação (obrigatória);
 * `motivoPausaId` é o motivo cadastrado do setor (opcional) -- com ele, o
 * chamado aparece com o nome do motivo no lugar de "Pausado" e o texto da
 * pausa vira "Motivo - observação".
 */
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
    const motivoPausaId = optionalText(isObject(body) ? body.motivoPausaId : undefined, "motivo da pausa", 60);

    if (motivoPausaId && !uuidPattern.test(motivoPausaId)) {
      throw new ValidationError("Motivo de pausa inválido.");
    }

    const motivoPausa = motivoPausaId ? await buscarMotivoPausaValido(motivoPausaId, chamado.setorId) : null;

    const sucesso = await pausarChamado({
      chamadoId: chamado.id,
      usuarioId: usuario.id,
      usuarioNome: usuario.nomeExibicao,
      motivo,
      motivoPausa: motivoPausa ? { id: motivoPausa.id, nome: motivoPausa.nome } : null,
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
        mensagem: { texto: descreverObservacaoPausa(motivoPausa?.nome ?? null, motivo), formato: "texto" },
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
