import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalText } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { vincularPastaHome } from "@/lib/transferencia/home";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Vincula a pasta pessoal de um usuário à mão; `pasta: null` volta ao automático (pelo nome do AD). */
async function handlePUT(request: Request, context: { params: Promise<{ usuarioId: string }> }) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const { usuarioId } = await context.params;
    if (!UUID.test(usuarioId)) throw new ValidationError("Usuário inválido.");

    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    const pasta = body.pasta === null ? null : optionalText(body.pasta, "pasta", 260);
    await vincularPastaHome(usuarioId, pasta || null, acesso.usuario.samAccountName);

    return NextResponse.json({ ok: true, message: pasta ? "Pasta vinculada." : "Vínculo removido." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao vincular a pasta pessoal:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar o vínculo." }, { status: 500 });
  }
}

export const PUT = comMetricasApi("admin/transferencia-arquivos/homes/[usuarioId]", handlePUT);
