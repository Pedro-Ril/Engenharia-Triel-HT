import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { listarOpcoesFiltroBuscas } from "@/lib/auth/terminal-fabrica-buscas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Origens e usuários que já aparecem nas buscas, para os filtros da tela. */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const opcoes = await listarOpcoesFiltroBuscas();
    return NextResponse.json({ ok: true, data: opcoes });
  } catch (error) {
    console.error("Erro ao listar as opções de filtro das buscas do terminal:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível carregar os filtros." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("admin/terminal-fabrica/buscas/opcoes", handleGET);
