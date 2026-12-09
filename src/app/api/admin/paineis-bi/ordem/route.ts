import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { reordenarPaineis } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Corpo: { chaves: string[] } -- a ordem nova de todos os painéis. */
async function handlePUT(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body) || !Array.isArray(body.chaves) || !body.chaves.every((chave) => typeof chave === "string")) {
      throw new ValidationError("Informe a lista de painéis na ordem desejada.");
    }

    await reordenarPaineis(body.chaves as string[], acesso.usuario.id);
    return NextResponse.json({ ok: true, message: "Ordem dos painéis salva." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao reordenar painéis BI:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar a ordem." }, { status: 500 });
  }
}

export const PUT = comMetricasApi("admin/paineis-bi/ordem", handlePUT);
