import "server-only";

import { NextResponse } from "next/server";
import { redirect } from "next/navigation";

import { registrarAcessoModuloSemFalhar } from "@/lib/auth/acesso-modulo";
import { getUsuarioAutenticado, motivoLoginSuffix } from "@/lib/auth/autorizacao";
import type { PortalUsuario } from "@/lib/auth/usuarios";

import { podeVerPainel, registrarAcessoPainelSemFalhar, usuarioTemPaineisBi } from "./paineis";

/*
 * Os Painéis BI não usam a permissão por módulo (portal_permissoes): o
 * acesso é por PAINEL e por usuário (portal_bi_permissoes). Mesmo par
 * página/API do resto do portal:
 *   - página: requirePaineisBi / requirePainelBi (redirecionam);
 *   - rota de API: verificarAcessoPainelApi (devolve `negado` pronto).
 */

export const CHAVE_MODULO_PAINEIS_BI = "paineis-bi";

/* Vitrine /paineis: logado e com pelo menos um painel liberado (admin sempre). */
export async function requirePaineisBi(): Promise<PortalUsuario> {
  const usuario = await getUsuarioAutenticado();
  if (!usuario) redirect(`/login?next=/paineis${await motivoLoginSuffix()}`);

  if (!(await usuarioTemPaineisBi(usuario))) redirect("/acesso-negado");

  await registrarAcessoModuloSemFalhar(usuario.id, CHAVE_MODULO_PAINEIS_BI);
  return usuario;
}

/* Um painel: registra o acesso ao módulo e ao painel. */
export async function requirePainelBi(chave: string): Promise<PortalUsuario> {
  const usuario = await getUsuarioAutenticado();
  if (!usuario) redirect(`/login?next=/paineis/${encodeURIComponent(chave)}${await motivoLoginSuffix()}`);

  if (!(await podeVerPainel(usuario, chave))) redirect("/acesso-negado");

  await Promise.all([
    registrarAcessoModuloSemFalhar(usuario.id, CHAVE_MODULO_PAINEIS_BI),
    registrarAcessoPainelSemFalhar(usuario.id, chave),
  ]);
  return usuario;
}

export async function verificarAcessoPainelApi(chave: string): Promise<
  | { usuario: PortalUsuario; negado: null }
  | { usuario: null; negado: NextResponse }
> {
  const usuario = await getUsuarioAutenticado();

  if (!usuario) {
    return {
      usuario: null,
      negado: NextResponse.json({ ok: false, message: "É necessário estar autenticado." }, { status: 401 }),
    };
  }

  if (!(await podeVerPainel(usuario, chave))) {
    return {
      usuario: null,
      negado: NextResponse.json(
        { ok: false, message: "Você não tem permissão para ver este painel." },
        { status: 403 }
      ),
    };
  }

  return { usuario, negado: null };
}
