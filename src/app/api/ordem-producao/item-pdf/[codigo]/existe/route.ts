import { NextRequest, NextResponse } from "next/server";
import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { limparCodigoPdf, localizarPdfsDoItem } from "@/lib/pdf/roteiro-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * Checagem leve (só procura os arquivos, sem juntar as folhas), igual à
 * do Terminal de Fábrica: no celular o botão "Ver desenho" já aparece
 * desabilitado quando o item não tem PDF.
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
    return NextResponse.json({ ok: true, data: { disponivel: arquivosPdf.length > 0 } });
  } catch (error) {
    console.error("[ordem-producao/item-pdf] Erro ao verificar disponibilidade:", error);
    return NextResponse.json({ ok: false, message: "Erro ao verificar disponibilidade do desenho." }, { status: 500 });
  }
}

export const GET = comMetricasApi("ordem-producao/item-pdf/[codigo]/existe", handleGET);
