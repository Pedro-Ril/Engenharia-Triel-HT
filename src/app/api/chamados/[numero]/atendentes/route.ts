import { NextResponse } from "next/server";

import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredUuidArray } from "@/lib/auth/validation";
import { carregarContextoAcao } from "@/lib/chamados/api-helpers";
import { podeGerenciarAtendentesAdicionais } from "@/lib/chamados/autorizacao-chamados";
import { listarAtendentesDisponiveisParaSetor } from "@/lib/chamados/atendentes";
import { adicionarAtendenteAdicional, listarAtendentesAdicionais } from "@/lib/chamados/chamados";
import { origemPublicaEfetivaChamados } from "@/lib/chamados/chamados-config";
import { notificarAtendenteAdicionado } from "@/lib/chamados/notificacoes-email";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

/*
 * Inclui um atendente adicional -- só o atendente responsável (quem aceitou)
 * ou um administrador, e só alguém que atende o setor do chamado (mesma lista
 * do "Atendente responsável"). Corpo: { usuarioId }.
 */
async function handlePOST(request: Request, context: RouteContext) {
  const { numero } = await context.params;
  const { contexto, erro } = await carregarContextoAcao(numero, null);
  if (erro) return erro;

  const { chamado, usuario } = contexto;

  if (!podeGerenciarAtendentesAdicionais(chamado, usuario)) {
    return NextResponse.json(
      { ok: false, message: "Só o atendente responsável ou um administrador inclui atendentes neste chamado." },
      { status: 403 }
    );
  }

  try {
    if (!chamado.atendenteUsuarioId) {
      throw new ValidationError("Aceite o chamado (ou defina o atendente responsável) antes de incluir outros atendentes.");
    }

    if (chamado.status === "fechado") {
      throw new ValidationError("Chamado fechado não recebe novos atendentes.");
    }

    const body: unknown = await request.json().catch(() => null);
    const [usuarioId] = requiredUuidArray([isObject(body) ? body.usuarioId : undefined], "atendente");

    const elegiveis = await listarAtendentesDisponiveisParaSetor(chamado.setorId);
    const escolhido = elegiveis.find((atendente) => atendente.usuarioId.toLowerCase() === usuarioId.toLowerCase());

    if (!escolhido) {
      throw new ValidationError("Essa pessoa não atende o setor deste chamado.");
    }

    if (escolhido.usuarioId.toLowerCase() === chamado.atendenteUsuarioId.toLowerCase()) {
      throw new ValidationError(`${escolhido.usuarioNome} já é o atendente responsável.`);
    }

    const incluido = await adicionarAtendenteAdicional({
      chamadoId: chamado.id,
      usuarioId: escolhido.usuarioId,
      usuarioNome: escolhido.usuarioNome,
      autorUsuarioId: usuario.id,
      autorNome: usuario.nomeExibicao,
    });

    const adicionais = await listarAtendentesAdicionais(chamado.id);

    if (!incluido) {
      throw new ValidationError(`${escolhido.usuarioNome} já é atendente deste chamado.`);
    }

    /* Quem inclui a si mesmo (admin) não precisa de aviso. */
    const pessoa = adicionais.find((item) => item.usuarioId.toLowerCase() === escolhido.usuarioId.toLowerCase());
    if (pessoa?.email && pessoa.usuarioId.toLowerCase() !== usuario.id.toLowerCase()) {
      await notificarAtendenteAdicionado({
        chamado,
        destinatarioEmail: pessoa.email,
        destinatarioNome: pessoa.nome,
        autorNome: usuario.nomeExibicao,
        origem: await origemPublicaEfetivaChamados(request),
      });
    }

    return NextResponse.json({ ok: true, message: "Atendente incluído.", data: adicionais });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao incluir atendente no chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível incluir o atendente." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("chamados/[numero]/atendentes", handlePOST);
