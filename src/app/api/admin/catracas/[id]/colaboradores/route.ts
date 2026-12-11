import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { buscarCatraca, listarPessoasCatraca } from "@/lib/catracas/catracas";
import { buscarFuncionariosSia } from "@/lib/catracas/sia";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/*
 * Busca no SIA (empresas da catraca) para escolher quem sincronizar:
 * nome, código ou crachá. Marca quem o portal já colocou na catraca.
 */
async function handleGET(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;
  const busca = (new URL(request.url).searchParams.get("busca") ?? "").slice(0, 100);

  try {
    const catraca = await buscarCatraca(id);
    if (!catraca) return NextResponse.json({ ok: false, message: "Catraca não encontrada." }, { status: 404 });

    const [funcionarios, pessoas] = await Promise.all([
      buscarFuncionariosSia(catraca.empresas, busca),
      listarPessoasCatraca(id),
    ]);
    const naCatraca = new Set(pessoas.map((pessoa) => `${pessoa.codEmpresa}-${pessoa.codFuncionario}`));

    return NextResponse.json({
      ok: true,
      data: funcionarios.map((funcionario) => ({
        ...funcionario,
        naCatraca: naCatraca.has(`${funcionario.codEmpresa}-${funcionario.codFuncionario}`),
      })),
    });
  } catch (error) {
    console.error("Erro ao buscar colaboradores no SIA:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível buscar no SIA." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/catracas/[id]/colaboradores", handleGET);
