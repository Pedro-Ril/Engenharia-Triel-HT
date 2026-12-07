"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Box, CheckCircle2, Hourglass, Play, RefreshCw, Search, ScanSearch } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Pagination } from "@/components/ui/Pagination";
import { Stack } from "@/components/ui/Stack";
import { StatCard } from "@/components/ui/StatCard";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { enviarAcao, listarLinkable } from "../services/plugins3dx.service";
import type {
  Ambiente3dx,
  PaginaLinkable3dx,
  PendenciaLinkable3dx,
  ResumoLinkable3dx,
  SituacaoLinkable3dx,
} from "../types/plugins3dx.types";
import { SITUACOES_LINKABLE_3DX } from "../types/plugins3dx.types";
import { AMBIENTE, formatarDataHora, formatarDataHoraCurta, formatarDuracao, MODO, SITUACAO_LINKABLE } from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";

interface Linkable3dxProps {
  ambiente: Ambiente3dx | null;
  onFeedback: FeedbackHandler;
  /* abre a aba Ações da página do plugin (varredura manual e gerar por nome ficam lá) */
  onIrParaAcoes: () => void;
}

const OPCOES_SITUACAO = [
  { value: "", label: "Todas as situações" },
  ...SITUACOES_LINKABLE_3DX.map((valor) => ({ value: valor, label: SITUACAO_LINKABLE[valor].label })),
];

/* Soma os ambientes visíveis (filtro "Ambos" = os dois). */
function somar(resumo: ResumoLinkable3dx[], campo: (r: ResumoLinkable3dx) => number): number {
  return resumo.reduce((total, r) => total + campo(r), 0);
}

/*
 * Visualização 3D (plugin linkable-refresh): famílias CAD do SOLIDWORKS sem linkable (o que o 3D na web abre) ou com
 * ele desatualizado, o que já foi pedido ao conversor e o que falhou. O plugin mantém a lista; aqui só se lê e se pede
 * a geração de uma família (ação manual "gerar", que passa pelo ConfirmDialog e entra na fila dos plugins).
 */
