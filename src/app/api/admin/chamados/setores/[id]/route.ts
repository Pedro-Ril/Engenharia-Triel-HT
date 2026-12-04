import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalBoolean, optionalInteger } from "@/lib/auth/validation";
import { atualizarAceiteChamadosSetor, atualizarAutoResolucaoSetor } from "@/lib/chamados/atendentes";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HORAS_MAXIMAS_AUTO_RESOLUCAO = 365 * 24;

const uniqueIdentifierPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function handlePATCH(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  if (!uniqueIdentifierPattern.test(id)) {
    return NextResponse.json(
      { ok: false, message: "O identificador do setor é inválido." },
      { status: 400 }
    );
  }

  try {
    const parsedBody: unknown = await request.json();
    if (!isObject(parsedBody)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    const temAceite = parsedBody.aceitaChamados !== undefined;
    const temPrazo = Object.prototype.hasOwnProperty.call(parsedBody, "autoResolucaoHoras");

    if (!temAceite && !temPrazo) {
      throw new ValidationError("Nada para atualizar.");
    }

    /* Prazo de fechamento automático: null = padrão geral, 0 = não fecha sozinho, > 0 = horas (até 1 ano). */
    let autoResolucaoHoras: number | null = null;
    if (temPrazo && parsedBody.autoResolucaoHoras !== null) {
      autoResolucaoHoras = optionalInteger(parsedBody.autoResolucaoHoras, "prazo de fechamento automático", 0);
      if (autoResolucaoHoras < 0 || autoResolucaoHoras > HORAS_MAXIMAS_AUTO_RESOLUCAO) {
        throw new ValidationError("O prazo de fechamento automático deve ficar entre 1 hora e 365 dias.");
      }
    }

    let atualizado = true;

    if (temAceite) {
      const aceitaChamados = optionalBoolean(parsedBody.aceitaChamados, "aceitaChamados", false);
      atualizado = await atualizarAceiteChamadosSetor(id, aceitaChamados);
    }

    if (atualizado && temPrazo) {
      atualizado = await atualizarAutoResolucaoSetor(id, autoResolucaoHoras);
    }

    if (!atualizado) {
      return NextResponse.json(
        { ok: false, message: "Setor não encontrado." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, message: "Setor atualizado." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao atualizar aceite de chamados do setor:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível atualizar o setor." },
      { status: 500 }
    );
  }
}

export const PATCH = comMetricasApi("admin/chamados/setores/[id]", handlePATCH);
