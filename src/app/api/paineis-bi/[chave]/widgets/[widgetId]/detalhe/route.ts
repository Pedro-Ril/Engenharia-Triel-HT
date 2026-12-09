import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { verificarAcessoPainelApi } from "@/lib/paineis-bi/autorizacao-paineis";
import { carregarDetalhe, validarFiltros } from "@/lib/paineis-bi/consulta";
import { buscarDefinicaoPainel, buscarWidget } from "@/lib/paineis-bi/definicoes";
import { ErroErpBi } from "@/lib/paineis-bi/erp-bi";
import { buscarEmpresasPermitidas } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ chave: string; widgetId: string }>;
}

/*
 * Lista de documentos (notas, pedidos, títulos) de uma linha de ranking.
 * Corpo: { filtros: FiltrosPainel, dimensao: "cliente" | ..., codigo: string }.
 * Mesma permissão e mesma restrição de empresa dos dados do painel.
 */
async function handlePOST(request: Request, context: RouteContext) {
  const { chave, widgetId } = await context.params;

  const acesso = await verificarAcessoPainelApi(chave);
  if (acesso.negado) return acesso.negado;

  const painel = buscarDefinicaoPainel(chave);
  const widget = painel ? buscarWidget(painel, widgetId) : null;
  if (!painel || !widget) {
    return NextResponse.json({ ok: false, message: "Gráfico não encontrado." }, { status: 404 });
  }

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body) || typeof body.dimensao !== "string" || typeof body.codigo !== "string") {
      throw new ValidationError("Informe o que detalhar.");
    }

    const empresasPermitidas = await buscarEmpresasPermitidas(acesso.usuario);
    const filtros = validarFiltros(painel, body.filtros, empresasPermitidas);
    const dados = await carregarDetalhe(
      painel,
      widget,
      filtros,
      { usuario: acesso.usuario, empresasPermitidas, atualizar: false },
      body.dimensao,
      body.codigo.trim()
    );

    return NextResponse.json({ ok: true, data: dados });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof ErroErpBi) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 502 });
    }
    console.error(`Erro ao detalhar o widget ${widgetId} do painel ${chave}:`, error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar os documentos." }, { status: 500 });
  }
}

export const POST = comMetricasApi("paineis-bi/[chave]/widgets/[widgetId]/detalhe", handlePOST);
