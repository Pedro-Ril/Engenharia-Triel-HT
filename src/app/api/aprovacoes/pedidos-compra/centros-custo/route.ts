import { NextResponse } from "next/server";

import { requireAtendenteAprovacaoApi } from "@/lib/aprovacoes/autorizacao-aprovacoes";
import { listarCentrosCustoPedidos } from "@/lib/aprovacoes/pedidos-compra";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Opções do filtro "Centro de custo" do painel: código, descrição e em quantos pedidos aparece. */
async function handleGET() {
  const acesso = await requireAtendenteAprovacaoApi("pedido_compra");
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarCentrosCustoPedidos() });
  } catch (error) {
    console.error("Erro ao listar os centros de custo dos pedidos de compra:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível carregar os centros de custo." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("aprovacoes/pedidos-compra/centros-custo", handleGET);
