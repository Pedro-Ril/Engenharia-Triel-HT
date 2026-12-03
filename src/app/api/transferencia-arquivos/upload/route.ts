import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdir, unlink } from "node:fs/promises";
import path from "node:path";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { ValidationError } from "@/lib/auth/errors";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { enviarEmail } from "@/lib/smtp/enviar-email";
import {
  montarBotaoEmailHtml,
  montarCartaoArquivosEmailHtml,
  montarCitacaoEmailHtml,
  montarEmailHtml,
  montarLinkEmailHtml,
} from "@/lib/smtp/template-email";
import {
  duracaoMaximaHorasEfetiva,
  origemPublicaEfetiva,
  pastaArmazenamentoObrigatoria,
} from "@/lib/transferencia/transferencia-config";
import { receberArquivosMultipart } from "@/lib/transferencia/receber-multipart";
import { criarTransferencia, marcarEmailEnviado } from "@/lib/transferencia/transferencias";
import { validarEParsearDestinatarios } from "@/lib/transferencia/validacao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatarDuracao(horas: number): string {
  if (horas % 24 === 0 && horas >= 24) {
    const dias = horas / 24;
    return `${dias} dia${dias === 1 ? "" : "s"}`;
  }
  return `${horas} hora${horas === 1 ? "" : "s"}`;
}

interface CamposFormulario {
  duracaoQuantidade?: string;
  duracaoUnidade?: string;
  mensagem?: string;
  enviarEmail?: string;
  destinatarioEmail?: string;
}

interface CamposValidados {
  duracaoHoras: number;
  mensagem: string | null;
  enviarEmailFlag: boolean;
  destinatarioEmail: string | null;
}

/*
 * Nenhuma rota de upload existente no portal usa streaming — todas
 * (Downloads, anexos de chamado, mídias de TV) carregam o arquivo
 * inteiro na memória via `request.formData()`/`arrayBuffer()` antes de
 * gravar. Aqui o requisito é "sem limite de tamanho", então o corpo da
 * requisição é lido e gravado em disco em pedaços — ver
 * receberArquivosMultipart (src/lib/transferencia/receber-multipart.ts).
 */
function validarCampos(campos: CamposFormulario, duracaoMaximaHoras: number): CamposValidados {
  const quantidade = Number(campos.duracaoQuantidade);
  if (!Number.isFinite(quantidade) || quantidade <= 0) {
    throw new ValidationError("Informe uma duração válida para o link.");
  }

  const unidade = campos.duracaoUnidade;
  if (unidade !== "horas" && unidade !== "dias") {
    throw new ValidationError("A unidade de duração deve ser 'horas' ou 'dias'.");
  }

  const duracaoHoras = unidade === "dias" ? quantidade * 24 : quantidade;

  if (duracaoHoras > duracaoMaximaHoras) {
    throw new ValidationError(
      `A duração máxima permitida para o link é de ${duracaoMaximaHoras} horas.`
    );
  }

  const mensagem = campos.mensagem?.trim() || null;
  const enviarEmailFlag = campos.enviarEmail === "true";
  const destinatarioEmailBruto = campos.destinatarioEmail?.trim() || null;

  /*
   * Aceita vários e-mails separados por ";" — normaliza pro formato
   * "email1; email2" antes de gravar, pra ficar sempre consistente
   * independente de como o usuário digitou os espaços.
   */
  let destinatarioEmail = destinatarioEmailBruto;

  if (enviarEmailFlag) {
    if (!destinatarioEmailBruto) {
      throw new ValidationError("Informe ao menos um e-mail de destinatário.");
    }
    destinatarioEmail = validarEParsearDestinatarios(destinatarioEmailBruto).join("; ");
  }

  return { duracaoHoras, mensagem, enviarEmailFlag, destinatarioEmail };
}

