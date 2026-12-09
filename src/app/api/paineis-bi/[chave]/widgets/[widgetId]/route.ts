import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { verificarAcessoPainelApi } from "@/lib/paineis-bi/autorizacao-paineis";
import { carregarDadosWidget, validarFiltros } from "@/lib/paineis-bi/consulta";
import { buscarDefinicaoPainel, buscarWidget } from "@/lib/paineis-bi/definicoes";
import { ErroErpBi } from "@/lib/paineis-bi/erp-bi";
import { buscarEmpresasPermitidas } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ chave: string; widgetId: string }>;
}

/*
 * Dados de um widget de um painel. Corpo: { filtros: FiltrosPainel, atualizar?: boolean, itens?: string[] }.
 * POST só porque os filtros são estruturados -- não grava nada.
 * O dataset e o que pedir ao ERP saem da definição do painel, nunca do corpo.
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
    if (!isObject(body)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    /* Restrição de empresa do usuário: aplicada aqui, em toda consulta (não só na tela). */
    const empresasPermitidas = await buscarEmpresasPermitidas(acesso.usuario);
    const filtros = validarFiltros(painel, body.filtros, empresasPermitidas);
    /* itens: só alguns indicadores (o card da vitrine pede só o de destaque). */
    const somenteItens =
      Array.isArray(body.itens) && body.itens.every((item) => typeof item === "string") && body.itens.length <= 6
        ? (body.itens as string[])
        : undefined;
    const dados = await carregarDadosWidget(
      painel,
      widget,
      filtros,
      { usuario: acesso.usuario, empresasPermitidas, atualizar: body.atualizar === true },
      somenteItens
    );

    return NextResponse.json({ ok: true, data: dados });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof ErroErpBi) {
      /* ERP fora do ar ou com erro: 502, para a tela mostrar "tente de novo" sem virar 500 do portal. */
      return NextResponse.json({ ok: false, message: error.message }, { status: 502 });
    }

    console.error(`Erro ao carregar o widget ${widgetId} do painel ${chave}:`, error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar este gráfico." }, { status: 500 });
  }
}

export const POST = comMetricasApi("paineis-bi/[chave]/widgets/[widgetId]", handlePOST);
