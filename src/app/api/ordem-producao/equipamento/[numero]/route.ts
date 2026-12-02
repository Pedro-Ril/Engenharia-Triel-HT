import { NextRequest, NextResponse } from "next/server";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import {
  buscarItemNoEquipamento,
  codEmpresaDoUsuario,
  ErroErpOrdemProducao,
  validarCodigoItem,
  validarNumeroEquipamento,
} from "@/lib/ordem-producao/ordem-producao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

/*
 * GET /api/ordem-producao/equipamento/{numero}?codItem=
 * -> as OPs do item na estrutura de OPs do equipamento (empresa do usuário),
 * cada uma com o caminho desde a raiz.
 */
async function handleGET(request: NextRequest, context: RouteContext) {
  const acesso = await verificarAcessoModuloApi("consulta-ordem-producao");
  if (acesso.negado) return acesso.negado;

  try {
    const codEmp = codEmpresaDoUsuario(acesso.usuario);
    const { numero } = await context.params;
    const numEquipamento = validarNumeroEquipamento(numero);
    const codItem = validarCodigoItem(request.nextUrl.searchParams.get("codItem"));

    const resultado = await buscarItemNoEquipamento(numEquipamento, codItem, codEmp, acesso.usuario.id);
    if (!resultado) {
      return NextResponse.json(
        { ok: false, message: `O equipamento ${numEquipamento} não tem ordem de produção na sua empresa.` },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, data: resultado });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof ErroErpOrdemProducao) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 502 });
    }
    console.error("Erro ao consultar a estrutura de OPs do equipamento:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível consultar as ordens do equipamento." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("ordem-producao/equipamento/[numero]", handleGET);
