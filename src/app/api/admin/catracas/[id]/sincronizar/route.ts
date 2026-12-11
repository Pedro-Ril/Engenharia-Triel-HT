import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { buscarCatraca } from "@/lib/catracas/catracas";
import { isObject, optionalInteger, requiredText } from "@/lib/auth/validation";
import {
  cancelarExecucao,
  catracaEmAndamento,
  executarSincronizacao,
  MAX_PESSOAS_ESCOLHIDAS,
  type PessoaEscolhida,
} from "@/lib/catracas/sincronizacao";
import { erroDeUsuario } from "@/lib/catracas/validacao-api";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/* Corpo opcional: { pessoas: [{ codEmpresa, codFuncionario, nome }] } = só essas pessoas. */
function lerPessoasEscolhidas(corpo: unknown): PessoaEscolhida[] | undefined {
  if (!isObject(corpo) || corpo.pessoas === undefined) return undefined;
  if (!Array.isArray(corpo.pessoas)) throw new ValidationError("Lista de pessoas inválida.");
  if (corpo.pessoas.length === 0 || corpo.pessoas.length > MAX_PESSOAS_ESCOLHIDAS) {
    throw new ValidationError(`Escolha de 1 a ${MAX_PESSOAS_ESCOLHIDAS} pessoas.`);
  }

  return corpo.pessoas.map((item: unknown) => {
    if (!isObject(item)) throw new ValidationError("Lista de pessoas inválida.");
    const codEmpresa = requiredText(item.codEmpresa, "empresa", 5);
    if (!/^\d{1,5}$/.test(codEmpresa)) throw new ValidationError("Código de empresa inválido.");
    const codFuncionario = optionalInteger(item.codFuncionario, "código do funcionário", 0);
    if (codFuncionario <= 0) throw new ValidationError("Código de funcionário inválido.");
    return { codEmpresa, codFuncionario, nome: requiredText(item.nome, "nome", 150) };
  });
}

/*
 * Completa (sem corpo): roda em segundo plano e responde na hora -- com
 * centenas de digitais leva minutos; a tela acompanha pela lista de
 * catracas e pelo histórico. Pessoas escolhidas (até 20): espera e
 * devolve o resumo, para o teste ver o resultado na hora.
 */
async function handlePOST(request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  try {
    const texto = await request.text();
    const escolhidas = lerPessoasEscolhidas(texto ? JSON.parse(texto) : undefined);

    const catraca = await buscarCatraca(id);
    if (!catraca) throw new ValidationError("Catraca não encontrada.");
    if (catracaEmAndamento(id)) throw new ValidationError("Já existe uma sincronização em andamento para esta catraca.");

    if (escolhidas) {
      try {
        const resumo = await executarSincronizacao(id, acesso.usuario.nomeExibicao, escolhidas);
        return NextResponse.json({ ok: true, message: "Pessoas sincronizadas.", data: resumo });
      } catch (error) {
        const mensagem = erroDeUsuario(error);
        if (mensagem) return NextResponse.json({ ok: false, message: mensagem }, { status: 400 });
        throw error;
      }
    }

    executarSincronizacao(id, acesso.usuario.nomeExibicao).catch((error) => {
      if (!(error instanceof ValidationError)) {
        console.error(`Erro na sincronização manual da catraca ${catraca.nome}:`, error);
      }
    });

    return NextResponse.json({ ok: true, message: "Sincronização iniciada." });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ ok: false, message: "Corpo da requisição inválido." }, { status: 400 });
    }
    console.error("Erro ao sincronizar a catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível sincronizar." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/catracas/[id]/sincronizar", handlePOST);

/* Cancela: para entre uma pessoa e a próxima (não interrompe um envio já em curso). */
async function handleDELETE(_request: Request, context: RouteContext) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  const { id } = await context.params;

  try {
    await cancelarExecucao(id);
    return NextResponse.json({ ok: true, message: "Cancelamento solicitado." });
  } catch (error) {
    console.error("Erro ao cancelar sincronização da catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível cancelar." }, { status: 500 });
  }
}

export const DELETE = comMetricasApi("admin/catracas/[id]/sincronizar", handleDELETE);
