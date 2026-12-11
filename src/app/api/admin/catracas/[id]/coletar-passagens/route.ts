import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { coletarSomentePassagens } from "@/lib/catracas/sincronizacao";
import { erroDeUsuario } from "@/lib/catracas/validacao-api";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/* Só a coleta de passagens (eventos), sem mexer em pessoas nem digitais. É rápida: espera e devolve quantas vieram. */
async function handlePOST(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  try {
    const novas = await coletarSomentePassagens(id, acesso.usuario.nomeExibicao);
    return NextResponse.json({
      ok: true,
      message: novas === 0 ? "Nenhuma passagem nova." : `${novas} passagem(ns) nova(s).`,
      data: { novas },
    });
  } catch (error) {
    const mensagem = erroDeUsuario(error);
    if (mensagem) return NextResponse.json({ ok: false, message: mensagem }, { status: 400 });

    console.error("Erro ao coletar passagens da catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível coletar as passagens." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/catracas/[id]/coletar-passagens", handlePOST);
