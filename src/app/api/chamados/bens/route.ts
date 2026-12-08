import { NextResponse } from "next/server";

import { getUsuarioAutenticado } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { buscarBensErp, ErroErpBens } from "@/lib/chamados/bens-erp";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * Busca de bens patrimoniais no ERP para o campo "Nº de patrimônio" do
 * chamado (abertura e detalhe): GET ?q=texto[&empresa=cod].
 *
 * Só com login -- quem abre chamado sem login digita o patrimônio à mão
 * (a descrição ainda é buscada pelo servidor quando der). `empresa` é o
 * código da empresa do chamado; sem ela, vale a empresa de quem busca.
 */
async function handleGET(request: Request) {
  const usuario = await getUsuarioAutenticado();
  if (!usuario) {
    return NextResponse.json({ ok: false, message: "Faça login para buscar no ERP." }, { status: 401 });
  }

  const url = new URL(request.url);
  const termo = url.searchParams.get("q") ?? "";
  const empresaParam = url.searchParams.get("empresa");
  const empresa = empresaParam && /^\d{1,6}$/.test(empresaParam) ? empresaParam : usuario.codigoEmpresa;

  if (!empresa) {
    return NextResponse.json({
      ok: true,
      message: "Sem empresa definida para buscar o patrimônio no ERP.",
      data: [],
    });
  }

  try {
    const bens = await buscarBensErp(empresa, termo, usuario.id);
    return NextResponse.json({ ok: true, data: bens });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    if (error instanceof ErroErpBens) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 502 });
    }

    console.error("Erro ao buscar bens no ERP:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível buscar no ERP." }, { status: 500 });
  }
}

export const GET = comMetricasApi("chamados/bens", handleGET);
