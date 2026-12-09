import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredUuidArray } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { definirEmpresasUsuario, listarEmpresasUsuarios } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Restrição de empresa dos Painéis BI, por usuário (sem linha = vê todas). */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarEmpresasUsuarios() });
  } catch (error) {
    console.error("Erro ao listar empresas por usuário (BI):", error);
    return NextResponse.json({ ok: false, message: "Não foi possível listar as empresas." }, { status: 500 });
  }
}

/* Corpo: { usuarioId, empresas: number[] } -- lista vazia remove a restrição. */
async function handlePUT(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body) || !Array.isArray(body.empresas) || !body.empresas.every((codigo) => Number.isInteger(codigo))) {
      throw new ValidationError("Informe o usuário e a lista de empresas.");
    }
    const [usuarioId] = requiredUuidArray([body.usuarioId], "usuário");

    await definirEmpresasUsuario(usuarioId, body.empresas as number[]);
    return NextResponse.json({
      ok: true,
      message: body.empresas.length ? "Empresas do usuário salvas." : "Restrição de empresa removida.",
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao salvar empresas do usuário (BI):", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar as empresas." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/paineis-bi/empresas-usuarios", handleGET);
export const PUT = comMetricasApi("admin/paineis-bi/empresas-usuarios", handlePUT);
