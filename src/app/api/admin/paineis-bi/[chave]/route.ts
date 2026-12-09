import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalBoolean } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { atualizarPainel } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ chave: string }>;
}

/* Corpo: { ativo: boolean } -- ativar libera o painel para quem tem permissão. */
async function handlePATCH(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const { chave } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    if (body.ativo === undefined || body.ativo === null) {
      throw new ValidationError("Informe se o painel fica ativo.");
    }
    const ativo = optionalBoolean(body.ativo, "ativo", false);

    await atualizarPainel(chave, { ativo }, acesso.usuario.id);
    return NextResponse.json({ ok: true, message: ativo ? "Painel ativado." : "Painel desativado." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao atualizar painel BI:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível atualizar o painel." }, { status: 500 });
  }
}

export const PATCH = comMetricasApi("admin/paineis-bi/[chave]", handlePATCH);
