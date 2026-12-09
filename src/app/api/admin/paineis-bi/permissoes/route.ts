import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredText, requiredUuidArray } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { concederPermissaoPainel } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Corpo: { painelChave, usuarioId } -- libera o painel para o usuário. */
async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    const painelChave = requiredText(body.painelChave, "painel", 60);
    const [usuarioId] = requiredUuidArray([body.usuarioId], "usuário");

    const permissao = await concederPermissaoPainel({
      painelChave,
      usuarioId,
      concedidoPor: acesso.usuario.id,
    });

    return NextResponse.json({ ok: true, message: "Acesso ao painel liberado.", data: permissao }, { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao liberar painel BI:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível liberar o painel." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/paineis-bi/permissoes", handlePOST);
