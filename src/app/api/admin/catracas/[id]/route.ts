import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalBoolean, optionalText } from "@/lib/auth/validation";
import { atualizarCatraca, buscarCatraca, buscarSenhaCatraca, excluirCatraca } from "@/lib/catracas/catracas";
import { catracaEmAndamento, testarConexaoCatraca } from "@/lib/catracas/sincronizacao";
import { erroDeUsuario, lerEmpresas, lerIntervaloMinutos, lerIntervaloPassagens } from "@/lib/catracas/validacao-api";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function handlePUT(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    const atual = await buscarCatraca(id);
    if (!atual) throw new ValidationError("Catraca não encontrada.");

    const nome = body.nome !== undefined ? optionalText(body.nome, "nome", 100) ?? undefined : undefined;
    const host = body.host !== undefined ? optionalText(body.host, "host/IP", 255) ?? undefined : undefined;
    const usuario = body.usuario !== undefined ? optionalText(body.usuario, "usuário", 150) ?? undefined : undefined;
    const senha = body.senha !== undefined ? optionalText(body.senha, "senha", 300) : undefined;

    /* Mudou algo da conexão: só salva se a catraca responder com os dados novos. */
    if (host !== undefined || usuario !== undefined || senha) {
      const senhaTeste = senha || (await buscarSenhaCatraca(id));
      if (!senhaTeste) throw new ValidationError("Informe a senha da catraca.");
      await testarConexaoCatraca(host ?? atual.host, usuario ?? atual.usuario, senhaTeste);
    }

    const catraca = await atualizarCatraca(id, {
      nome,
      host,
      usuario,
      senha,
      ativo: body.ativo !== undefined ? optionalBoolean(body.ativo, "ativo", true) : undefined,
      intervaloMinutos: body.intervaloMinutos !== undefined ? lerIntervaloMinutos(body.intervaloMinutos) : undefined,
      intervaloPassagensMinutos:
        body.intervaloPassagensMinutos !== undefined ? lerIntervaloPassagens(body.intervaloPassagensMinutos) : undefined,
      empresas: body.empresas !== undefined ? lerEmpresas(body.empresas) : undefined,
      atualizadoPor: acesso.usuario.nomeExibicao,
    });

    return NextResponse.json({ ok: true, message: "Catraca atualizada.", data: catraca });
  } catch (error) {
    const mensagem = erroDeUsuario(error);
    if (mensagem) return NextResponse.json({ ok: false, message: mensagem }, { status: 400 });

    console.error("Erro ao atualizar catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível atualizar a catraca." }, { status: 500 });
  }
}

export const PUT = comMetricasApi("admin/catracas/[id]", handlePUT);

/* Remove do portal (com histórico de passagens). Não apaga nada do equipamento. */
async function handleDELETE(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  try {
    if (catracaEmAndamento(id)) {
      throw new ValidationError("Há uma sincronização em andamento; cancele antes de excluir.");
    }
    await excluirCatraca(id);
    return NextResponse.json({ ok: true, message: "Catraca removida." });
  } catch (error) {
    const mensagem = erroDeUsuario(error);
    if (mensagem) return NextResponse.json({ ok: false, message: mensagem }, { status: 400 });

    console.error("Erro ao excluir catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível excluir a catraca." }, { status: 500 });
  }
}

export const DELETE = comMetricasApi("admin/catracas/[id]", handleDELETE);
