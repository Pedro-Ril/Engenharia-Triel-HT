import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { isObject, optionalInteger, requiredText } from "@/lib/auth/validation";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { criarAcaoManual, ehAmbiente } from "@/lib/plugins-3dx/plugins-3dx";
import type { AcaoManual3dx } from "@/modules/plugins-3dx/types/plugins3dx.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Data AAAA-MM-DD válida (o plugin de miniaturas busca dia a dia nesse período). */
function dataIso(valor: unknown, rotulo: string): string {
  const texto = requiredText(valor, rotulo, 10);
  const instante = Date.parse(`${texto}T00:00:00Z`);
  /* ida e volta: 2026-02-30 vira 2026-03-02 no JavaScript e é recusada aqui */
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || Number.isNaN(instante) || new Date(instante).toISOString().slice(0, 10) !== texto) {
    throw new ValidationError(`${rotulo} inválida (use AAAA-MM-DD).`);
  }
  return texto;
}

/*
 * Ação manual: vira um trabalho 'pendente' na mesma fila dos plugins (portal_3dx_plugins_execucoes); o próximo nó
 * livre do 3DSpace pega em segundos. Substitui a página JSP temporária que existia no servidor de teste.
 */
async function handlePOST(request: Request) {
  const acesso = await requireAdminApi();
  if (acesso.negado) return acesso.negado;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!isObject(body)) throw new ValidationError("O corpo da requisição deve ser um objeto JSON.");
    /* O ambiente decide qual 3DSpace processa: só os nós daquele ambiente pegam o trabalho. */
    const ambiente = body.ambiente;
    if (!ehAmbiente(ambiente)) throw new ValidationError("Escolha o ambiente (Produção ou Teste).");

    let acao: AcaoManual3dx;
    if (body.plugin === "drawing-config-link" && body.acao === "varredura") {
      const limite = optionalInteger(body.limite, "limite", 0);
      if (limite < 0) throw new ValidationError("O limite não pode ser negativo.");
      acao = { ambiente, plugin: "drawing-config-link", acao: "varredura", limite };
    } else if (
      (body.plugin === "replace-revision" || body.plugin === "drawing-config-link") &&
      body.acao === "reprocessar"
    ) {
      acao = { ambiente, plugin: body.plugin, acao: "reprocessar", nome: requiredText(body.nome, "nome", 200) };
    } else if (body.plugin === "replace-revision" && body.acao === "vigia") {
      const dias = optionalInteger(body.dias, "dias", 30);
      if (dias < 1 || dias > 400) throw new ValidationError("O período deve estar entre 1 e 400 dias.");
      acao = { ambiente, plugin: "replace-revision", acao: "vigia", dias };
    } else if (body.plugin === "thumbnail-discovery" && body.acao === "gerar") {
      acao = { ambiente, plugin: "thumbnail-discovery", acao: "gerar", nome: requiredText(body.nome, "nome", 200) };
    } else if (body.plugin === "thumbnail-discovery" && body.acao === "carga_antiga") {
      const de = dataIso(body.de, "Data inicial");
      const ate = dataIso(body.ate, "Data final");
      if (ate < de) throw new ValidationError("A data final não pode ser antes da inicial.");
      const dias = (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000 + 1;
      if (dias > 366) throw new ValidationError("Período de no máximo 1 ano por carga (faça em partes).");
      const maxItens = optionalInteger(body.maxItens, "maxItens", 5000);
      if (maxItens < 1 || maxItens > 20000) throw new ValidationError("O limite de itens deve estar entre 1 e 20.000.");
      acao = { ambiente, plugin: "thumbnail-discovery", acao: "carga_antiga", de, ate, maxItens };
    } else if (body.plugin === "linkable-refresh" && body.acao === "gerar") {
      acao = { ambiente, plugin: "linkable-refresh", acao: "gerar", nome: requiredText(body.nome, "nome", 200) };
    } else if (body.plugin === "linkable-refresh" && body.acao === "varredura") {
      /* sem período = base inteira; com período, as duas datas */
      const temPeriodo = Boolean(body.de || body.ate);
      const de = temPeriodo ? dataIso(body.de, "Data inicial") : null;
      const ate = temPeriodo ? dataIso(body.ate, "Data final") : null;
      if (de && ate && ate < de) throw new ValidationError("A data final não pode ser antes da inicial.");
      if (de && ate && (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000 + 1 > 366) {
        throw new ValidationError("Período de no máximo 1 ano por varredura (faça em partes).");
      }
      acao = { ambiente, plugin: "linkable-refresh", acao: "varredura", de, ate };
    } else {
      throw new ValidationError("Ação inválida.");
    }

    const id = await criarAcaoManual(acao, acesso.usuario);
    return NextResponse.json({
      ok: true,
      message: "Trabalho enviado para a fila. Acompanhe em Execuções.",
      data: { id },
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    console.error("Erro ao criar ação manual dos Plugins 3DX:", error);
    return NextResponse.json({ ok: false, message: "Não foi possível enviar a ação." }, { status: 500 });
  }
}

export const POST = comMetricasApi("admin/plugins-3dx/acoes", handlePOST);
