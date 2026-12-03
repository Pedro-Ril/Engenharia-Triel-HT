import { NextResponse } from "next/server";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { salvarPreferenciaHome, situacaoHomeDoUsuario } from "@/lib/transferencia/home";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Situação da opção "salvar na minha pasta pessoal" para o usuário logado. */
async function handleGET() {
  const acesso = await verificarAcessoModuloApi("transferencia-arquivos");
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await situacaoHomeDoUsuario(acesso.usuario) });
  } catch (error) {
    console.error("Erro ao verificar a pasta pessoal:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível verificar a sua pasta pessoal." }, { status: 500 });
  }
}

export const GET = comMetricasApi("transferencia-arquivos/home", handleGET);

/* Lembra a escolha: marcada, todo envio vai para a home até desmarcar. */
async function handlePATCH(request: Request) {
  const acesso = await verificarAcessoModuloApi("transferencia-arquivos");
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body) || typeof body.salvarNaHome !== "boolean") {
      throw new ValidationError("Informe se os envios devem ir para a pasta pessoal.");
    }

    await salvarPreferenciaHome(acesso.usuario.id, body.salvarNaHome);
    return NextResponse.json({ ok: true, data: await situacaoHomeDoUsuario(acesso.usuario) });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao salvar a preferência de pasta pessoal:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível salvar a sua escolha." }, { status: 500 });
  }
}

export const PATCH = comMetricasApi("transferencia-arquivos/home", handlePATCH);
