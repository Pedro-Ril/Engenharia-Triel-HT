import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import {
  gerarRelatorioBuscasTerminalFabrica,
  lerFiltrosBuscas,
} from "@/lib/auth/terminal-fabrica-buscas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Dados do relatório gerencial (PDF/Excel montados no navegador), com os mesmos filtros da lista. */
async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const filtros = lerFiltrosBuscas(new URL(request.url).searchParams);
    const relatorio = await gerarRelatorioBuscasTerminalFabrica(filtros);
    return NextResponse.json({ ok: true, data: relatorio });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao gerar o relatório de buscas do terminal de fábrica:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível gerar o relatório." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("admin/terminal-fabrica/buscas/relatorio", handleGET);
