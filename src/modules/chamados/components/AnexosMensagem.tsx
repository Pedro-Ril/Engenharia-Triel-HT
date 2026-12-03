"use client";

import { useState } from "react";
import { Download, Eye, Loader2, Paperclip } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PdfViewerKiosk } from "@/modules/terminal-fabrica/components/PdfViewerKiosk";

import type { ChamadoAnexo } from "../types/chamados.types";
import styles from "./Chamados.module.css";

type Visualizacao = "imagem" | "pdf" | "texto";

const EXTENSOES: Record<string, Visualizacao> = {
  png: "imagem",
  jpg: "imagem",
  jpeg: "imagem",
  gif: "imagem",
  webp: "imagem",
  bmp: "imagem",
  pdf: "pdf",
  txt: "texto",
  csv: "texto",
  log: "texto",
};

/* Texto muito grande não cabe na janela de forma útil: mostra o começo e oferece baixar. */
const LIMITE_TEXTO = 200_000;

/*
 * O que dá para ver no portal. SVG fica de fora de propósito (pode ter
 * script); o tipo informado pelo navegador no envio nem sempre vem
 * (octet-stream), então a extensão também vale.
 */
function visualizacaoDe(anexo: ChamadoAnexo): Visualizacao | null {
  const mime = anexo.tipoMime.toLowerCase();
  if (/^image\/(png|jpe?g|gif|webp|bmp)$/.test(mime)) return "imagem";
  if (mime === "application/pdf") return "pdf";
  if (mime === "text/plain" || mime === "text/csv") return "texto";
  const extensao = anexo.nomeArquivo.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSOES[extensao] ?? null;
}

/* Arquivo de texto feito no Windows costuma vir em Windows-1252: sem isso, os acentos viram "�". */
function decodificarTexto(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/*
 * Nome de arquivo é uma "palavra" só ("desenhos_titulo_com_configuracao.csv")
 * e o título do Modal não quebra: no celular passava por baixo do X.
 * Espaço de largura zero depois de _ . - deixa quebrar ali.
 */
function nomeQuebravel(nome: string): string {
  return nome.replace(/([_.-])/g, "$1​");
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

type Aberto =
  | { tipo: "imagem"; anexo: ChamadoAnexo }
  | { tipo: "texto"; anexo: ChamadoAnexo; texto: string; cortado: boolean }
  | { tipo: "pdf"; anexo: ChamadoAnexo; dados: ArrayBuffer };

/*
 * Anexos de uma mensagem do chamado. Imagem, PDF e texto abrem dentro do
 * portal, em vez de baixar: imagem e texto num Modal, PDF no visualizador
 * da Consulta 2D / 3D (pdf.js -- PDF em iframe no celular acaba baixando).
 * O resto (Word, Excel, zip...) continua baixando no clique. Quem só
 * quer o arquivo tem o botão de baixar ao lado de cada um.
 *
 * A rota do anexo responde como "attachment", e tudo bem: isso só vale
 * para navegação -- <img> e fetch leem o conteúdo normalmente.
 */
export function AnexosMensagem({ anexos, hrefDe }: { anexos: ChamadoAnexo[]; hrefDe: (id: string) => string }) {
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [carregandoId, setCarregandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function visualizar(anexo: ChamadoAnexo, tipo: Visualizacao) {
    setErro(null);
    if (tipo === "imagem") {
      setAberto({ tipo, anexo });
      return;
    }
    setCarregandoId(anexo.id);
    try {
      const resposta = await fetch(hrefDe(anexo.id));
      if (!resposta.ok) {
        const json = (await resposta.json().catch(() => null)) as { message?: string } | null;
        throw new Error(json?.message ?? "Não foi possível abrir o anexo.");
      }
      const bytes = await resposta.arrayBuffer();
      if (tipo === "pdf") {
        setAberto({ tipo, anexo, dados: bytes });
      } else {
        const texto = decodificarTexto(bytes);
        setAberto({ tipo, anexo, texto: texto.slice(0, LIMITE_TEXTO), cortado: texto.length > LIMITE_TEXTO });
      }
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível abrir o anexo.");
    } finally {
      setCarregandoId(null);
    }
  }

  function baixar(anexo: ChamadoAnexo) {
    /* A rota responde como "attachment": navegar até ela baixa sem sair da página. */
    window.location.assign(hrefDe(anexo.id));
  }

  return (
    <>
      <div className={styles.mensagemAnexos}>
        {anexos.map((anexo) => {
          const tipo = visualizacaoDe(anexo);
          if (!tipo) {
            return (
              <a key={anexo.id} className={styles.anexoChip} href={hrefDe(anexo.id)} title="Baixar o arquivo">
                <Paperclip size={13} />
                {anexo.nomeArquivo}
              </a>
            );
          }
          const carregando = carregandoId === anexo.id;
          return (
            <span key={anexo.id} className={styles.anexoGrupo}>
              <button
                type="button"
                className={`${styles.anexoChip} ${styles.anexoChipVer}`}
                title="Visualizar"
                disabled={carregando}
                onClick={() => void visualizar(anexo, tipo)}
              >
                {carregando ? <Loader2 size={13} className={styles.anexoGirando} /> : <Eye size={13} />}
                {anexo.nomeArquivo}
              </button>
              <a
                className={`${styles.anexoChip} ${styles.anexoChipBaixar}`}
                href={hrefDe(anexo.id)}
                title={`Baixar ${anexo.nomeArquivo}`}
                aria-label={`Baixar ${anexo.nomeArquivo}`}
              >
                <Download size={13} />
              </a>
            </span>
          );
        })}
      </div>

      {erro && <Alert variant="danger">{erro}</Alert>}

      {aberto && aberto.tipo !== "pdf" && (
        <Modal
          open
          size="large"
          title={nomeQuebravel(aberto.anexo.nomeArquivo)}
          description={formatarTamanho(aberto.anexo.tamanhoBytes)}
          onClose={() => setAberto(null)}
          footer={
            /* Num contêiner: no celular o rodapé do Modal estica cada filho a 100% e os dois botões soltos não cabem. */
            <div className={styles.anexoRodape}>
              <Button variant="secondary" onClick={() => setAberto(null)}>
                Fechar
              </Button>
              <Button onClick={() => baixar(aberto.anexo)}>
                <Download size={16} />
                Baixar
              </Button>
            </div>
          }
        >
          {aberto.tipo === "imagem" ? (
            <div className={styles.anexoImagemArea}>
              {/* eslint-disable-next-line @next/next/no-img-element -- anexo privado servido pela API, sem otimização do next/image */}
              <img src={hrefDe(aberto.anexo.id)} alt={aberto.anexo.nomeArquivo} className={styles.anexoImagem} />
            </div>
          ) : (
            <>
              {aberto.cortado && (
                <Alert variant="info">Arquivo grande: mostrando só o começo. Baixe para ver inteiro.</Alert>
              )}
              <pre className={styles.anexoTexto}>{aberto.texto}</pre>
            </>
          )}
        </Modal>
      )}

      {aberto?.tipo === "pdf" && (
        <PdfViewerKiosk data={aberto.dados} itemCodigo={aberto.anexo.nomeArquivo} onFechar={() => setAberto(null)} />
      )}
    </>
  );
}
