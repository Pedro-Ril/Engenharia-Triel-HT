import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { listarExportacoes } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Últimas 200 exportações (PDF/Excel) de painéis BI, para a aba "Uso" do admin. */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarExportacoes() });
  } catch (error) {
    console.error("Erro ao listar exportações (BI):", error);
    return NextResponse.json({ ok: false, message: "Não foi possível listar as exportações." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/paineis-bi/exportacoes", handleGET);
