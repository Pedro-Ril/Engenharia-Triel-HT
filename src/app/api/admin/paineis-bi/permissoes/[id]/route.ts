import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { requiredUuidArray } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { revogarPermissaoPainel } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function handleDELETE(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const [id] = requiredUuidArray([(await context.params).id], "identificador");
    const removido = await revogarPermissaoPainel(id);

    if (!removido) {
      return NextResponse.json({ ok: false, message: "Acesso não encontrado." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, message: "Acesso ao painel removido." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao remover acesso ao painel BI:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível remover o acesso." }, { status: 500 });
  }
}

export const DELETE = comMetricasApi("admin/paineis-bi/permissoes/[id]", handleDELETE);
