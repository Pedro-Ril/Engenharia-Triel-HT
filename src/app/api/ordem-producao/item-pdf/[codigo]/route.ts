import { NextRequest, NextResponse } from "next/server";
import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { limparCodigoPdf, localizarPdfsDoItem, montarPdfUnico } from "@/lib/pdf/roteiro-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * O mesmo detalhamento em PDF do Cadastro de Roteiro (botão 2D), mas com a
 * permissão da Consulta Ordem de Produção: quem consulta a OP no chão de
 * fábrica não tem (nem precisa ter) acesso ao Cadastro de Roteiro.
 */
async function handleGET(_req: NextRequest, context: { params: Promise<{ codigo: string }> }) {
  const acesso = await verificarAcessoModuloApi("consulta-ordem-producao");
  if (acesso.negado) return acesso.negado;

  try {
    const { codigo: codigoParam } = await context.params;
    const codigo = limparCodigoPdf(codigoParam);

    if (!codigo) {
      return NextResponse.json({ ok: false, message: "Código do item inválido." }, { status: 400 });
    }

    const arquivosPdf = await localizarPdfsDoItem(codigo);

    if (arquivosPdf.length === 0) {
      return NextResponse.json({ ok: false, message: "Não localizou PDFs para abrir." }, { status: 404 });
    }

    const buffer = Buffer.from(await montarPdfUnico(arquivosPdf));

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${codigo}_detalhamento.pdf"`,
        "Cache-Control": "no-store",
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    console.error("[ordem-producao/item-pdf] Erro ao montar PDF:", error);
    return NextResponse.json({ ok: false, message: "Erro ao localizar ou montar o PDF do item." }, { status: 500 });
  }
}

export const GET = comMetricasApi("ordem-producao/item-pdf/[codigo]", handleGET);
