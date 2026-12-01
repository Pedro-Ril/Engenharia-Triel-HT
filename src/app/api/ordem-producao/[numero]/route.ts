import { NextResponse } from "next/server";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import {
  buscarOrdemProducao,
  codEmpresaDoUsuario,
  ErroErpOrdemProducao,
  validarNumeroOrdem,
} from "@/lib/ordem-producao/ordem-producao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

/* GET /api/ordem-producao/{numero} -> detalhe da OP na empresa do usuário. */
async function handleGET(_request: Request, context: RouteContext) {
  const acesso = await verificarAcessoModuloApi("consulta-ordem-producao");
  if (acesso.negado) return acesso.negado;

  try {
    const codEmp = codEmpresaDoUsuario(acesso.usuario);
    const { numero } = await context.params;
    const numOrdem = validarNumeroOrdem(numero);
    const ordem = await buscarOrdemProducao(numOrdem, codEmp, acesso.usuario.id);
    if (!ordem) {
      return NextResponse.json(
        { ok: false, message: `Ordem de produção ${numOrdem} não encontrada na sua empresa.` },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, data: ordem });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof ErroErpOrdemProducao) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 502 });
    }
    console.error("Erro ao consultar ordem de produção:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível consultar a ordem de produção." }, { status: 500 });
  }
}

export const GET = comMetricasApi("ordem-producao/[numero]", handleGET);
