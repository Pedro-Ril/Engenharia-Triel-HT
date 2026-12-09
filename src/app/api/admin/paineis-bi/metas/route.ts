import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { listarMetas, salvarMetas } from "@/lib/paineis-bi/metas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function anoDaQuery(request: Request): number {
  const ano = Number(new URL(request.url).searchParams.get("ano"));
  if (!Number.isInteger(ano) || ano < 2015 || ano > 2100) throw new ValidationError("Ano inválido.");
  return ano;
}

/* ?ano=2026 -- metas de faturamento bruto do ano, por mês e empresa. */
async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarMetas(anoDaQuery(request)) });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao listar metas (BI):", error);
    return NextResponse.json({ ok: false, message: "Não foi possível listar as metas." }, { status: 500 });
  }
}

/* Corpo: { ano, metas: [{ mes, codEmp, valor | null }] } -- valor null apaga. */
async function handlePUT(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body) || !Array.isArray(body.metas) || body.metas.length > 12 * 10) {
      throw new ValidationError("Informe o ano e as metas.");
    }

    const metas = body.metas.map((item) => {
      if (!isObject(item)) throw new ValidationError("Meta inválida.");
      return {
        mes: Number(item.mes),
        codEmp: Number(item.codEmp),
        valor: item.valor === null || item.valor === "" || item.valor === undefined ? null : Number(item.valor),
      };
    });

    await salvarMetas(Number(body.ano), metas, acesso.usuario.id);
    return NextResponse.json({ ok: true, message: "Metas salvas." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao salvar metas (BI):", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar as metas." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/paineis-bi/metas", handleGET);
export const PUT = comMetricasApi("admin/paineis-bi/metas", handlePUT);
