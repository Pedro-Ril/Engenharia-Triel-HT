import { NextResponse } from "next/server";

import { getUsuarioAutenticado } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { verificarAcessoChamado } from "@/lib/chamados/autorizacao-chamados";
import { adicionarMensagem, buscarChamadoPorNumero } from "@/lib/chamados/chamados";
import { origemPublicaEfetivaChamados } from "@/lib/chamados/chamados-config";
import { lerMensagemFormData } from "@/lib/chamados/mensagem-html";
import {
  notificarAtendenteChamado,
  notificarCopiaChamado,
  notificarSolicitanteChamado,
} from "@/lib/chamados/notificacoes-email";
import { parseAnexosFormData } from "@/lib/chamados/validacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ numero: string }>;
}

function parseNumero(valor: string): number | null {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

async function handlePOST(request: Request, context: RouteContext) {
  const { numero: numeroParam } = await context.params;
  const numero = parseNumero(numeroParam);

  if (!numero) {
    return NextResponse.json(
      { ok: false, message: "Número de chamado inválido." },
      { status: 400 }
    );
  }

  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: "O corpo da requisição deve ser multipart/form-data." },
      { status: 400 }
    );
  }

  try {
    const usuario = await getUsuarioAutenticado();
    const nomeConfirmado = formData.get("nome");

    const chamado = await buscarChamadoPorNumero(numero);

    if (!chamado) {
      return NextResponse.json(
        { ok: false, message: "Chamado não encontrado." },
        { status: 404 }
      );
    }

    const { podeVer, ehAtendente, ehDono } = await verificarAcessoChamado(
      chamado,
      usuario,
      typeof nomeConfirmado === "string" ? nomeConfirmado : null
    );

    if (!podeVer) {
      return NextResponse.json(
        { ok: false, message: "Você não tem acesso a este chamado." },
        { status: 403 }
      );
    }

    /* Dono do próprio chamado sempre pode responder, mesmo sendo também atendente do setor (ver ChamadoDetalhePage.tsx). */
    if (ehAtendente && !ehDono && !chamado.atendenteUsuarioId) {
      return NextResponse.json(
        { ok: false, message: "Aceite o chamado antes de responder." },
        { status: 409 }
      );
    }

    /*
     * Chamado pausado continua aceitando mensagens (decisão do negócio): a
     * conversa segue normal e não retoma o chamado -- só "Retomar chamado"
     * fecha a pausa (ver retomarChamado).
     */
    const recebida = await lerMensagemFormData(formData, "texto", "mensagem");
    const interno = ehAtendente && formData.get("interno") === "true";
    const anexos = await parseAnexosFormData(formData, "anexos");

    const autorNome = usuario?.nomeExibicao ?? chamado.solicitanteNome;

    const mensagem = await adicionarMensagem({
      chamadoId: chamado.id,
      autorUsuarioId: usuario?.id ?? null,
      autorNome,
      autorTipo: ehAtendente ? "atendente" : "solicitante",
      interno,
      texto: recebida.texto,
      formato: recebida.formato,
      anexos: [...anexos, ...recebida.imagens],
    });
    const mensagemEmail = { texto: recebida.texto, formato: recebida.formato };

    if (!interno) {
      const origem = await origemPublicaEfetivaChamados(request);
      const anexosNotificacao = mensagem.anexos.map((anexo) => ({
        id: anexo.id,
        nomeArquivo: anexo.nomeArquivo,
        tamanhoBytes: anexo.tamanhoBytes,
      }));

      if (ehAtendente && !ehDono) {
        await notificarSolicitanteChamado({
          chamado,
          evento: "nova_resposta",
          origem,
          autorNome,
          mensagem: mensagemEmail,
          anexos: anexosNotificacao,
        });
      } else if (!ehAtendente) {
        await notificarAtendenteChamado({
          chamado,
          origem,
          autorNome,
          mensagem: mensagemEmail,
          anexos: anexosNotificacao,
        });
      }

      /*
       * Sempre, incondicional a qual dos dois ramos acima disparou --
       * inclusive quando NENHUM dispara (dono do chamado que também é
       * o atendente dele: ehAtendente && ehDono, caso real visto no
       * chamado #1022, onde a cópia ficava sem receber nada).
       */
      await notificarCopiaChamado({
        chamado,
        origem,
        autorNome,
        autorUsuarioId: usuario?.id ?? null,
        mensagem: mensagemEmail,
        anexos: anexosNotificacao,
      });
    }

    return NextResponse.json(
      { ok: true, message: "Mensagem enviada.", data: mensagem },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao adicionar mensagem ao chamado:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível enviar a mensagem." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("chamados/[numero]/mensagens", handlePOST);
