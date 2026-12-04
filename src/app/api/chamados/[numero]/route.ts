import { NextResponse } from "next/server";

import { getUsuarioAutenticado, requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { extrairIpOrigem } from "@/lib/auth/login-historico";
import { isObject, optionalText } from "@/lib/auth/validation";
import { verificarAcessoChamado } from "@/lib/chamados/autorizacao-chamados";
import {
  atribuirAtendente,
  atualizarDataPrevistaConclusao,
  atualizarPatrimonioChamado,
  atualizarPrioridade,
  atualizarPublico,
  atualizarUnidadeChamado,
  buscarChamadoPorNumero,
  excluirChamado,
  registrarVisualizacaoChamadoSemFalhar,
} from "@/lib/chamados/chamados";
import { optionalUuid, requiredPrioridade } from "@/lib/chamados/validacao";
import { listarUnidadesAtivasDaEmpresa } from "@/lib/empresas/unidades";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { registrarLog } from "@/lib/monitoramento/logs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

function parseNumero(valor: string): number | null {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

async function handleGET(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  const usuario = await getUsuarioAutenticado();
  const nomeConfirmado = new URL(request.url).searchParams.get("nome");

  try {
    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const { podeVer, ehAtendente, ehDono, ehEmCopia } = await verificarAcessoChamado(
      chamado,
      usuario,
      nomeConfirmado
    );

    if (!podeVer && !chamado.publico) {
      return NextResponse.json(
        { ok: false, message: "Você não tem acesso a este chamado." },
        { status: 403 }
      );
    }

    const mensagensVisiveis = ehAtendente
      ? chamado.mensagens
      : chamado.mensagens.filter((mensagem) => !mensagem.interno);

    if (usuario) {
      await registrarVisualizacaoChamadoSemFalhar(chamado.id, usuario.id);
    }

    return NextResponse.json({
      ok: true,
      data: { ...chamado, mensagens: mensagensVisiveis, ehAtendente, ehDono, ehEmCopia },
    });
  } catch (error) {
    console.error("Erro ao buscar chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível carregar o chamado." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("chamados/[numero]", handleGET);

async function handlePATCH(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  const usuario = await getUsuarioAutenticado();

  try {
    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const { ehAtendente } = await verificarAcessoChamado(chamado, usuario);

    if (!ehAtendente) {
      return NextResponse.json(
        { ok: false, message: "Apenas atendentes deste setor podem alterar o chamado." },
        { status: 403 }
      );
    }

    const parsedBody: unknown = await request.json();
    if (!isObject(parsedBody)) {
      throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    }

    const alterandoPrioridadeOuAtendente =
      parsedBody.prioridade !== undefined || parsedBody.atendenteUsuarioId !== undefined;

    if (alterandoPrioridadeOuAtendente && chamado.status === "fechado") {
      return NextResponse.json(
        { ok: false, message: "Este chamado está fechado — reabra-o antes de alterar prioridade ou atendente." },
        { status: 409 }
      );
    }

    if (parsedBody.prioridade !== undefined) {
      await atualizarPrioridade(chamado.id, requiredPrioridade(parsedBody.prioridade));
    }

    if (parsedBody.atendenteUsuarioId !== undefined) {
      await atribuirAtendente(
        chamado.id,
        optionalUuid(parsedBody.atendenteUsuarioId, "atendente")
      );
    }

    if (parsedBody.publico !== undefined) {
      if (typeof parsedBody.publico !== "boolean") {
        throw new ValidationError("O campo publico deve ser verdadeiro ou falso.");
      }
      await atualizarPublico(chamado.id, parsedBody.publico);
    }

    /* Correção de unidade: vale até em chamado fechado (é classificação, usada nos relatórios). */
    if (parsedBody.unidadeId !== undefined) {
      const unidadeId = optionalUuid(parsedBody.unidadeId, "unidade");
      if (!unidadeId) {
        throw new ValidationError("Selecione a unidade.");
      }

      const disponiveis = await listarUnidadesAtivasDaEmpresa(chamado.empresa);
      const unidade = disponiveis.find((item) => item.id.toLowerCase() === unidadeId.toLowerCase());

      if (!unidade) {
        throw new ValidationError("Essa unidade não é da empresa do chamado ou está desativada.");
      }

      await atualizarUnidadeChamado(chamado.id, unidade);
    }

    /* Nº de patrimônio: o atendente preenche/corrige (vale até fechado); vazio remove. Fica no histórico. */
    if (parsedBody.patrimonio !== undefined) {
      const patrimonio =
        typeof parsedBody.patrimonio === "string" && !parsedBody.patrimonio.trim()
          ? null
          : optionalText(parsedBody.patrimonio, "nº de patrimônio", 50);

      await atualizarPatrimonioChamado({
        chamadoId: chamado.id,
        patrimonio,
        patrimonioAnterior: chamado.patrimonio,
        autorNome: usuario?.nomeExibicao ?? "Atendente",
      });
    }

    if (parsedBody.dataPrevistaConclusao !== undefined) {
      await atualizarDataPrevistaConclusao(
        chamado.id,
        optionalText(parsedBody.dataPrevistaConclusao, "data prevista de conclusão", 10)
      );
    }

    const atualizado = await buscarChamadoPorNumero(numero);

    return NextResponse.json({ ok: true, message: "Chamado atualizado.", data: atualizado });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao atualizar chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível atualizar o chamado." },
      { status: 500 }
    );
  }
}

export const PATCH = comMetricasApi("chamados/[numero]", handlePATCH);

async function handleDELETE(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  const acesso = await requireAdminApi();
  if (acesso.negado) {
    return acesso.negado;
  }
  const { usuario } = acesso;

  try {
    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const excluido = await excluirChamado(chamado.id);

    if (!excluido) {
      return NextResponse.json(
        { ok: false, message: "Não foi possível excluir o chamado." },
        { status: 500 }
      );
    }

    await registrarLog({
      nivel: "info",
      origem: "chamados/admin",
      mensagem: `Chamado #${chamado.numero} excluído por ${usuario.nomeExibicao}.`,
      detalhes: `Título: ${chamado.titulo}`,
      metodo: "DELETE",
      caminho: `/api/chamados/${numero}`,
      ipOrigem: extrairIpOrigem(request),
    });

    return NextResponse.json({ ok: true, message: "Chamado excluído." });
  } catch (error) {
    console.error("Erro ao excluir chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível excluir o chamado." },
      { status: 500 }
    );
  }
}

export const DELETE = comMetricasApi("chamados/[numero]", handleDELETE);
