import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { listarVinculosHome } from "@/lib/transferencia/home";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Usuários ativos com a pasta pessoal achada pelo nome e o vínculo manual, se houver. null = pasta das homes não configurada. */
async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarVinculosHome() });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao listar os vínculos de pastas pessoais:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível listar as pastas pessoais." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/transferencia-arquivos/homes", handleGET);
