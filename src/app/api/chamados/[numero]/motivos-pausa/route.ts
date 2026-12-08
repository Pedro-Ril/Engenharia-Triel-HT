import { NextResponse } from "next/server";

import { carregarContextoAcao } from "@/lib/chamados/api-helpers";
import { listarMotivosPausaAtivosDoSetor } from "@/lib/chamados/motivos-pausa";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

/*
 * Motivos de pausa ativos do setor do chamado, para a tela de pausar. Busca
 * na hora de abrir (e não como prop da página) porque o setor pode mudar
 * numa transferência sem recarregar a página.
 */
async function handleGET(_request: Request, context: RouteContext) {
  const { numero } = await context.params;

  const { contexto, erro } = await carregarContextoAcao(numero, null);
  if (erro) return erro;

  const { chamado, usuario, ehAtendente } = contexto;

  if (!ehAtendente || !usuario) {
    return NextResponse.json(
      { ok: false, message: "Apenas atendentes deste setor podem pausar o chamado." },
      { status: 403 }
    );
  }

  try {
    const motivos = await listarMotivosPausaAtivosDoSetor(chamado.setorId);
    return NextResponse.json({
      ok: true,
      data: motivos.map((motivo) => ({ id: motivo.id, nome: motivo.nome })),
    });
  } catch (error) {
    console.error("Erro ao listar motivos de pausa:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível carregar os motivos de pausa." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("chamados/[numero]/motivos-pausa", handleGET);
