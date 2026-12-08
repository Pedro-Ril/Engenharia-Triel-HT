import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalInteger, requiredText } from "@/lib/auth/validation";
import {
  criarMotivoPausa,
  LIMITE_NOME_MOTIVO_PAUSA,
  listarMotivosPausaAdmin,
} from "@/lib/chamados/motivos-pausa";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarMotivosPausaAdmin() });
  } catch (error) {
    console.error("Erro ao listar motivos de pausa:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível listar os motivos de pausa." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("admin/chamados/motivos-pausa", handleGET);

async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    const setorId = requiredText(body.setorId, "setor", 60);
    if (!uuidPattern.test(setorId)) {
      throw new ValidationError("Informe um setor válido.");
    }

    const nome = requiredText(body.nome, "nome", LIMITE_NOME_MOTIVO_PAUSA);
    const ordem = optionalInteger(body.ordem, "ordem", 0);

    const motivo = await criarMotivoPausa({ setorId, nome, ordem });

    return NextResponse.json({ ok: true, message: "Motivo de pausa criado.", data: motivo }, { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao criar motivo de pausa:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível criar o motivo de pausa." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("admin/chamados/motivos-pausa", handlePOST);
