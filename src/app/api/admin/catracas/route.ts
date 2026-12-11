import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, requiredText } from "@/lib/auth/validation";
import { criarCatraca, listarCatracas, registrarEstadoCatraca } from "@/lib/catracas/catracas";
import { testarConexaoCatraca } from "@/lib/catracas/sincronizacao";
import { erroDeUsuario, lerEmpresas, lerIntervaloMinutos, lerIntervaloPassagens } from "@/lib/catracas/validacao-api";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGET() {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    return NextResponse.json({ ok: true, data: await listarCatracas() });
  } catch (error) {
    console.error("Erro ao listar catracas:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar as catracas." }, { status: 500 });
  }
}

export const GET = comMetricasApi("admin/catracas", handleGET);

/* Só cadastra depois de conseguir falar com a catraca com esses dados. */
async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");

    const nome = requiredText(body.nome, "nome", 100);
    const host = requiredText(body.host, "host/IP", 255);
    const usuario = requiredText(body.usuario, "usuário", 150);
    const senha = requiredText(body.senha, "senha", 300);
    const intervaloMinutos = lerIntervaloMinutos(body.intervaloMinutos);
    const intervaloPassagensMinutos = lerIntervaloPassagens(body.intervaloPassagensMinutos);
    const empresas = lerEmpresas(body.empresas);

    const info = await testarConexaoCatraca(host, usuario, senha);

    const catraca = await criarCatraca({
      nome,
      host,
      usuario,
      senha,
      intervaloMinutos,
      intervaloPassagensMinutos,
      empresas,
      atualizadoPor: acesso.usuario.nomeExibicao,
    });
    await registrarEstadoCatraca(catraca.id, {
      numeroSerie: info.numeroSerial,
      versaoFirmware: info.versaoFirmware,
      digitosCartao: info.digitosCartao,
    });

    return NextResponse.json({ ok: true, message: "Catraca cadastrada.", data: catraca });
  } catch (error) {
    const mensagem = erroDeUsuario(error);
    if (mensagem) return NextResponse.json({ ok: false, message: mensagem }, { status: 400 });

    console.error("Erro ao cadastrar catraca:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível cadastrar a catraca." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/catracas", handlePOST);
