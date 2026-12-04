"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, FileText, FolderOpen, Home, Search } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Stack } from "@/components/ui/Stack";
import { PdfViewerKiosk } from "@/modules/terminal-fabrica/components/PdfViewerKiosk";

import { buscarOrdensFabricacao, buscarPdfOrdemFabricacao } from "../services/ordemFabricacao.service";
import type { ArquivoOrdemFabricacao, OrdensDoTipo } from "../types/ordemFabricacao.types";
import styles from "./ConsultaOrdemFabricacao.module.css";

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function plural(quantidade: number, singular: string, plural: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : plural}`;
}

interface Consulta {
  numero: string;
  grupos: OrdensDoTipo[];
}

/*
 * Consulta Ordem de Fabricação: o número do equipamento -> as planilhas
 * com esse número em todos os tipos de produto, agrupadas por tipo, para a
 * pessoa escolher (o mesmo número existe em linhas diferentes: o 1113 é um
 * equipamento em Bases e outro em Carroceria Aves). Uma planilha só no
 * total abre direto. O PDF sai no mesmo visualizador da Consulta 2D / 3D,
 * gerado no servidor a cada abertura (~2 s), sempre da planilha atual.
 */
export function ConsultaOrdemFabricacaoPage({ totalTipos }: { totalTipos: number }) {
  const [numero, setNumero] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [consulta, setConsulta] = useState<Consulta | null>(null);

  /* Planilha cujo PDF está sendo gerado agora ("tipo|arquivo"), e o PDF aberto. */
  const [gerando, setGerando] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ dados: ArrayBuffer; nome: string } | null>(null);

  /*
   * Cursor já no campo do número -- só com mouse: no celular o foco abriria
   * o teclado por cima da tela antes de a pessoa tocar. (autoFocus não
   * funciona aqui: o campo vem renderizado do servidor.)
   */
  const campoRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) campoRef.current?.focus();
  }, []);

  async function abrirPdf(tipoId: string, arquivo: ArquivoOrdemFabricacao) {
    setErro(null);
    setGerando(`${tipoId}|${arquivo.arquivo}`);

    try {
      const dados = await buscarPdfOrdemFabricacao(tipoId, arquivo.arquivo);
      setPdf({ dados, nome: arquivo.nome });
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível gerar o PDF da ordem.");
    } finally {
      setGerando(null);
    }
  }

  async function consultar() {
    const numeroLimpo = numero.trim();
    if (!numeroLimpo || buscando) return;

    setErro(null);
    setConsulta(null);
    setBuscando(true);

    try {
      const grupos = await buscarOrdensFabricacao(numeroLimpo);
      setConsulta({ numero: numeroLimpo, grupos });

      const unico = grupos.length === 1 && grupos[0].arquivos.length === 1;
      if (unico) void abrirPdf(grupos[0].tipoId, grupos[0].arquivos[0]);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível buscar a ordem de fabricação.");
    } finally {
      setBuscando(false);
    }
  }

  const semTipos = totalTipos === 0;
  const totalArquivos = consulta?.grupos.reduce((soma, g) => soma + g.arquivos.length, 0) ?? 0;

  return (
    <PageContainer>
      <PageHeader
        title="Consulta Ordem de Fabricação"
        description="A ordem de fabricação do equipamento, em PDF, direto da pasta de ordens do Administrativo."
      />

      <Breadcrumb
        items={[
          { label: "Início", href: "/", icon: <Home size={14} /> },
          { label: "Consulta Ordem de Fabricação", current: true, icon: <FileSpreadsheet size={14} /> },
        ]}
      />

      <Stack gap={20}>
        <Card>
          <Stack gap={16}>
            {semTipos && (
              <Alert variant="warning" title="Nenhum tipo de produto cadastrado">
                Peça ao TI para cadastrar os tipos de produto em Administração &gt; Configurações &gt; Ordem de
                Fabricação.
              </Alert>
            )}

            <div className={styles.linhaBusca}>
              <Field label="Nº do equipamento" htmlFor="consulta-of-numero" className={styles.campoNumero}>
                <Input
                  id="consulta-of-numero"
                  value={numero}
                  inputMode="numeric"
                  enterKeyHint="search"
                  autoComplete="off"
                  ref={campoRef}
                  placeholder="Ex.: 11509"
                  disabled={buscando || semTipos}
                  onChange={(event) => setNumero(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void consultar();
                  }}
                />
              </Field>

              <Button
                className={styles.botaoBusca}
                onClick={() => void consultar()}
                loading={buscando}
                disabled={!numero.trim() || semTipos}
              >
                <Search size={16} />
                Consultar
              </Button>
            </div>

            {erro && <Alert variant="danger">{erro}</Alert>}
          </Stack>
        </Card>

        {buscando && (
          <Card>
            <Loader label={`Procurando nos ${totalTipos} tipos de produto...`} />
          </Card>
        )}

        {consulta && consulta.grupos.length === 0 && (
          <Card>
            <EmptyState
              icon={<FolderOpen size={28} />}
              title={`Nenhuma ordem de fabricação nº ${consulta.numero}`}
              description="Nenhuma planilha com esse número em nenhum tipo de produto. Confira o número."
            />
          </Card>
        )}

        {consulta && consulta.grupos.length > 0 && (
          <>
            {totalArquivos > 1 && (
              <p className={styles.resumo}>
                Nº <strong>{consulta.numero}</strong>: {plural(totalArquivos, "planilha", "planilhas")} em{" "}
                {plural(consulta.grupos.length, "tipo de produto", "tipos de produto")}. Escolha qual abrir.
              </p>
            )}

            {consulta.grupos.map((grupo) => (
              <Card
                key={grupo.tipoId}
                title={grupo.tipoNome}
                description={
                  grupo.arquivos.length === 1
                    ? "1 planilha"
                    : `${grupo.arquivos.length} planilhas · a mais recente primeiro`
                }
              >
                <ul className={styles.lista}>
                  {grupo.arquivos.map((arquivo) => {
                    const chave = `${grupo.tipoId}|${arquivo.arquivo}`;
                    return (
                      <li key={chave} className={styles.item}>
                        <FileSpreadsheet size={20} className={styles.itemIcone} aria-hidden />
                        <div className={styles.itemTexto}>
                          <strong className={styles.itemNome}>{arquivo.nome}</strong>
                          <span className={styles.itemDetalhe}>
                            {arquivo.subpasta ? `${arquivo.subpasta} · ` : ""}
                            alterada em {formatarDataHora(arquivo.modificadoEm)}
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          className={styles.itemBotao}
                          onClick={() => void abrirPdf(grupo.tipoId, arquivo)}
                          loading={gerando === chave}
                          loadingLabel="Gerando PDF..."
                          disabled={gerando !== null}
                        >
                          <FileText size={16} />
                          Ver PDF
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            ))}
          </>
        )}
      </Stack>

      {pdf && (
        <PdfViewerKiosk
          data={pdf.dados}
          rotulo="Ordem de fabricação"
          itemCodigo={pdf.nome.replace(/\.[^.]+$/, "")}
          onFechar={() => setPdf(null)}
        />
      )}
    </PageContainer>
  );
}
