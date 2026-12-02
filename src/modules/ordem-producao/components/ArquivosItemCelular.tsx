"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Box, FileText, Loader2, X } from "lucide-react";

import terminal from "@/app/terminal-fabrica/terminal-fabrica.module.css";
import { Alert } from "@/components/ui/Alert";
import {
  buscarModelos3DPlay,
  montarUrl3D,
  type Modelo3DPlay,
} from "@/modules/cadastro-roteiro/services/threeDPlay.service";
import { PdfViewerKiosk } from "@/modules/terminal-fabrica/components/PdfViewerKiosk";
import { buscarPdfDetalhamentoItem, verificarPdfDisponivel } from "@/modules/terminal-fabrica/services/pdfKiosk.service";
import styles from "./ConsultaOrdemProducao.module.css";

const API_BASE = "/api/ordem-producao";
/* O mesmo corte do CSS da consulta (ConsultaOrdemProducao.module.css). */
const MEDIA_CELULAR = "(max-width: 720px)";

/*
 * 2D/3D da OP no celular, no mesmo formato da Consulta 2D / 3D (Terminal
 * de Fábrica): o desenho no visualizador do próprio
 * portal (o PDF em aba nova no celular é ruim -- baixa o arquivo ou abre
 * sem zoom decente) e o 3D numa aba do 3DEXPERIENCE (nunca em iframe: o
 * login dele entra em loop, ver TerminalFabrica.tsx), com o link de
 * "toque para abrir" se o navegador bloquear e a mesma lista quando há
 * mais de um modelo.
 *
 * Já confere em segundo plano se há desenho e modelo, como o terminal,
 * para o botão vir desabilitado em vez de falhar no toque. O ERP não
 * informa revisão: o 3D é o da revisão mais recente do código no 3DX.
 *
 * Quem usa: o pai monta com `key={codItem}`, então trocar de OP zera tudo.
 */
