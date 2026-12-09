import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { listarPaineisAdmin, listarPermissoesPaineis } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Painéis (estado + uso) e todas as permissões, para a aba Administração > Painéis BI. */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const [paineis, permissoes] = await Promise.all([listarPaineisAdmin(), listarPermissoesPaineis()]);
    return NextResponse.json({ ok: true, data: { paineis, permissoes } });
  } catch (error) {
    console.error("Erro ao listar painéis BI:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível listar os painéis." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/paineis-bi", handleGET);
