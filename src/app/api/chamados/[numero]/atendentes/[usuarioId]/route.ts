import { NextResponse } from "next/server";

import { carregarContextoAcao } from "@/lib/chamados/api-helpers";
import { podeGerenciarAtendentesAdicionais } from "@/lib/chamados/autorizacao-chamados";
import { removerAtendenteAdicional } from "@/lib/chamados/chamados";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string; usuarioId: string }>;
}

/* Remove um atendente adicional -- mesmas regras de quem inclui. */
async function handleDELETE(_request: Request, context: RouteContext) {
  const { numero, usuarioId } = await context.params;
  const { contexto, erro } = await carregarContextoAcao(numero, null);
  if (erro) return erro;

  const { chamado, usuario } = contexto;

  if (!podeGerenciarAtendentesAdicionais(chamado, usuario)) {
    return NextResponse.json(
      { ok: false, message: "Só o atendente responsável ou um administrador remove atendentes deste chamado." },
      { status: 403 }
    );
  }

  const pessoa = chamado.atendentesAdicionais.find(
    (item) => item.usuarioId.toLowerCase() === usuarioId.toLowerCase()
  );

  if (!pessoa) {
    return NextResponse.json(
      { ok: false, message: "Essa pessoa não está entre os atendentes adicionais deste chamado." },
      { status: 404 }
    );
  }

  try {
    await removerAtendenteAdicional({
      chamadoId: chamado.id,
      usuarioId: pessoa.usuarioId,
      usuarioNome: pessoa.nome,
      autorNome: usuario.nomeExibicao,
    });

    return NextResponse.json({ ok: true, message: "Atendente removido." });
  } catch (error) {
    console.error("Erro ao remover atendente do chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível remover o atendente." },
      { status: 500 }
    );
  }
}

export const DELETE = comMetricasApi("chamados/[numero]/atendentes/[usuarioId]", handleDELETE);
