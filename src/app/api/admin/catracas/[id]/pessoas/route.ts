import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { listarPessoasCatraca } from "@/lib/catracas/catracas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/* Quem a integração colocou nesta catraca (sem o hash das digitais). */
async function handleGET(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  try {
    const pessoas = (await listarPessoasCatraca(id)).map((pessoa) => ({
      cartao: pessoa.cartao,
      codEmpresa: pessoa.codEmpresa,
      codFuncionario: pessoa.codFuncionario,
      nome: pessoa.nome,
      qtdDigitais: pessoa.qtdDigitais,
      sincronizadoEm: pessoa.sincronizadoEm,
    }));
    return NextResponse.json({ ok: true, data: pessoas });
  } catch (error) {
    console.error("Erro ao listar pessoas da catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar as pessoas." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/catracas/[id]/pessoas", handleGET);