export function Linkable3dx({ ambiente, onFeedback, onIrParaAcoes }: Linkable3dxProps) {
  const [situacao, setSituacao] = useState("");
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState<PaginaLinkable3dx | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [recarregar, setRecarregar] = useState(0);
  const [gerar, setGerar] = useState<PendenciaLinkable3dx | null>(null);
  const [enviando, setEnviando] = useState(false);
  /* Trocar o ambiente no topo do painel volta para a página 1 (ajuste durante o render, sem efeito). */
  const [ambienteAnterior, setAmbienteAnterior] = useState(ambiente);
  if (ambiente !== ambienteAnterior) {
    setAmbienteAnterior(ambiente);
    setPagina(1);
  }

  /* Busca com debounce de 400 ms (estado digitado separado do aplicado). */
  useEffect(() => {
    const timer = setTimeout(() => {
      setBusca(buscaDigitada.trim());
      setPagina(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  useEffect(() => {
    let cancelado = false;
    listarLinkable({
      ambiente,
      situacao: (situacao || null) as SituacaoLinkable3dx | null,
      busca: busca || null,
      pagina,
    }).then((resposta) => {
      if (cancelado) return;
      setResultado(resposta.ok && resposta.data ? resposta.data : null);
      setErro(resposta.ok ? null : (resposta.message ?? "Não foi possível carregar."));
      setCarregando(false);
    });
    return () => {
      cancelado = true;
    };
  }, [ambiente, situacao, busca, pagina, recarregar]);

  async function confirmarGerar() {
    if (!gerar) return;
    setEnviando(true);
    const resposta = await enviarAcao({
      ambiente: gerar.ambiente,
      plugin: "linkable-refresh",
      acao: "gerar",
      nome: gerar.familiaNome,
    });
    setEnviando(false);
    setGerar(null);
    if (resposta.ok) {
      onFeedback("success", "Enviado", resposta.message ?? "");
      setRecarregar((v) => v + 1);
    } else {
      onFeedback("danger", "Não foi possível enviar", resposta.message ?? "");
    }
  }

  if (carregando) return <Loader label="Carregando a visualização 3D..." />;

  const resumo = resultado?.resumo ?? [];
  const totalPaginas = resultado ? Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina)) : 1;
  const parado = somar(resumo, (r) => r.conversorParado);
  const simulando = resumo.length > 0 && resumo.every((r) => r.modo === "SIMULACAO");

  return (
    <Stack gap={20}>
      <Card
        title="Situação do linkable"
        description="Peças SOLIDWORKS (última versão) sem o linkable que o 3D na web abre, ou com ele desatualizado depois de um novo salvamento. O plugin confere a cada busca, pede a geração ao conversor (SLDSRV) aos poucos, uma família CAD por vez, e confere o resultado."
        actions={
          <Stack direction="row" gap={8} wrap>
            <Button variant="secondary" onClick={onIrParaAcoes}>
              <ScanSearch size={15} />
              Varredura
            </Button>
            <Button variant="secondary" onClick={() => setRecarregar((v) => v + 1)}>
              <RefreshCw size={15} />
              Atualizar
            </Button>
          </Stack>
        }
      >
        {erro ? (
          <EmptyState icon={<Box size={26} />} title="Não foi possível carregar" description={erro} />
        ) : (
          <Stack gap={16}>
            <div className={styles.estatisticas}>
              <StatCard
                label="Sem linkable"
                value={somar(resumo, (r) => r.sem)}
                description="famílias na lista"
                variant={somar(resumo, (r) => r.sem) > 0 ? "warning" : "neutral"}
                icon={<Box size={18} />}
              />
              <StatCard
                label="Desatualizadas"
                value={somar(resumo, (r) => r.defasados)}
                description="salvas de novo depois do linkable"
                variant={somar(resumo, (r) => r.defasados) > 0 ? "warning" : "neutral"}
                icon={<RefreshCw size={18} />}
              />
              <StatCard
                label="No conversor"
                value={somar(resumo, (r) => r.naFila)}
                description={
                  simulando
                    ? `${somar(resumo, (r) => r.simulados7d)} seriam pedidas em 7 dias (Simulação)`
                    : `${somar(resumo, (r) => r.jobsCriados7d)} job(s) criado(s) em 7 dias`
                }
                icon={<Hourglass size={18} />}
              />
              <StatCard
                label="Conferidas 7 dias"
                value={somar(resumo, (r) => r.confirmados7d)}
                description="linkable gerado e em dia"
                variant="success"
                icon={<CheckCircle2 size={18} />}
              />
              <StatCard
                label="Com falha"
                value={somar(resumo, (r) => r.falhas)}
                description={`${somar(resumo, (r) => r.falhas7d)} falha(s) em 7 dias`}
                variant={somar(resumo, (r) => r.falhas) > 0 ? "danger" : "neutral"}
                icon={<AlertTriangle size={18} />}
              />
            </div>

            {resumo.map((r) => (
              <div key={r.ambiente} className={styles.linhaRitmo}>
                <span className={styles[`ponto_${r.ambiente}`]} aria-hidden="true" />
                <span>
                  <strong>{AMBIENTE[r.ambiente].label}</strong> ({r.modo ? MODO[r.modo].label : "sem configuração"})
                  {r.censo
                    ? `: última varredura completa em ${formatarDataHoraCurta(r.censo.em)} (${formatarDuracao(r.censo.duracaoMs)}): ${r.censo.total} peça(s), ${r.censo.semLinkable} sem linkable, ${r.censo.defasados} desatualizada(s), ${r.censo.familias} família(s) pendente(s).`
                    : ": nenhuma varredura completa ainda (roda de madrugada ou pela aba Ações)."}
                </span>
              </div>
            ))}

            {parado > 0 && (
              <div className={styles.linhaRitmo}>
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  {parado} job(s) não foram pegos pelo conversor no prazo: conferir se a SLDSRV está ligada e atendendo
                  jobs de saída derivada.
                </span>
              </div>
            )}
          </Stack>
        )}
      </Card>

      {!erro && (
        <Card title="Pendências" description="Uma linha por família CAD (todas as configurações vão no mesmo job).">
          <Stack gap={16}>
            <div className={styles.filtros}>
              <div className={styles.filtroBusca}>
                <Field label="Buscar">
                  <Input
                    value={buscaDigitada}
                    placeholder="Família (xcadmodel-...), título ou job"
                    onChange={(e) => setBuscaDigitada(e.target.value)}
                  />
                </Field>
              </div>
              <div className={styles.filtroCampo}>
                <Field label="Situação">
                  <Dropdown
                    value={situacao}
                    options={OPCOES_SITUACAO}
                    onValueChange={(valor) => {
                      setSituacao(valor);
                      setPagina(1);
                    }}
                  />
                </Field>
              </div>
            </div>

            {!resultado || resultado.pendencias.length === 0 ? (
              <EmptyState
                icon={busca || situacao ? <Search size={26} /> : <CheckCircle2 size={26} />}
                title="Nenhuma pendência"
                description={
                  busca || situacao
                    ? "Nada com esse filtro."
                    : "As famílias sem linkable ou desatualizadas aparecem aqui depois da busca do plugin."
                }
              />
            ) : (
              <Stack gap={16}>
                <Table minWidth={980}>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Família</TableHeaderCell>
                      <TableHeaderCell>Situação</TableHeaderCell>
                      <TableHeaderCell>Desde</TableHeaderCell>
                      <TableHeaderCell align="right">Tentativas</TableHeaderCell>
                      <TableHeaderCell>Último job</TableHeaderCell>
                      <TableHeaderCell align="center">Ações</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {resultado.pendencias.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className={styles.celulaObjeto}>
                            <span className={styles.nomeObjeto}>
                              {p.titulo || p.familiaNome}
                              {p.revisao ? ` ${p.revisao}` : ""}
                            </span>
                            <span className={styles.textoSecundario}>
                              <span className={styles.mono}>{p.familiaNome}</span> · {p.configuracoes} configuração(ões)
                              {ambiente === null && ` · ${AMBIENTE[p.ambiente].label}`}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell style={{ whiteSpace: "nowrap" }}>
                          <span title={SITUACAO_LINKABLE[p.situacao].descricao}>
                            <Badge variant={SITUACAO_LINKABLE[p.situacao].variante}>
                              {SITUACAO_LINKABLE[p.situacao].label}
                            </Badge>
                          </span>
                        </TableCell>
                        <TableCell style={{ whiteSpace: "nowrap" }}>{formatarDataHora(p.detectadoEm)}</TableCell>
                        <TableCell align="right">{p.tentativas}</TableCell>
                        <TableCell>
                          {p.ultimoJob ? (
                            <div className={styles.celulaObjeto}>
                              <span className={styles.mono}>{p.ultimoJob}</span>
                              <span className={styles.textoSecundario}>
                                {p.ultimoJobStatus ?? "—"}
                                {p.ultimoJobEm && ` · ${formatarDataHoraCurta(p.ultimoJobEm)}`}
                              </span>
                              {p.ultimoErro && (
                                <span className={styles.noErro} title={p.ultimoErro}>
                                  {p.ultimoErro}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className={styles.textoSecundario}>ainda não pedido</span>
                          )}
                        </TableCell>
                        <TableCell align="center">
                          <IconButton
                            icon={<Play size={15} />}
                            label="Gerar o linkable desta família"
                            size="small"
                            disabled={p.situacao === "na_fila"}
                            onClick={() => setGerar(p)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {totalPaginas > 1 && <Pagination page={pagina} totalPages={totalPaginas} onPageChange={setPagina} />}
              </Stack>
            )}
          </Stack>
        </Card>
      )}

      <ConfirmDialog
        open={gerar !== null}
        title={gerar ? `Gerar linkable em ${AMBIENTE[gerar.ambiente].label}` : ""}
        variant={gerar?.ambiente === "PRODUCAO" ? "danger" : "warning"}
        message={
          gerar
            ? `Pedir ao conversor o linkable de ${gerar.titulo || gerar.familiaNome} (${gerar.familiaNome}, ${gerar.configuracoes} configuração(ões)). No modo Ativo, cria um job de saída derivada no 3DEXPERIENCE${gerar.ambiente === "PRODUCAO" ? " de produção" : ""}; em Simulação, só registra o que pediria.`
            : ""
        }
        confirmLabel="Enviar"
        loading={enviando}
        onConfirm={confirmarGerar}
        onClose={() => setGerar(null)}
      />
    </Stack>
  );
}
