import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { listarEventos } from "@/lib/catracas/catracas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Mapa de eventos (código do bilhete -> descrição) e códigos já vistos sem descrição. */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarEventos() });
  } catch (error) {
    console.error("Erro ao listar eventos das catracas:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar os eventos." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/catracas/eventos", handleGET);
