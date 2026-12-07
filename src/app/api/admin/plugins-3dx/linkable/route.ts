import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { listarLinkable } from "@/lib/plugins-3dx/linkable";
import { ehAmbiente } from "@/lib/plugins-3dx/plugins-3dx";
import type { SituacaoLinkable3dx } from "@/modules/plugins-3dx/types/plugins3dx.types";
import { SITUACOES_LINKABLE_3DX } from "@/modules/plugins-3dx/types/plugins3dx.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function ehSituacao(valor: string | null): valor is SituacaoLinkable3dx {
  return SITUACOES_LINKABLE_3DX.includes(valor as SituacaoLinkable3dx);
}

/* Visualização 3D (linkable): resumo por ambiente + pendências. GET ?ambiente=&situacao=&busca=&pagina= */
async function handleGET(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const url = new URL(request.url);
  const ambiente = url.searchParams.get("ambiente");
  const situacao = url.searchParams.get("situacao");
  const busca = (url.searchParams.get("busca") ?? "").trim().slice(0, 200);
  const pagina = Number(url.searchParams.get("pagina") ?? "1");

  try {
    const resultado = await listarLinkable({
      ambiente: ehAmbiente(ambiente) ? ambiente : null,
      situacao: ehSituacao(situacao) ? situacao : null,
      busca: busca || null,
      pagina: Number.isInteger(pagina) && pagina > 0 ? pagina : 1,
    });
    return NextResponse.json({ ok: true, data: resultado });
  } catch (error) {
    /* 208 = tabela inexistente: a migração 0190 ainda não foi aplicada neste banco */
    const numero = (error as { number?: number })?.number;
    if (numero === 208) {
      return NextResponse.json(
        { ok: false, message: "As tabelas da Visualização 3D ainda não existem (migração 0190)." },
        { status: 503 }
      );
    }
    console.error("Erro ao listar o linkable dos Plugins 3DX:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar a Visualização 3D." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/plugins-3dx/linkable", handleGET);