export function ArquivosItemCelular({ codItem }: { codItem: string }) {
  const [erro, setErro] = useState<string | null>(null);

  const [pdfDisponivel, setPdfDisponivel] = useState<boolean | null>(null);
  const [carregandoPdf, setCarregandoPdf] = useState(false);
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null);

  const [modelos3DCache, setModelos3DCache] = useState<Modelo3DPlay[] | null>(null);
  const [buscando3D, setBuscando3D] = useState(false);
  const [modelos3D, setModelos3D] = useState<Modelo3DPlay[]>([]);
  /* URL do 3D quando o navegador bloqueou a aba nova -- vira um link para tocar. */
  const [link3DBloqueado, setLink3DBloqueado] = useState<string | null>(null);

  useEffect(() => {
    /*
     * O bloco existe nas duas larguras (quem esconde é o CSS, sem risco de
     * a renderização do servidor divergir), mas só no celular ele aparece:
     * no desktop não vale gastar a busca na pasta de rede e no 3DX.
     */
    if (!window.matchMedia(MEDIA_CELULAR).matches) return;

    let ativo = true;

    verificarPdfDisponivel(codItem, API_BASE)
      .then((disponivel) => ativo && setPdfDisponivel(disponivel))
      .catch(() => ativo && setPdfDisponivel(null));

    buscarModelos3DPlay({ codigoNormalizado: codItem })
      .then((modelos) => ativo && setModelos3DCache(modelos))
      .catch(() => ativo && setModelos3DCache(null));

    return () => {
      ativo = false;
    };
  }, [codItem]);

  async function handleVerPdf() {
    setErro(null);
    setCarregandoPdf(true);

    try {
      setPdf(await buscarPdfDetalhamentoItem(codItem, API_BASE));
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível abrir o PDF.");
    } finally {
      setCarregandoPdf(false);
    }
  }

  async function handleVer3D() {
    setErro(null);
    setLink3DBloqueado(null);

    /* A checagem em segundo plano já buscou -- reaproveita. */
    if (modelos3DCache !== null) {
      abrirOuListarModelos3D(modelos3DCache);
      return;
    }

    setBuscando3D(true);
    setModelos3D([]);

    try {
      const resultados = await buscarModelos3DPlay({ codigoNormalizado: codItem });
      setModelos3DCache(resultados);
      abrirOuListarModelos3D(resultados);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível consultar o modelo 3D.");
    } finally {
      setBuscando3D(false);
    }
  }

  function abrirOuListarModelos3D(resultados: Modelo3DPlay[]) {
    if (resultados.length === 0) {
      setErro("Nenhum modelo 3D encontrado para este item.");
      return;
    }

    if (resultados.length === 1) {
      abrirModelo3D(resultados[0]);
      return;
    }

    setModelos3D(resultados);
  }

  function abrirModelo3D(modelo: Modelo3DPlay) {
    const url = montarUrl3D(modelo);
    setModelos3D([]);

    /*
     * Celular bloqueia aba aberta depois de uma espera assíncrona (tocou
     * antes da busca do 3D terminar). Em vez de não acontecer nada, vira
     * um link: o toque nele é um gesto direto, que o navegador deixa abrir.
     */
    if (!window.open(url, "_blank")) {
      setLink3DBloqueado(url);
    }
  }

  const semDesenho = pdfDisponivel === false;
  const sem3D = modelos3DCache?.length === 0;

  /*
   * Compactos, lado a lado: os cartões grandes do terminal (feitos para a
   * tela inteira ser só isso) empurravam o resto da OP para baixo. O
   * comportamento é o do terminal; só a aparência é desta tela.
   */
  return (
    <>
      <div className={styles.botoesArquivo}>
        <button
          type="button"
          className={styles.botaoArquivo}
          onClick={handleVerPdf}
          disabled={carregandoPdf || semDesenho}
          aria-label={semDesenho ? "Item sem desenho" : "Ver desenho (todas as folhas em PDF)"}
        >
          {carregandoPdf ? <Loader2 className={terminal.spin} size={18} /> : <FileText size={18} />}
          {carregandoPdf ? "Abrindo..." : semDesenho ? "Sem desenho" : "Desenho 2D"}
        </button>

        <button
          type="button"
          className={`${styles.botaoArquivo} ${styles.botaoArquivo3D}`}
          onClick={handleVer3D}
          disabled={buscando3D || sem3D}
          aria-label={sem3D ? "Item sem modelo 3D" : "Ver modelo 3D no 3DEXPERIENCE"}
        >
          {buscando3D ? <Loader2 className={terminal.spin} size={18} /> : <Box size={18} />}
          {buscando3D ? "Buscando..." : sem3D ? "Sem 3D" : "Modelo 3D"}
        </button>
      </div>

      {erro && (
        <Alert variant="warning" icon={<AlertCircle size={18} />}>
          {erro}
        </Alert>
      )}

      {link3DBloqueado && (
        <a className={terminal.link3D} href={link3DBloqueado} target="_blank" onClick={() => setLink3DBloqueado(null)}>
          <Box size={20} />
          Modelo 3D pronto — toque para abrir
        </a>
      )}

      {modelos3D.length > 0 && (
        <div className={terminal.overlay}>
          <div className={terminal.overlayBarra}>
            <span className={terminal.overlayTitulo}>{modelos3D.length} modelos encontrados — selecione um</span>
            <button type="button" className={terminal.overlayFecharBotao} onClick={() => setModelos3D([])}>
              <X size={20} />
              Fechar
            </button>
          </div>
          <div className={terminal.modeloLista}>
            {modelos3D.map((modelo) => (
              <div key={modelo.physicalId} className={terminal.modeloCard}>
                <div className={terminal.modeloInfo}>
                  <strong>{modelo.titulo || modelo.codigo}</strong>
                  <span>Revisão: {modelo.revisao || "-"}</span>
                </div>
                <button type="button" className={terminal.modeloAbrirBotao} onClick={() => abrirModelo3D(modelo)}>
                  Abrir
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {pdf && <PdfViewerKiosk data={pdf} itemCodigo={codItem} onFechar={() => setPdf(null)} />}
    </>
  );
}
