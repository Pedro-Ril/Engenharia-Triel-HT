import { NextResponse } from "next/server";
import { rmdir } from "node:fs/promises";
import path from "node:path";

import { verificarAcessoModuloApi } from "@/lib/auth/autorizacao";
import { comMetricasApi } from "@/lib/monitoramento/metricas";
import { registrarLog } from "@/lib/monitoramento/logs";
import { criarPastaDoEnvio, situacaoHomeDoUsuario } from "@/lib/transferencia/home";
import { nomeArquivoSeguro, nomeComSufixo } from "@/lib/transferencia/home-nomes";
import { receberArquivosMultipart } from "@/lib/transferencia/receber-multipart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function ehErroDePermissao(error: unknown): boolean {
  const codigo = (error as NodeJS.ErrnoException)?.code;
  return codigo === "EACCES" || codigo === "EPERM";
}

/*
 * Envio direto para a pasta pessoal: grava em
 * <home>\Transferências Portal\<data hora>\<nome original>, sem link,
 * prazo nem e-mail. A pasta é sempre a do usuário logado, resolvida no
 * servidor (ver situacaoHomeDoUsuario) -- nada do caminho vem do navegador.
 */
async function handlePOST(request: Request) {
  const acesso = await verificarAcessoModuloApi("transferencia-arquivos");
  if (acesso.negado) return acesso.negado;
  const { usuario } = acesso;

  const situacao = await situacaoHomeDoUsuario(usuario);
  if (!situacao.configurado) {
    return NextResponse.json(
      { ok: false, message: "O envio para a pasta pessoal não está habilitado." },
      { status: 400 }
    );
  }
  if (!situacao.pasta) {
    return NextResponse.json(
      { ok: false, message: situacao.aviso ?? "Não encontramos a sua pasta pessoal." },
      { status: 400 }
    );
  }

  let pastaDoEnvio: string;
  try {
    pastaDoEnvio = await criarPastaDoEnvio(situacao.pasta.caminhoDestino);
  } catch (error) {
    console.error("Erro ao criar a pasta do envio na home:", error);
    return NextResponse.json(
      {
        ok: false,
        message: ehErroDePermissao(error)
          ? "O portal não tem permissão para gravar na sua pasta pessoal. Avise o TI."
          : "Não foi possível acessar a sua pasta pessoal agora. Tente de novo em instantes.",
      },
      { status: 500 }
    );
  }

  /* Mesmo nome duas vezes no mesmo envio ganha " (2)" -- comparação sem caixa, como no Windows. */
  const nomesUsados = new Set<string>();
  const recebido = await receberArquivosMultipart(request, {
    validarCampos: () => null,
    destinoDoArquivo: (nomeOriginal) => {
      const nome = nomeArquivoSeguro(nomeOriginal);
      let numero = 1;
      while (nomesUsados.has(nomeComSufixo(nome, numero).toLowerCase())) numero += 1;
      const final = nomeComSufixo(nome, numero);
      nomesUsados.add(final.toLowerCase());
      return path.join(pastaDoEnvio, final);
    },
  });

  if (!recebido.ok) {
    /* Os arquivos parciais já foram apagados; tira a pasta do envio, que ficou vazia. */
    await rmdir(pastaDoEnvio).catch(() => {});
    return NextResponse.json({ ok: false, message: recebido.message }, { status: recebido.status });
  }

  const tamanhoTotalBytes = recebido.arquivos.reduce((total, arquivo) => total + arquivo.tamanhoBytes, 0);

  await registrarLog({
    nivel: "info",
    origem: "transferencia-arquivos/home",
    mensagem: `${usuario.nomeExibicao} salvou ${recebido.arquivos.length} arquivo(s) na pasta pessoal.`,
    detalhes: JSON.stringify({
      usuario: usuario.samAccountName,
      pasta: pastaDoEnvio,
      arquivos: recebido.arquivos.map((arquivo) => ({
        nome: path.basename(arquivo.caminhoCompleto),
        tamanhoBytes: arquivo.tamanhoBytes,
      })),
    }),
    metodo: "POST",
    caminho: "/api/transferencia-arquivos/home/upload",
  });

  return NextResponse.json({
    ok: true,
    message: "Arquivos salvos na pasta pessoal.",
    data: {
      pasta: pastaDoEnvio,
      arquivos: recebido.arquivos.map((arquivo) => ({
        nome: path.basename(arquivo.caminhoCompleto),
        tamanhoBytes: arquivo.tamanhoBytes,
      })),
      tamanhoTotalBytes,
    },
  });
}

export const POST = comMetricasApi("transferencia-arquivos/home/upload", handlePOST);
