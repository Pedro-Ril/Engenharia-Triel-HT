import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalText } from "@/lib/auth/validation";
import { buscarChamadoPorNumero, LIMITE_OBSERVACAO_PAUSA, retomarChamado } from "@/lib/chamados/chamados";
import { origemPublicaEfetivaChamados } from "@/lib/chamados/chamados-config";
import { carregarContextoAcao } from "@/lib/chamados/api-helpers";
import { notificarSolicitanteChamado } from "@/lib/chamados/notificacoes-email";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

/* Corpo: { observacao? } -- opcional na retomada. */
async function handlePOST(request: Request, context: RouteContext) {
  const { numero } = await context.params;

  const { contexto, erro } = await carregarContextoAcao(numero, null);
  if (erro) return erro;

  const { chamado, usuario, ehAtendente, ehDono } = contexto;

  if (!ehAtendente || !usuario) {
    return NextResponse.json(
      { ok: false, message: "Apenas atendentes deste setor podem retomar o chamado." },
      { status: 403 }
    );
  }

  try {
    const body: unknown = await request.json().catch(() => null);
    const bruto = isObject(body) ? body.observacao : undefined;
    const observacao = optionalText(
      typeof bruto === "string" ? bruto.trim() : bruto,
      "observação",
      LIMITE_OBSERVACAO_PAUSA
    );

    const sucesso = await retomarChamado({
      chamadoId: chamado.id,
      usuarioId: usuario.id,
      usuarioNome: usuario.nomeExibicao,
      observacao,
    });

    if (!sucesso) {
      return NextResponse.json(
        { ok: false, message: "Este chamado não está pausado." },
        { status: 409 }
      );
    }

    /* Ao solicitante, com a observação digitada (quem age no próprio chamado não recebe). */
    if (!ehDono) {
      await notificarSolicitanteChamado({
        chamado,
        evento: "retomado",
        origem: await origemPublicaEfetivaChamados(request),
        autorNome: usuario.nomeExibicao,
        mensagem: observacao ? { texto: observacao, formato: "texto" } : undefined,
      });
    }

    const atualizado = await buscarChamadoPorNumero(chamado.numero);
    return NextResponse.json({ ok: true, message: "Chamado retomado.", data: atualizado });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao retomar chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível retomar o chamado." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("chamados/[numero]/retomar", handlePOST);
