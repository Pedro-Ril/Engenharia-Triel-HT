import { NextRequest, NextResponse } from "next/server";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { buscarPlanilhasDoNumero } from "@/lib/consulta-ordem-fabricacao/arquivos";
import { normalizarNumeroDigitado } from "@/lib/consulta-ordem-fabricacao/numero-arquivo";
import { listarPastasDosTiposAtivos } from "@/lib/consulta-ordem-fabricacao/tipos";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * ?numero=11509 -> as planilhas desse número em todos os tipos de produto
 * ativos, agrupadas por tipo (só a lista; nada é convertido aqui).
 */
async function handleGET(request: NextRequest) {
  const acesso = await verificarAcessoModuloApi("consulta-ordem-fabricacao");
  if (acesso.negado) return acesso.negado;

  try {
    const numero = normalizarNumeroDigitado(request.nextUrl.searchParams.get("numero") ?? "");
    if (!numero) throw new ValidationError("Digite o número do equipamento (só números).");

    const tipos = await listarPastasDosTiposAtivos();
    const resultado = await buscarPlanilhasDoNumero(tipos, numero);
    return NextResponse.json({ ok: true, data: resultado });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("[consulta-ordem-fabricacao/buscar] Erro ao buscar planilhas:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível ler a pasta das ordens de fabricação." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("consulta-ordem-fabricacao/buscar", handleGET);
