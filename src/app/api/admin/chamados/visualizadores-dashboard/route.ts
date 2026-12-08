import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredUuidArray } from "@/lib/auth/validation";
import {
  concederVisualizadorDashboard,
  listarVisualizadoresDashboard,
} from "@/lib/chamados/visualizadores-dashboard";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarVisualizadoresDashboard() });
  } catch (error) {
    console.error("Erro ao listar visualizadores do dashboard de chamados:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível listar os visualizadores do dashboard." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("admin/chamados/visualizadores-dashboard", handleGET);

/* Corpo: { usuarioId, setorId } -- libera o dashboard daquele setor para o usuário. */
async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    const [usuarioId] = requiredUuidArray([body.usuarioId], "usuário");
    const [setorId] = requiredUuidArray([body.setorId], "setor");

    const visualizador = await concederVisualizadorDashboard({ usuarioId, setorId });

    return NextResponse.json(
      { ok: true, message: "Acesso ao dashboard liberado.", data: visualizador },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao liberar dashboard de chamados:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível liberar o dashboard." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("admin/chamados/visualizadores-dashboard", handlePOST);
