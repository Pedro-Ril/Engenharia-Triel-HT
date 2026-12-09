import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalText } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { verificarAcessoPainelApi } from "@/lib/paineis-bi/autorizacao-paineis";
import { registrarExportacaoSemFalhar } from "@/lib/paineis-bi/paineis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ chave: string }>;
}

/*
 * Registro de exportação (o PDF/Excel é gerado no navegador). Corpo:
 * { formato: "pdf" | "excel", filtros?: string } -- texto legível dos filtros
 * aplicados, para a tela de uso do admin.
 */
async function handlePOST(request: Request, context: RouteContext) {
  const { chave } = await context.params;
  const acesso = await verificarAcessoPainelApi(chave);
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body) || (body.formato !== "pdf" && body.formato !== "excel")) {
      throw new ValidationError("Formato de exportação inválido.");
    }

    await registrarExportacaoSemFalhar({
      painelChave: chave,
      usuarioId: acesso.usuario.id,
      formato: body.formato,
      filtros: optionalText(body.filtros, "filtros", 2000),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao registrar exportação de painel BI:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível registrar a exportação." }, { status: 500 });
  }
}

export const POST = comMetricasApi("paineis-bi/[chave]/exportacoes", handlePOST);
