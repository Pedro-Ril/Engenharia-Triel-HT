import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalText, requiredText } from "@/lib/auth/validation";
import { buscarSenhaCatraca } from "@/lib/catracas/catracas";
import { testarConexaoCatraca } from "@/lib/catracas/sincronizacao";
import { ErroCatraca } from "@/lib/catracas/topdata-cliente";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * Login + leitura de modelo/firmware/dígitos do cartão, com os dados do
 * formulário. "id" opcional: editando com a senha em branco, usa a já salva.
 * Só leitura no equipamento.
 */
async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    const id = optionalText(body.id, "id", 36);
    const host = requiredText(body.host, "host/IP", 255);
    const usuario = requiredText(body.usuario, "usuário", 150);
    const senha = optionalText(body.senha, "senha", 300) ?? (id ? await buscarSenhaCatraca(id) : null);
    if (!senha) throw new ValidationError("Informe a senha para testar a conexão.");

    try {
      const info = await testarConexaoCatraca(host, usuario, senha);
      return NextResponse.json({
        ok: true,
        data: { sucesso: true, mensagem: `Conectado: ${info.nomeProduto}, série ${info.numeroSerial}.`, info },
      });
    } catch (error) {
      if (error instanceof ErroCatraca) {
        return NextResponse.json({ ok: true, data: { sucesso: false, mensagem: error.message, info: null } });
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao testar conexão com a catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível testar a conexão." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/catracas/testar-conexao", handlePOST);
