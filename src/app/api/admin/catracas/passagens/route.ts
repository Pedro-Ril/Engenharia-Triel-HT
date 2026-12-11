import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import {
  CATEGORIAS_EVENTO,
  listarPassagens,
  listarPassagensExportacao,
  type CategoriaEvento,
} from "@/lib/catracas/catracas";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const params = new URL(request.url).searchParams;
  const catracaId = params.get("catracaId");
  const de = params.get("de");
  const ate = params.get("ate");
  const evento = params.get("evento");

  const filtros = {
    catracaId: catracaId && UUID.test(catracaId) ? catracaId : null,
    busca: (params.get("busca") ?? "").slice(0, 150),
    de: de && DATA.test(de) ? de : null,
    ate: ate && DATA.test(ate) ? ate : null,
    evento:
      evento === "sem_descricao" || CATEGORIAS_EVENTO.includes(evento as CategoriaEvento)
        ? (evento as CategoriaEvento | "sem_descricao")
        : null,
  };

  try {
    /* exportar=1: todas as passagens do filtro (até o teto), para o PDF/Excel. */
    if (params.get("exportar") === "1") {
      return NextResponse.json({ ok: true, data: await listarPassagensExportacao(filtros) });
    }

    const resultado = await listarPassagens({ ...filtros, pagina: Number(params.get("pagina")) || 1 });
    return NextResponse.json({ ok: true, data: resultado });
  } catch (error) {
    console.error("Erro ao listar passagens das catracas:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar as passagens." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/catracas/passagens", handleGET);