async function handlePOST(request: Request) {
  const acesso = await verificarAcessoModuloApi("transferencia-arquivos");
  if (acesso.negado) return acesso.negado;
  const { usuario } = acesso;

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data") || !request.body) {
    return NextResponse.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
  }

  let pastaArmazenamento: string;
  let duracaoMaximaHoras: number;

  try {
    pastaArmazenamento = await pastaArmazenamentoObrigatoria();
    duracaoMaximaHoras = await duracaoMaximaHorasEfetiva();
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    throw error;
  }

  await mkdir(pastaArmazenamento, { recursive: true });

  /*
   * Os campos de metadado são anexados ao FormData antes dos arquivos
   * (ver enviarTransferencia no service do cliente), então a validação
   * roda no primeiro arquivo — ver receberArquivosMultipart.
   */
  const recebido = await receberArquivosMultipart(request, {
    validarCampos: (campos) => validarCampos(campos, duracaoMaximaHoras),
    destinoDoArquivo: (nomeOriginal) =>
      path.join(pastaArmazenamento, `${randomUUID()}${path.extname(nomeOriginal) || ""}`),
  });

  if (!recebido.ok) {
    return NextResponse.json({ ok: false, message: recebido.message }, { status: recebido.status });
  }

  const { arquivos, campos: camposFinais } = recebido;

  try {
    const transferencia = await criarTransferencia({
      arquivos: arquivos.map((arquivo) => ({
        nomeOriginal: arquivo.nomeOriginal,
        tipoMime: arquivo.tipoMime,
        tamanhoBytes: arquivo.tamanhoBytes,
        caminhoArquivo: path.basename(arquivo.caminhoCompleto),
      })),
      mensagem: camposFinais.mensagem,
      enviadoPorUsuarioId: usuario.id,
      destinatarioEmail: camposFinais.destinatarioEmail,
      duracaoHoras: camposFinais.duracaoHoras,
    });

    const linkDownload = `${await origemPublicaEfetiva(request)}/baixar/${transferencia.token}`;
    let emailEnviado = false;
    let avisoEmail: string | null = null;

    if (camposFinais.enviarEmailFlag && camposFinais.destinatarioEmail) {
      try {
        const duracaoTexto = formatarDuracao(camposFinais.duracaoHoras);
        const tituloArquivos =
          arquivos.length === 1
            ? "compartilhou um arquivo com você."
            : `compartilhou ${arquivos.length} arquivos com você.`;

        await enviarEmail({
          destinatario: camposFinais.destinatarioEmail.split(";").map((email) => email.trim()),
          assunto:
            arquivos.length === 1
              ? `${usuario.nomeExibicao} compartilhou um arquivo com você — Portal Triel-HT`
              : `${usuario.nomeExibicao} compartilhou ${arquivos.length} arquivos com você — Portal Triel-HT`,
          corpoHtml: montarEmailHtml(`
            <p style="margin: 0 0 18px; font-size: 16px;">
              <strong>${usuario.nomeExibicao}</strong> ${tituloArquivos}
            </p>

            ${montarCartaoArquivosEmailHtml(
              arquivos.map((arquivo) => ({
                nome: arquivo.nomeOriginal,
                tamanho: formatarTamanho(arquivo.tamanhoBytes),
              }))
            )}

            ${camposFinais.mensagem ? montarCitacaoEmailHtml(camposFinais.mensagem) : ""}

            ${montarBotaoEmailHtml("Baixar arquivo" + (arquivos.length > 1 ? "s" : ""), linkDownload)}

            ${montarLinkEmailHtml(linkDownload)}

            <p style="margin: 0; font-size: 13px; color: #6b7280;">
              Este link expira em ${duracaoTexto}.
            </p>
          `),
          corpoTexto: `${usuario.nomeExibicao} ${tituloArquivos}\n${arquivos.map((arquivo) => `- ${arquivo.nomeOriginal} (${formatarTamanho(arquivo.tamanhoBytes)})`).join("\n")}\n${camposFinais.mensagem ?? ""}\n${linkDownload}\nEste link expira em ${duracaoTexto}.`,
        });
        await marcarEmailEnviado(transferencia.id);
        emailEnviado = true;
      } catch (error) {
        avisoEmail = error instanceof Error ? error.message : "Não foi possível enviar o e-mail.";
      }
    }

    return NextResponse.json({
      ok: true,
      message: "Arquivo enviado.",
      data: { ...transferencia, linkDownload, emailEnviado, avisoEmail },
    });
  } catch (error) {
    await Promise.all(arquivos.map((arquivo) => unlink(arquivo.caminhoCompleto).catch(() => {})));

    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }

    console.error("Erro ao registrar transferência:", error);
    return NextResponse.json(
      { ok: false, message: "Não foi possível registrar a transferência." },
      { status: 500 }
    );
  }
}

export const POST = comMetricasApi("transferencia-arquivos/upload", handlePOST);
