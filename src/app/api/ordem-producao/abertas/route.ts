import { NextResponse } from "next/server";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import {
  codEmpresaDoUsuario,
  ErroErpOrdemProducao,
  listarOrdensAbertasPorItem,
  validarCodigoItem,
} from "@/lib/ordem-producao/ordem-producao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* GET ?codItem=XXXX -> OPs em aberto do item (resumo), na empresa do usuário. */
async function handleGET(request: Request) {
  const acesso = await verificarAcessoModuloApi("consulta-ordem-producao");
  if (acesso.negado) return acesso.negado;

  try {
    const codEmp = codEmpresaDoUsuario(acesso.usuario);
    const codItem = validarCodigoItem(new URL(request.url).searchParams.get("codItem"));
    const ordens = await listarOrdensAbertasPorItem(codItem, codEmp, acesso.usuario.id);
    return NextResponse.json({ ok: true, data: ordens });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof ErroErpOrdemProducao) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 502 });
    }
    console.error("Erro ao listar ordens de produção em aberto:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível consultar as ordens de produção." }, { status: 500 });
  }
}

export const GET = comMetricasApi("ordem-producao/abertas", handleGET);
