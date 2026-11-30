import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import {
  getResumoBuscasTerminalFabrica,
  lerFiltrosBuscas,
  listarBuscasTerminalFabrica,
} from "@/lib/auth/terminal-fabrica-buscas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const url = new URL(request.url);
  const pagina = Math.max(1, Number(url.searchParams.get("pagina")) || 1);
  const porPagina = Math.min(100, Math.max(1, Number(url.searchParams.get("porPagina")) || 25));

  try {
    const filtros = lerFiltrosBuscas(url.searchParams);
    const [{ itens, total }, resumo] = await Promise.all([
      listarBuscasTerminalFabrica({ pagina, porPagina, filtros }),
      getResumoBuscasTerminalFabrica(filtros),
    ]);

    return NextResponse.json({ ok: true, data: { buscas: itens, total, resumo } });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao listar buscas do terminal de fábrica:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível listar as buscas." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("admin/terminal-fabrica/buscas", handleGET);
