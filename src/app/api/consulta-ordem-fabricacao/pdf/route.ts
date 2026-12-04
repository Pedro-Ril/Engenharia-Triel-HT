import { NextRequest, NextResponse } from "next/server";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { requiredText, requiredUuidArray } from "@/lib/auth/validation";
import { resolverPlanilha } from "@/lib/consulta-ordem-fabricacao/arquivos";
import { converterPlanilhaEmPdf, ErroConversaoOf } from "@/lib/consulta-ordem-fabricacao/conversao";
import { obterPastaDoTipoAtivo } from "@/lib/consulta-ordem-fabricacao/tipos";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * ?tipo=<id>&arquivo=<caminho relativo devolvido pela busca> -> a planilha
 * convertida em PDF agora (ver conversao.ts: converte a cada exibição).
 */
async function handleGET(request: NextRequest) {
  const acesso = await verificarAcessoModuloApi("consulta-ordem-fabricacao");
  if (acesso.negado) return acesso.negado;

  try {
    const params = request.nextUrl.searchParams;
    const tipoId = requiredUuidArray([params.get("tipo")], "tipo de produto")[0];
    const arquivo = requiredText(params.get("arquivo"), "arquivo", 400);

    const tipo = await obterPastaDoTipoAtivo(tipoId);
    if (!tipo) throw new ValidationError("Tipo de produto não encontrado.");

    const planilha = await resolverPlanilha(tipo.pasta, arquivo);
    const pdf = await converterPlanilhaEmPdf(planilha.caminho);
    const nomePdf = planilha.nome.replace(/\.[^.]+$/, ".pdf");

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(nomePdf)}`,
        "Cache-Control": "no-store",
        "Content-Length": String(pdf.length),
      },
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    if (error instanceof ErroConversaoOf) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
    }

    console.error("[consulta-ordem-fabricacao/pdf] Erro ao gerar PDF:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível gerar o PDF da ordem." }, { status: 500 });
  }
}

export const GET = comMetricasApi("consulta-ordem-fabricacao/pdf", handleGET);
