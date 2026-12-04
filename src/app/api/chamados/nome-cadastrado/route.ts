import { NextResponse } from "next/server";

import { existeUsuarioComNome } from "@/lib/auth/usuarios";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * Pública (a tela de abrir chamado sem login usa): diz só se o nome
 * digitado bate com algum usuário do portal, para sugerir "entre com
 * seu login" -- assim o chamado fica no nome da pessoa, com empresa,
 * unidade e departamento certos. Não devolve nada da pessoa.
 */
async function handleGET(request: Request) {
  const nome = (new URL(request.url).searchParams.get("nome") ?? "").slice(0, 200);

  try {
    const temCadastro = await existeUsuarioComNome(nome);
    return NextResponse.json({ ok: true, data: { temCadastro } });
  } catch (error) {
    console.error("Erro ao conferir nome cadastrado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível conferir o nome." },
      { status: 500 }
    );
  }
}

export const GET = comMetricasApi("chamados/nome-cadastrado", handleGET);
