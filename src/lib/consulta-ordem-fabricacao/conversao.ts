import "server-only";

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/*
 * Planilha da OF -> PDF pelo LibreOffice instalado no servidor (sem
 * interface, `soffice --convert-to pdf`). Respeita a área de impressão,
 * logotipo, mesclas e bordas da planilha, e funciona com .xls antigo.
 *
 * Converte a cada exibição, de propósito: nada é convertido antes nem
 * guardado depois -- a planilha muda e o PDF sempre sai da versão atual.
 * A cópia de trabalho e o PDF temporário são apagados assim que o PDF é
 * lido.
 *
 * Uma conversão por vez: o LibreOffice usa um perfil de usuário próprio
 * (fora do perfil de quem roda o portal) que não aceita duas instâncias ao
 * mesmo tempo. Cada conversão leva ~2 s; quem chega junto espera a fila.
 */

const TEMPO_MAX_CONVERSAO_MS = 90_000;
const PASTA_TRABALHO = path.join(os.tmpdir(), "portal-ordem-fabricacao");
const PERFIL_LIBREOFFICE = pathToFileURL(path.join(PASTA_TRABALHO, "perfil-libreoffice")).href;

export class ErroConversaoOf extends Error {}

let sofficeEncontrado: string | null = null;

/*
 * LIBREOFFICE_SOFFICE no .env quando estiver num lugar fora do comum; senão
 * procura nas pastas de programas ("LibreOffice", "LibreOffice 5"...). O
 * .com é o lançador de console: espera a conversão terminar.
 */
async function localizarSoffice(): Promise<string> {
  if (sofficeEncontrado) return sofficeEncontrado;

  const candidatos: string[] = [];
  if (process.env.LIBREOFFICE_SOFFICE) candidatos.push(process.env.LIBREOFFICE_SOFFICE);

  for (const programas of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
    if (!programas) continue;
    const pastas = await readdir(programas).catch(() => [] as string[]);
    for (const pasta of pastas.filter((p) => /^libreoffice/i.test(p)).sort()) {
      candidatos.push(path.join(programas, pasta, "program", "soffice.com"));
      candidatos.push(path.join(programas, pasta, "program", "soffice.exe"));
    }
  }

  const encontrado = candidatos.find((c) => existsSync(c));
  if (!encontrado) {
    throw new ErroConversaoOf("O LibreOffice não está instalado no servidor do portal; não há como gerar o PDF.");
  }

  sofficeEncontrado = encontrado;
  return encontrado;
}

function executar(exe: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    let estourou = false;
    const processo = execFile(exe, args, { windowsHide: true }, (erro, _saida, saidaErro) => {
      clearTimeout(limite);
      if (estourou) {
        reject(new Error(`passou de ${TEMPO_MAX_CONVERSAO_MS / 1000} s`));
      } else if (erro) {
        reject(new Error(`${erro.message}${saidaErro ? ` | ${saidaErro.trim()}` : ""}`));
      } else {
        resolve();
      }
    });

    /*
     * Derruba a árvore inteira (lançador + soffice.bin) enquanto o lançador
     * ainda está vivo -- matar só ele deixaria o soffice.bin preso
     * segurando o perfil, e todas as conversões seguintes falhariam.
     */
    const limite = setTimeout(() => {
      estourou = true;
      if (processo.pid) {
        execFile("taskkill", ["/PID", String(processo.pid), "/T", "/F"], { windowsHide: true }, () => undefined);
      }
    }, TEMPO_MAX_CONVERSAO_MS);
  });
}

let fila: Promise<unknown> = Promise.resolve();

function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const execucao = fila.then(tarefa, tarefa);
  fila = execucao.catch(() => undefined);
  return execucao;
}

export async function converterPlanilhaEmPdf(caminhoPlanilha: string): Promise<Buffer> {
  const soffice = await localizarSoffice();

  return naFila(async () => {
    const trabalho = path.join(PASTA_TRABALHO, randomUUID());
    await mkdir(trabalho, { recursive: true });

    try {
      /*
       * Copia antes de converter: o LibreOffice não trava a planilha de
       * quem estiver editando na pasta de rede, e o nome simples evita
       * problema com acento/espaço na linha de comando.
       */
      const extensao = path.extname(caminhoPlanilha).toLowerCase();
      const entrada = path.join(trabalho, `planilha${extensao}`);
      await copyFile(caminhoPlanilha, entrada);

      try {
        await executar(soffice, [
          `-env:UserInstallation=${PERFIL_LIBREOFFICE}`,
          "--headless",
          "--norestore",
          "--nologo",
          "--nodefault",
          "--convert-to",
          "pdf",
          "--outdir",
          trabalho,
          entrada,
        ]);
      } catch (erro) {
        console.error("[consulta-ordem-fabricacao] LibreOffice falhou:", erro);
        throw new ErroConversaoOf("Não foi possível converter a planilha em PDF.");
      }

      const pdf = path.join(trabalho, "planilha.pdf");
      if (!existsSync(pdf)) {
        throw new ErroConversaoOf("A planilha não gerou PDF (pode estar vazia ou corrompida).");
      }

      return await readFile(pdf);
    } finally {
      await rm(trabalho, { recursive: true, force: true }).catch(() => undefined);
    }
  });
}
