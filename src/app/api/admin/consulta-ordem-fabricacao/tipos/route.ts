import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredText } from "@/lib/auth/validation";
import { criarTipo, listarTiposAdmin } from "@/lib/consulta-ordem-fabricacao/tipos";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Todos os tipos de produto da Consulta Ordem de Fabricação, ativos ou não. */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarTiposAdmin() });
  } catch (error) {
    console.error("Erro ao listar tipos da consulta de ordem de fabricação:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível listar os tipos de produto." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/consulta-ordem-fabricacao/tipos", handleGET);

/* { nome, pasta } -> novo tipo (a pasta precisa existir para o servidor do portal). */
async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const corpo: unknown = await request.json().catch(() => null);
    if (!isObject(corpo)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    const tipo = await criarTipo({
      nome: requiredText(corpo.nome, "Nome", 120),
      pasta: requiredText(corpo.pasta, "Pasta", 400),
      usuario: acesso.usuario.samAccountName,
    });

    return NextResponse.json({ ok: true, message: "Tipo de produto criado.", data: tipo });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao criar tipo da consulta de ordem de fabricação:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível criar o tipo de produto." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/consulta-ordem-fabricacao/tipos", handlePOST);
