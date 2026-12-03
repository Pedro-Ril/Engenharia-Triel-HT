import "server-only";

import busboy from "busboy";
import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { Readable } from "node:stream";

import { ValidationError } from "@/lib/auth/errors";

export interface ArquivoRecebido {
  caminhoCompleto: string;
  nomeOriginal: string;
  tipoMime: string;
  tamanhoBytes: number;
}

export type ResultadoRecebimento<T> =
  | { ok: true; campos: T; arquivos: ArquivoRecebido[] }
  | { ok: false; status: 400 | 500; message: string };

/*
 * `busboy` (assim como todo parser de multipart baseado nos headers
 * HTTP puros) decodifica o parâmetro `filename=` do `Content-Disposition`
 * como Latin-1 — porque HTTP headers são, por especificação, Latin-1,
 * mesmo quando o navegador manda o nome do arquivo em UTF-8 de verdade
 * (ex: "ã", "é", "ç"). Resultado: acento vira sequência mojibake
 * ("Ã©" no lugar de "é"). Corrige revertendo a decodificação errada —
 * reinterpreta a string (já corrompida) como bytes Latin-1 e decodifica
 * de novo, agora como UTF-8 (que é o que o navegador realmente mandou).
 * Bug conhecido do busboy, não específico deste projeto.
 */
function corrigirNomeArquivo(nome: string): string {
  try {
    return Buffer.from(nome, "latin1").toString("utf8");
  } catch {
    return nome;
  }
}

/*
 * Recebe um upload multipart gravando cada arquivo em disco em pedaços
 * (sem nunca montar o arquivo inteiro em memória — o requisito da
 * Transferência é "sem limite de tamanho"). Usado pelo envio com link
 * (pasta de armazenamento) e pelo envio para a pasta pessoal (home).
 *
 * Os campos de metadado chegam antes dos arquivos (o cliente os anexa
 * primeiro no FormData), então `validarCampos` roda no primeiro arquivo;
 * se falhar, os arquivos são descartados sem gravar. Qualquer falha
 * (conexão caiu, validação, arquivo vazio) apaga o que já foi gravado.
 *
 * `destinoDoArquivo` devolve o caminho completo de cada arquivo; a
 * gravação usa a flag "wx" — nunca sobrescreve um arquivo que já existe.
 */
export async function receberArquivosMultipart<T>(
  request: Request,
  opcoes: {
    validarCampos: (campos: Record<string, string>) => T;
    destinoDoArquivo: (nomeOriginal: string) => string;
  }
): Promise<ResultadoRecebimento<T>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data") || !request.body) {
    return { ok: false, status: 400, message: "Requisição inválida." };
  }

  const campos: Record<string, string> = {};
  let camposValidados: { valor: T } | null = null;
  let erroValidacao: string | null = null;
  const arquivoPromises: Promise<ArquivoRecebido>[] = [];
  /* Pra poder apagar os arquivos parciais se o upload falhar no meio (conexão caiu, form malformado). */
  const caminhosParciais: string[] = [];

  const apagarParciais = () =>
    Promise.all(caminhosParciais.map((caminho) => unlink(caminho).catch(() => {})));

  const bb = busboy({ headers: Object.fromEntries(request.headers) });

  bb.on("field", (nome, valor) => {
    campos[nome] = valor;
  });

  bb.on("file", (_nome, stream, info) => {
    if (!camposValidados && !erroValidacao) {
      try {
        camposValidados = { valor: opcoes.validarCampos(campos) };
      } catch (error) {
        erroValidacao = error instanceof ValidationError ? error.message : "Dados inválidos.";
      }
    }

    if (erroValidacao) {
      stream.resume();
      return;
    }

    const nomeOriginal = corrigirNomeArquivo(info.filename || "arquivo");
    let caminhoCompleto: string;
    try {
      caminhoCompleto = opcoes.destinoDoArquivo(nomeOriginal);
    } catch (error) {
      erroValidacao = error instanceof ValidationError ? error.message : "Nome de arquivo inválido.";
      stream.resume();
      return;
    }
    caminhosParciais.push(caminhoCompleto);

    let tamanhoBytes = 0;
    stream.on("data", (chunk: Buffer) => {
      tamanhoBytes += chunk.length;
    });

    const writeStream = createWriteStream(caminhoCompleto, { flags: "wx" });

    arquivoPromises.push(
      new Promise<ArquivoRecebido>((resolveArquivo, rejectArquivo) => {
        writeStream.on("finish", () => {
          resolveArquivo({
            caminhoCompleto,
            nomeOriginal: nomeOriginal.slice(0, 260),
            tipoMime: info.mimeType || "application/octet-stream",
            tamanhoBytes,
          });
        });
        writeStream.on("error", (error) => {
          /* Sem isso o busboy fica esperando alguém consumir o stream e a requisição nunca termina. */
          stream.resume();
          rejectArquivo(error);
        });
        stream.on("error", rejectArquivo);
      })
    );

    stream.pipe(writeStream);
  });

  const finalizacao = new Promise<void>((resolveFinal, rejectFinal) => {
    bb.on("error", (error) => rejectFinal(error as Error));
    bb.on("close", () => {
      Promise.all(arquivoPromises)
        .then(() => resolveFinal())
        .catch(rejectFinal);
    });
  });

  const nodeStream = Readable.fromWeb(request.body as import("node:stream/web").ReadableStream);
  nodeStream.on("error", (error) => bb.destroy(error));
  nodeStream.pipe(bb);

  let arquivos: ArquivoRecebido[];
  try {
    await finalizacao;
    arquivos = await Promise.all(arquivoPromises);
  } catch (error) {
    await apagarParciais();
    console.error("Erro ao processar upload de transferência:", error);
    return { ok: false, status: 500, message: "Falha ao receber o arquivo. Tente novamente." };
  }

  if (erroValidacao) {
    await apagarParciais();
    return { ok: false, status: 400, message: erroValidacao };
  }

  /* Rebind: `camposValidados` é reatribuído dentro dos callbacks e o TypeScript não estreita o tipo aqui. */
  const validados = camposValidados as { valor: T } | null;
  if (arquivos.length === 0 || !validados) {
    return { ok: false, status: 400, message: "Nenhum arquivo enviado." };
  }

  const arquivoVazio = arquivos.find((arquivo) => arquivo.tamanhoBytes === 0);
  if (arquivoVazio) {
    await apagarParciais();
    return { ok: false, status: 400, message: `O arquivo "${arquivoVazio.nomeOriginal}" está vazio.` };
  }

  return { ok: true, campos: validados.valor, arquivos };
}
