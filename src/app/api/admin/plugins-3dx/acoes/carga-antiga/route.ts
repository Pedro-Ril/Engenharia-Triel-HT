import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { cancelarCargaAntiga, contarCargaAntigaPendente, ehAmbiente } from "@/lib/plugins-3dx/plugins-3dx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Quanto da carga antiga de miniaturas ainda espera na fila do ambiente (?ambiente=TESTE|PRODUCAO). */
async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const ambiente = new URL(request.url).searchParams.get("ambiente");
  if (!ehAmbiente(ambiente)) {
    return NextResponse.json({ ok: false, message: "Escolha o ambiente (Produção ou Teste)." }, { status: 400 });
  }
  try {
    const data = await contarCargaAntigaPendente(ambiente);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    console.error("Erro ao contar a carga antiga de miniaturas:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível consultar a fila." }, { status: 500 });
  }
}

/* Cancela de uma vez os trabalhos pendentes da carga antiga no ambiente ({ ambiente }). */
async function handleDELETE(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    if (!ehAmbiente(body.ambiente)) throw new ValidationError("Escolha o ambiente (Produção ou Teste).");
    const total = await cancelarCargaAntiga(body.ambiente, acesso.usuario);
    return NextResponse.json({
      ok: true,
      message: total > 0 ? `${total} trabalho(s) da carga antiga cancelado(s).` : "Nada da carga antiga esperando na fila.",
      data: { total },
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao cancelar a carga antiga de miniaturas:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível cancelar a carga antiga." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/plugins-3dx/acoes/carga-antiga", handleGET);
export const DELETE = comMetricasApi("admin/plugins-3dx/acoes/carga-antiga", handleDELETE);
