import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredText } from "@/lib/auth/validation";
import { excluirEvento, salvarEvento } from "@/lib/catracas/catracas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ codigo: string }>;
}

function lerCodigo(valor: string): number {
  if (!/^\d{1,3}$/.test(valor)) throw new ValidationError("O código do evento vai de 0 a 255.");
  return Number(valor);
}

/* Cria ou altera a descrição do código. */
async function handlePUT(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const codigo = lerCodigo((await context.params).codigo);
    const body: unknown = await request.json();
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    await salvarEvento({
      codigo,
      descricao: requiredText(body.descricao, "descrição", 100),
      categoria: requiredText(body.categoria, "categoria", 20),
      atualizadoPor: acesso.usuario.nomeExibicao,
    });
    return NextResponse.json({ ok: true, message: "Evento salvo." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao salvar evento da catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar o evento." }, { status: 500 });
  }
}

export const PUT = comMetricasApi("admin/catracas/eventos/[codigo]", handlePUT);

async function handleDELETE(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    await excluirEvento(lerCodigo((await context.params).codigo));
    return NextResponse.json({ ok: true, message: "Descrição removida." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao excluir evento da catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível remover a descrição." }, { status: 500 });
  }
}

export const DELETE = comMetricasApi("admin/catracas/eventos/[codigo]", handleDELETE);
