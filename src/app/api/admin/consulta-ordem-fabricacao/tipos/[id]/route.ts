import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalBoolean, requiredText, requiredUuidArray } from "@/lib/auth/validation";
import { atualizarTipo, excluirTipo } from "@/lib/consulta-ordem-fabricacao/tipos";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/* { nome, pasta, ativo } -- salva o tipo inteiro. */
async function handlePATCH(request: Request, context: Contexto) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const id = requiredUuidArray([(await context.params).id], "tipo de produto")[0];
    const corpo: unknown = await request.json().catch(() => null);
    if (!isObject(corpo)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    const tipo = await atualizarTipo({
      id,
      nome: requiredText(corpo.nome, "Nome", 120),
      pasta: requiredText(corpo.pasta, "Pasta", 400),
      ativo: optionalBoolean(corpo.ativo, "Ativo", true),
      usuario: acesso.usuario.samAccountName,
    });

    return NextResponse.json({ ok: true, message: "Tipo de produto salvo.", data: tipo });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao salvar tipo da consulta de ordem de fabricação:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar o tipo de produto." }, { status: 500 });
  }
}

export const PATCH = comMetricasApi("admin/consulta-ordem-fabricacao/tipos/[id]", handlePATCH);

async function handleDELETE(_request: Request, context: Contexto) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const id = requiredUuidArray([(await context.params).id], "tipo de produto")[0];
    await excluirTipo(id);
    return NextResponse.json({ ok: true, message: "Tipo de produto excluído." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao excluir tipo da consulta de ordem de fabricação:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível excluir o tipo de produto." }, { status: 500 });
  }
}

export const DELETE = comMetricasApi("admin/consulta-ordem-fabricacao/tipos/[id]", handleDELETE);
