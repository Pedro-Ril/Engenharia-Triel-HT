import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalInteger, requiredText } from "@/lib/auth/validation";
import {
  atualizarMotivoPausa,
  excluirMotivoPausa,
  LIMITE_NOME_MOTIVO_PAUSA,
} from "@/lib/chamados/motivos-pausa";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RouteContext {
  params: Promise<{ id: string }>;
}

function idInvalido() {
  return NextResponse.json(
    { ok: false, message: "O identificador do motivo é inválido." },
    { status: 400 }
  );
}

async function handlePATCH(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;
  if (!uuidPattern.test(id)) return idInvalido();

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    if (body.ativo !== undefined && typeof body.ativo !== "boolean") {
      throw new ValidationError("O campo ativo deve ser verdadeiro ou falso.");
    }

    const motivo = await atualizarMotivoPausa(id, {
      nome: body.nome !== undefined ? requiredText(body.nome, "nome", LIMITE_NOME_MOTIVO_PAUSA) : undefined,
      ordem: body.ordem !== undefined ? optionalInteger(body.ordem, "ordem", 0) : undefined,
      ativo: body.ativo as boolean | undefined,
    });

    if (!motivo) {
      return NextResponse.json({ ok: false, message: "Motivo de pausa não encontrado." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, message: "Motivo de pausa atualizado.", data: motivo });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao atualizar motivo de pausa:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível atualizar o motivo de pausa." },
      { status: 500 }
    );
  }
}

export const PATCH = comMetricasApi("admin/chamados/motivos-pausa/[id]", handlePATCH);

async function handleDELETE(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;
  if (!uuidPattern.test(id)) return idInvalido();

  try {
    const removido = await excluirMotivoPausa(id);

    if (!removido) {
      return NextResponse.json({ ok: false, message: "Motivo de pausa não encontrado." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, message: "Motivo de pausa excluído." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao excluir motivo de pausa:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível excluir o motivo de pausa." },
      { status: 500 }
    );
  }
}

export const DELETE = comMetricasApi("admin/chamados/motivos-pausa/[id]", handleDELETE);
