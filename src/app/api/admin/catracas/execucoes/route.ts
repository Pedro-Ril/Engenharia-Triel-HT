import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { listarExecucoes } from "@/lib/catracas/catracas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const catracaId = new URL(request.url).searchParams.get("catracaId");

  try {
    const execucoes = await listarExecucoes(catracaId && UUID.test(catracaId) ? catracaId : null, 50);
    return NextResponse.json({ ok: true, data: execucoes });
  } catch (error) {
    console.error("Erro ao listar execuções das catracas:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar o histórico." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/catracas/execucoes", handleGET);
