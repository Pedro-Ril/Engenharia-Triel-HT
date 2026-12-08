"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Lock,
  Package,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
  UserCog,
  UserRound,
  X,
} from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateInput } from "@/components/ui/DateInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { DropdownMenu, type DropdownMenuItem } from "@/components/ui/DropdownMenu";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { Textarea } from "@/components/ui/Textarea";
import { Field } from "@/components/ui/Field";
import { FileUpload } from "@/components/ui/FileUpload";
import { FormGrid } from "@/components/ui/FormGrid";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { RichTextEditor, RichTextViewer } from "@/components/ui/RichTextEditor";
import { Stack } from "@/components/ui/Stack";

import { AnexosMensagem } from "./AnexosMensagem";

import {
  aceitarChamado,
  adicionarUsuarioCopiaChamado,
  atualizarChamado,
  confirmarResolucaoChamado,
  enviarMensagemChamado,
  excluirChamado,
  fecharChamado,
  incluirAtendenteChamado,
  listarAtendentesDoSetor,
  marcarChamadoComoResolvido,
  reabrirChamado,
  removerAtendenteChamado,
  removerUsuarioCopiaChamado,
  transferirChamado,
} from "../services/chamados.service";
import type {
  Chamado,
  ChamadosAtendente,
  OpcoesDadosSemLogin,
  PrioridadeChamado,
  SetorChamado,
  UnidadeResumo,
  UsuarioCopiaChamado,
} from "../types/chamados.types";
import { LIMITE_TEXTO_MENSAGEM, mensagemVazia, useImagensColadas } from "../utils/mensagemFormatada";
import { PrioridadeBadge, PRIORIDADE_LABELS, StatusBadge } from "./ChamadoBadges";
import styles from "./Chamados.module.css";
import { ExportarChamadoAcoes } from "./ExportarChamadoAcoes";
import { formatarTempoRelativo } from "../utils/tempoRelativo";
import { PatrimonioErpInput } from "./PatrimonioErpInput";
import { PausaChamadoModal } from "./PausaChamadoModal";
import { PreencherDadosSolicitanteModal } from "./PreencherDadosSolicitanteModal";
import { TrocarSolicitanteModal } from "./TrocarSolicitanteModal";
import { UsuarioAutocomplete } from "./UsuarioAutocomplete";

interface ChamadoDetalhePageProps {
  chamado: Chamado;
  nomeConfirmado: string | null;
  atendentesDoSetor: ChamadosAtendente[];
  setoresParaTransferir: SetorChamado[];
  /* Unidades ativas da empresa do chamado -- só vem preenchido para o atendente, que pode corrigir a unidade. */
  unidadesDisponiveis: UnidadeResumo[];
  /* Só para o atendente, em chamado aberto sem login: listas para preencher empresa/unidade/departamento. */
  opcoesDadosSemLogin: OpcoesDadosSemLogin | null;
  /* false quando o acesso só foi liberado por o chamado ser público (visitante sem sessão/dono/atendente) — esconde ações e resposta. */
  podeResponder: boolean;
  ehAdministrador: boolean;
  /* Responsável pelo chamado ou administrador -- inclui/remove atendentes adicionais. */
  podeGerenciarAtendentes: boolean;
  copiaAtual: UsuarioCopiaChamado[];
  temNotificacaoFalha: boolean;
  /* Reflete de onde a pessoa veio (Atender/Consultar/Meus chamados) -- montado em src/app/chamados/[numero]/page.tsx. */
  breadcrumbItems: BreadcrumbItem[];
}

function formatarData(valorIso: string): string {
  return new Date(valorIso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

/* "45 min", "3h 20min", "2d 4h". */
function formatarDuracao(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) {
    const resto = minutos % 60;
    return resto ? `${horas}h ${resto}min` : `${horas}h`;
  }
  const dias = Math.floor(horas / 24);
  const restoHoras = horas % 24;
  return restoHoras ? `${dias}d ${restoHoras}h` : `${dias}d`;
}

function anexoHref(anexoId: string, nomeConfirmado: string | null): string {
  return nomeConfirmado
    ? `/api/chamados/anexos/${anexoId}?nome=${encodeURIComponent(nomeConfirmado)}`
    : `/api/chamados/anexos/${anexoId}`;
}

/* Prints colados apontam para o anexo; quem consulta sem login precisa do "?nome=" também na imagem. */
function comNomeNasImagens(html: string, nomeConfirmado: string | null): string {
  if (!nomeConfirmado) return html;
  return html.replace(
    /src="\/api\/chamados\/anexos\/([0-9a-f-]{36})"/gi,
    (_, id: string) => `src="${anexoHref(id, nomeConfirmado).replace(/&/g, "&amp;")}"`
  );
}

/*
 * Nº de patrimônio editável pelo atendente: digitar ou escolher na lista do
 * ERP só muda o campo; grava no botão "Salvar" (ou Enter), e Esc desfaz.
 * Cada troca vira uma linha no histórico do chamado.
 */
function CampoPatrimonio({
  valorSalvo,
  descricaoSalva,
  empresa,
  disabled,
  onSalvar,
  onBuscarDescricao,
}: {
  valorSalvo: string | null;
  descricaoSalva: string | null;
  /* Empresa do chamado: o bem é procurado no ERP dessa empresa. */
  empresa: string | null;
  disabled: boolean;
  onSalvar: (valor: string) => void;
  /* Busca de novo a descrição no ERP (chamado antigo ou ERP fora do ar quando o patrimônio foi informado). */
  onBuscarDescricao: () => void;
}) {
  const [valor, setValor] = useState(valorSalvo ?? "");
  const mudou = valor.trim() !== (valorSalvo ?? "");

  function salvar() {
    if (!mudou || disabled) return;
    onSalvar(valor.trim());
  }

  return (
    <FormGrid columns={2}>
      <Field
        label="Nº de patrimônio"
        htmlFor="chamado-patrimonio"
        hint={
          mudou
            ? "alteração ainda não salva — clique em Salvar (Esc desfaz)"
            : "a etiqueta do equipamento — digite ou busque pela descrição no ERP; a alteração fica no histórico"
        }
      >
        <div className={`${styles.campoComBotao} ${styles.campoComBotaoTopo}`}>
          <PatrimonioErpInput
            id="chamado-patrimonio"
            valor={valor}
            onValorChange={setValor}
            empresa={empresa}
            buscarNoErp
            placeholder="Não informado"
            disabled={disabled}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                salvar();
              }
              if (event.key === "Escape") {
                setValor(valorSalvo ?? "");
              }
            }}
          />
          <Button variant={mudou ? "primary" : "secondary"} disabled={disabled || !mudou} onClick={salvar}>
            <Save size={16} />
            Salvar
          </Button>
        </div>
      </Field>

      <Field
        label="Descrição do bem"
        htmlFor="chamado-patrimonio-descricao"
        hint={
          !valorSalvo
            ? "a descrição completa do ERP, preenchida ao salvar o patrimônio"
            : descricaoSalva
              ? "descrição completa do bem no ERP"
              : "não veio do ERP — o bem não foi achado entre os ativos ou o ERP estava fora do ar"
        }
      >
        <div className={`${styles.campoComBotao} ${styles.campoComBotaoTopo}`}>
          <Textarea
            id="chamado-patrimonio-descricao"
            value={descricaoSalva ?? ""}
            placeholder={valorSalvo ? "Sem descrição do ERP" : "—"}
            rows={2}
            disabled
            readOnly
          />
          {valorSalvo && !descricaoSalva && (
            <Button variant="secondary" disabled={disabled} onClick={onBuscarDescricao}>
              <RefreshCw size={16} />
              Buscar no ERP
            </Button>
          )}
        </div>
      </Field>
    </FormGrid>
  );
}

/*
 * Atendentes adicionais: chips com quem já está no chamado e, para quem pode
 * mexer, uma seleção múltipla que só grava no "Salvar atendentes".
 */
function CampoAtendentesAdicionais({
  salvos,
  opcoes,
  podeEditar,
  salvando,
  erro,
  onSalvar,
}: {
  salvos: { usuarioId: string; nome: string; email: string | null }[];
  opcoes: { value: string; label: string }[];
  podeEditar: boolean;
  salvando: boolean;
  erro: string | null;
  onSalvar: (selecionados: string[]) => void;
}) {
  /* Mesmo valor (e grafia) das opções, para o MultiSelect marcar certo. */
  const [selecionados, setSelecionados] = useState(() =>
    salvos.map(
      (pessoa) =>
        opcoes.find((opcao) => opcao.value.toLowerCase() === pessoa.usuarioId.toLowerCase())?.value ?? pessoa.usuarioId
    )
  );

  const salvosSet = new Set(salvos.map((pessoa) => pessoa.usuarioId.toLowerCase()));
  const mudou =
    selecionados.length !== salvos.length || selecionados.some((id) => !salvosSet.has(id.toLowerCase()));

  return (
    <Stack gap={10}>
      {salvos.length > 0 ? (
        <div className={styles.copiaLista}>
          {salvos.map((pessoa) => (
            <span key={pessoa.usuarioId} className={styles.copiaChip} title={pessoa.email ?? undefined}>
              {pessoa.nome}
            </span>
          ))}
        </div>
      ) : (
        !podeEditar && <span className={styles.textoSemValor}>Nenhum</span>
      )}

      {podeEditar && (
        <div className={styles.campoComBotao}>
          <MultiSelect
            value={selecionados}
            options={opcoes}
            onValueChange={setSelecionados}
            placeholder={opcoes.length > 0 ? "Escolha os atendentes" : "Nenhum outro atendente no setor"}
            resumoMultiplos={(quantidade) => `${quantidade} atendentes`}
            disabled={salvando || opcoes.length === 0}
            aria-label="Atendentes adicionais"
          />
          <Button
            variant={mudou ? "primary" : "secondary"}
            disabled={salvando || !mudou}
            loading={salvando}
            onClick={() => onSalvar(selecionados)}
          >
            <Save size={16} />
            Salvar atendentes
          </Button>
        </div>
      )}

      {erro && <Alert variant="danger">{erro}</Alert>}
    </Stack>
  );
}

const OPCOES_PRIORIDADE =(Object.keys(PRIORIDADE_LABELS) as PrioridadeChamado[]).map(
  (prioridade) => ({ value: prioridade, label: PRIORIDADE_LABELS[prioridade].label })
);

export function ChamadoDetalhePage({
  chamado,
  nomeConfirmado,
  atendentesDoSetor,
  setoresParaTransferir,
  unidadesDisponiveis,
  opcoesDadosSemLogin,
  podeResponder,
  ehAdministrador,
  podeGerenciarAtendentes,
  copiaAtual,
  temNotificacaoFalha,
  breadcrumbItems,
}: ChamadoDetalhePageProps) {
  const router = useRouter();

  const [texto, setTexto] = useState("");
  const [textoVisivel, setTextoVisivel] = useState("");
  const imagensColadas = useImagensColadas();
  const [anexos, setAnexos] = useState<File[]>([]);
  const [interno, setInterno] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvandoControle, setSalvandoControle] = useState(false);
  const [executandoAcao, setExecutandoAcao] = useState<string | null>(null);
  const [copia, setCopia] = useState(copiaAtual);
  const [salvandoCopia, setSalvandoCopia] = useState(false);
  const [erroCopia, setErroCopia] = useState<string | null>(null);
  const [confirmandoReabrir, setConfirmandoReabrir] = useState(false);
  const [confirmandoExcluir, setConfirmandoExcluir] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [trocandoSolicitante, setTrocandoSolicitante] = useState(false);
  const [preenchendoDados, setPreenchendoDados] = useState(false);
  const [modalPausa, setModalPausa] = useState<"pausar" | "retomar" | null>(null);
  const [salvandoAtendentes, setSalvandoAtendentes] = useState(false);
  /* Celular: "Dados do chamado" começa recolhido (no computador fica sempre aberto). */
  const [dadosAbertosCelular, setDadosAbertosCelular] = useState(false);
  const [erroAtendentes, setErroAtendentes] = useState<string | null>(null);

  const [transferenciaAberta, setTransferenciaAberta] = useState(false);
  const [novoSetorId, setNovoSetorId] = useState("");
  const [novoAtendenteId, setNovoAtendenteId] = useState("");
  const [atendentesParaTransferir, setAtendentesParaTransferir] =
    useState<ChamadosAtendente[]>(atendentesDoSetor);
  const [carregandoAtendentesTransferir, setCarregandoAtendentesTransferir] = useState(false);
  const [transferindo, setTransferindo] = useState(false);
  const [erroTransferencia, setErroTransferencia] = useState<string | null>(null);

  function abrirTransferencia() {
    setNovoSetorId(chamado.setorId);
    setNovoAtendenteId(chamado.atendenteUsuarioId ?? "");
    setAtendentesParaTransferir(atendentesDoSetor);
    setErroTransferencia(null);
    setTransferenciaAberta(true);
  }

  async function handleTrocarSetorTransferencia(setorId: string) {
    setNovoSetorId(setorId);
    setNovoAtendenteId("");

    if (setorId === chamado.setorId) {
      setAtendentesParaTransferir(atendentesDoSetor);
      return;
    }

    setCarregandoAtendentesTransferir(true);

    try {
      const atendentes = await listarAtendentesDoSetor(setorId);
      setAtendentesParaTransferir(atendentes);
    } finally {
      setCarregandoAtendentesTransferir(false);
    }
  }

  async function handleConfirmarTransferencia() {
    setErroTransferencia(null);
    setTransferindo(true);

    try {
      const resultado = await transferirChamado(chamado.numero, {
        setorId: novoSetorId,
        atendenteUsuarioId: novoAtendenteId || null,
      });

      if (resultado.ok) {
        setTransferenciaAberta(false);
        router.refresh();
      } else {
        setErroTransferencia(resultado.message ?? "Não foi possível transferir o chamado.");
      }
    } finally {
      setTransferindo(false);
    }
  }

  async function handleEnviarMensagem() {
    if (mensagemVazia(texto, textoVisivel)) {
      setErro("Escreva uma mensagem.");
      return;
    }

    if (textoVisivel.trim().length > LIMITE_TEXTO_MENSAGEM) {
      setErro(`A mensagem passou de ${LIMITE_TEXTO_MENSAGEM} caracteres.`);
      return;
    }

    setErro(null);
    setEnviando(true);

    try {
      const formData = new FormData();
      imagensColadas.anexarAoFormulario(formData, "texto", texto);
      if (interno) formData.append("interno", "true");
      if (nomeConfirmado) formData.append("nome", nomeConfirmado);
      for (const arquivo of anexos) formData.append("anexos", arquivo);

      const resultado = await enviarMensagemChamado(chamado.numero, formData);

      if (resultado.ok) {
        setTexto("");
        setTextoVisivel("");
        imagensColadas.limpar();
        setAnexos([]);
        setInterno(false);
        router.refresh();
      } else {
        setErro(resultado.message ?? "Não foi possível enviar a mensagem.");
      }
    } finally {
      setEnviando(false);
    }
  }

  async function handleAtualizar(
    campo:
      | "prioridade"
      | "atendenteUsuarioId"
      | "publico"
      | "dataPrevistaConclusao"
      | "unidadeId"
      | "patrimonio"
      | "atualizarDescricaoPatrimonio",
    valor: string | boolean
  ) {
    setErro(null);
    setSalvandoControle(true);

    try {
      const dados =
        campo === "prioridade"
          ? { prioridade: valor as PrioridadeChamado }
          : campo === "atendenteUsuarioId"
            ? { atendenteUsuarioId: (valor as string) || null }
            : campo === "dataPrevistaConclusao"
              ? { dataPrevistaConclusao: (valor as string) || null }
              : campo === "unidadeId"
                ? { unidadeId: valor as string }
                : campo === "patrimonio"
                  ? { patrimonio: (valor as string) || null }
                  : campo === "atualizarDescricaoPatrimonio"
                    ? { atualizarDescricaoPatrimonio: true }
                    : { publico: valor as boolean };

      const resultado = await atualizarChamado(chamado.numero, dados);

      if (resultado.ok) {
        router.refresh();
      } else {
        setErro(resultado.message ?? "Não foi possível salvar a alteração.");
      }
    } catch {
      setErro("Não foi possível salvar a alteração. Tente novamente.");
    } finally {
      setSalvandoControle(false);
    }
  }

  async function handleAdicionarCopia(usuario: { id: string; nomeExibicao: string; email: string | null }) {
    setErroCopia(null);
    setSalvandoCopia(true);

    try {
      const resultado = await adicionarUsuarioCopiaChamado(chamado.numero, usuario.id);

      if (resultado.ok && resultado.data) {
        setCopia(resultado.data);
      } else {
        setErroCopia(resultado.message ?? "Não foi possível adicionar este usuário em cópia.");
      }
    } finally {
      setSalvandoCopia(false);
    }
  }

  async function handleRemoverCopia(usuarioId: string) {
    setErroCopia(null);
    setSalvandoCopia(true);

    try {
      const resultado = await removerUsuarioCopiaChamado(chamado.numero, usuarioId);

      if (resultado.ok) {
        setCopia((atual) => atual.filter((item) => item.usuarioId !== usuarioId));
      } else {
        setErroCopia(resultado.message ?? "Não foi possível remover este usuário da cópia.");
      }
    } finally {
      setSalvandoCopia(false);
    }
  }

  async function executarAcao(
    chave: string,
    acao: (numero: number, nome?: string | null) => ReturnType<typeof aceitarChamado>
  ) {
    setErro(null);
    setExecutandoAcao(chave);

    try {
      const resultado = await acao(chamado.numero, nomeConfirmado);

      if (resultado.ok) {
        router.refresh();
      } else {
        setErro(resultado.message ?? "Não foi possível concluir a ação.");
      }
    } finally {
      setExecutandoAcao(null);
    }
  }

  /*
   * Grava a seleção de atendentes adicionais: inclui os novos (cada um recebe
   * o e-mail de inclusão) e tira os desmarcados, um de cada vez. Mesmo com
   * falha no meio, recarrega -- a tela mostra o que de fato ficou gravado.
   */
  async function handleSalvarAtendentes(selecionados: string[]) {
    const atuais = chamado.atendentesAdicionais.map((pessoa) => pessoa.usuarioId);
    const atuaisSet = new Set(atuais.map((id) => id.toLowerCase()));
    const selecionadosSet = new Set(selecionados.map((id) => id.toLowerCase()));
    const incluir = selecionados.filter((id) => !atuaisSet.has(id.toLowerCase()));
    const remover = atuais.filter((id) => !selecionadosSet.has(id.toLowerCase()));

    setErroAtendentes(null);
    setSalvandoAtendentes(true);

    try {
      for (const usuarioId of incluir) {
        const resultado = await incluirAtendenteChamado(chamado.numero, usuarioId);
        if (!resultado.ok) throw new Error(resultado.message ?? "Não foi possível incluir o atendente.");
      }

      for (const usuarioId of remover) {
        const resultado = await removerAtendenteChamado(chamado.numero, usuarioId);
        if (!resultado.ok) throw new Error(resultado.message ?? "Não foi possível remover o atendente.");
      }
    } catch (error) {
      setErroAtendentes(
        error instanceof Error && error.message
          ? error.message
          : "Não foi possível salvar os atendentes. Tente novamente."
      );
    } finally {
      setSalvandoAtendentes(false);
      router.refresh();
    }
  }

  async function handleExcluir() {
    setErro(null);
    setExcluindo(true);

    try {
      const resultado = await excluirChamado(chamado.numero);

      if (resultado.ok) {
        router.push("/chamados");
      } else {
        setErro(resultado.message ?? "Não foi possível excluir o chamado.");
        setConfirmandoExcluir(false);
      }
    } finally {
      setExcluindo(false);
    }
  }

  const podeAceitar =
    chamado.ehAtendente &&
    !chamado.atendenteUsuarioId &&
    (chamado.status === "aberto" || chamado.status === "em_andamento");

  const podeMarcarResolvido =
    chamado.ehAtendente && (chamado.status === "aberto" || chamado.status === "em_andamento");

  const aguardandoConfirmacao = chamado.status === "aguardando_confirmacao";

  const podeFechar = chamado.ehAtendente && chamado.status === "resolvido";

  const podeReabrir = ["aguardando_confirmacao", "resolvido", "fechado"].includes(chamado.status);

  const podeTransferir = chamado.ehAtendente && chamado.status !== "fechado";

  /* Atendentes adicionais: só depois de ter responsável, fora de chamado fechado. */
  const podeIncluirAtendentes =
    podeGerenciarAtendentes && Boolean(chamado.atendenteUsuarioId) && chamado.status !== "fechado";
  /* Opções: atendentes do setor menos o responsável, mais quem já é adicional (mesmo que tenha saído do setor). */
  const responsavelId = chamado.atendenteUsuarioId?.toLowerCase() ?? null;
  const opcoesAtendentesAdicionais = [
    ...atendentesDoSetor
      .filter((atendente) => atendente.usuarioId.toLowerCase() !== responsavelId)
      .map((atendente) => ({ value: atendente.usuarioId, label: atendente.usuarioNome })),
    ...chamado.atendentesAdicionais
      .filter(
        (pessoa) =>
          !atendentesDoSetor.some((atendente) => atendente.usuarioId.toLowerCase() === pessoa.usuarioId.toLowerCase())
      )
      .map((pessoa) => ({ value: pessoa.usuarioId, label: pessoa.nome })),
  ];

  /* Pausa: só atendente, a partir de aberto/em andamento; retoma de "pausado". */
  const podePausar = podeMarcarResolvido;
  const pausado = chamado.status === "pausado";
  const podeRetomar = chamado.ehAtendente && pausado;
  const pausaAtual = pausado ? chamado.pausas.find((pausa) => !pausa.retomadoEm) ?? null : null;
  const minutosPausadoTotal = chamado.pausas.reduce((soma, pausa) => soma + pausa.minutos, 0);

  /*
   * Botões de fluxo (aceitar, resolver, reabrir...) do card "Ações": mesma
   * regra de antes -- o card agora aparece sempre por causa do "Exportar".
   */
  const acoesDeFluxo = ehAdministrador || podeResponder;

  /*
   * Celular: as mesmas ações do card, divididas em principais (botão largo,
   * o próximo passo natural) e secundárias (menu "Mais ações"). Mesmas
   * regras de quando cada uma aparece que os botões do computador abaixo.
   */
  type AcaoCelular = {
    value: string;
    label: string;
    icon: ReactNode;
    onSelect: () => void;
    variante?: "primary" | "secondary";
    carregando?: boolean;
    danger?: boolean;
  };

  const acoesCelular: (AcaoCelular & { principal: boolean })[] = [];
  if (acoesDeFluxo && podeAceitar) {
    acoesCelular.push({ value: "aceitar", label: "Aceitar chamado", icon: <UserCheck size={16} />, principal: true, carregando: executandoAcao === "aceitar", onSelect: () => executarAcao("aceitar", aceitarChamado) });
  }
  if (acoesDeFluxo && podeRetomar) {
    acoesCelular.push({ value: "retomar", label: "Retomar chamado", icon: <PlayCircle size={16} />, principal: true, onSelect: () => setModalPausa("retomar") });
  }
  if (acoesDeFluxo && aguardandoConfirmacao) {
    acoesCelular.push({ value: "confirmar", label: "Confirmar resolução", icon: <CheckCircle2 size={16} />, principal: true, carregando: executandoAcao === "confirmar-resolucao", onSelect: () => executarAcao("confirmar-resolucao", confirmarResolucaoChamado) });
  }
  if (acoesDeFluxo && podeMarcarResolvido) {
    /* Já com atendente, resolver é o próximo passo; antes de aceitar, fica no menu. */
    acoesCelular.push({ value: "resolver", label: "Marcar como resolvido", icon: <CheckCircle2 size={16} />, principal: !podeAceitar, variante: "secondary", carregando: executandoAcao === "marcar-resolvido", onSelect: () => executarAcao("marcar-resolvido", marcarChamadoComoResolvido) });
  }
  if (acoesDeFluxo && podePausar) {
    acoesCelular.push({ value: "pausar", label: "Pausar chamado", icon: <PauseCircle size={16} />, principal: false, onSelect: () => setModalPausa("pausar") });
  }
  if (acoesDeFluxo && podeReabrir) {
    /* Aguardando confirmação, reabrir é a alternativa direta a confirmar. */
    acoesCelular.push({ value: "reabrir", label: "Reabrir chamado", icon: <RotateCcw size={16} />, principal: aguardandoConfirmacao, variante: "secondary", carregando: executandoAcao === "reabrir", onSelect: () => setConfirmandoReabrir(true) });
  }
  if (acoesDeFluxo && podeFechar) {
    acoesCelular.push({ value: "fechar", label: "Fechar chamado", icon: <Lock size={16} />, principal: true, variante: "secondary", carregando: executandoAcao === "fechar", onSelect: () => executarAcao("fechar", fecharChamado) });
  }
  if (acoesDeFluxo && podeTransferir) {
    acoesCelular.push({ value: "transferir", label: "Transferir chamado", icon: <ArrowRightLeft size={16} />, principal: false, onSelect: abrirTransferencia });
  }
  if (ehAdministrador) {
    acoesCelular.push({ value: "excluir", label: "Excluir chamado", icon: <Trash2 size={16} />, principal: false, danger: true, onSelect: () => setConfirmandoExcluir(true) });
  }

  const acoesPrincipaisCelular = acoesCelular.filter((acao) => acao.principal);
  const acoesSecundariasCelular: DropdownMenuItem[] = acoesCelular
    .filter((acao) => !acao.principal)
    .map((acao) => ({
      value: acao.value,
      label: acao.label,
      icon: acao.icon,
      danger: acao.danger,
      separatorBefore: acao.danger,
      onSelect: acao.onSelect,
    }));

  const transferenciaSemAlteracao =
    novoSetorId === chamado.setorId &&
    (novoAtendenteId || null) === chamado.atendenteUsuarioId;

  /*
   * Atendente não pode responder antes de aceitar o chamado (ver
   * POST .../mensagens) — mas isso não vale para quem é dono do
   * próprio chamado (ex: admin que abriu um chamado para si
   * mesmo): a pessoa sempre pode responder ao que ela mesma abriu,
   * mesmo sendo também atendente do setor.
   */
  const precisaAceitarAntes =
    chamado.ehAtendente && !chamado.ehDono && !chamado.atendenteUsuarioId;

  const descricaoCompletaCabecalho = `Nº ${chamado.numero} · ${chamado.setorNome}${
    chamado.categoriaNome ? ` · ${chamado.categoriaNome}` : ""
  }${chamado.empresa ? ` · ${chamado.empresaNome ?? chamado.empresa}` : ""}${
    chamado.unidade ? ` · ${chamado.unidade}` : ""
  }${
    chamado.patrimonio
      ? ` · Patrimônio ${chamado.patrimonio}${chamado.patrimonioDescricao ? ` (${chamado.patrimonioDescricao})` : ""}`
      : ""
  } · aberto por ${chamado.solicitanteNome}${
    chamado.criadoPorNome ? ` (registrado por ${chamado.criadoPorNome})` : ""
  } em ${formatarData(chamado.criadoEm)}`;

  return (
    <PageContainer>
      <PageHeader
        title={chamado.titulo}
        description={
          <>
            {/* Celular: só o essencial -- o resto está em "Dados do chamado". */}
            <span className={styles.somenteCelularInline}>
              Nº {chamado.numero} · {chamado.setorNome} · aberto por {chamado.solicitanteNome}{" "}
              <time dateTime={chamado.criadoEm} suppressHydrationWarning>
                {formatarTempoRelativo(chamado.criadoEm)}
              </time>
            </span>
            <span className={styles.somenteDesktopInline}>{descricaoCompletaCabecalho}</span>
          </>
        }
        actions={
          <Stack direction="row" gap={8}>
            <StatusBadge status={chamado.status} motivoPausa={chamado.motivoPausa} />
            <PrioridadeBadge prioridade={chamado.prioridade} />
          </Stack>
        }
      />
      <Breadcrumb items={breadcrumbItems} />

      {erro && <Alert variant="danger">{erro}</Alert>}

      {temNotificacaoFalha && (
        <Alert variant="warning" title="Falha ao notificar por e-mail">
          Uma ou mais notificações deste chamado não foram enviadas. Veja os detalhes em
          Administração → Chamados → Notificações de e-mail.
        </Alert>
      )}

      {aguardandoConfirmacao && (
        <Alert variant="warning" title="Aguardando confirmação">
          O atendente marcou este chamado como resolvido. Se o problema realmente foi
          resolvido, confirme abaixo — caso contrário, reabra o chamado.
        </Alert>
      )}

      {pausaAtual && (
        <Alert
          variant="info"
          title={pausaAtual.motivoPausaNome ? `Chamado pausado — ${pausaAtual.motivoPausaNome}` : "Chamado pausado"}
        >
          Pausado por {pausaAtual.pausadoPorNome} em {formatarData(pausaAtual.pausadoEm)} — o tempo do
          chamado não corre enquanto estiver pausado. Observação: {pausaAtual.motivo}
        </Alert>
      )}

      {/* Sempre aparece: "Exportar" vale para qualquer pessoa que vê o chamado. */}
      <Card title="Ações">
        {/*
          Celular: a ação principal do momento em botão largo; o resto num
          menu "Mais ações" (5 botões empilhados ocupavam a tela inteira).
        */}
        <div className={styles.somenteCelular}>
          <Stack gap={10}>
            {acoesPrincipaisCelular.map((acao) => (
              <Button
                key={acao.value}
                variant={acao.variante}
                onClick={acao.onSelect}
                loading={acao.carregando}
                className={styles.botaoLargo}
              >
                {acao.icon}
                {acao.label}
              </Button>
            ))}

            <Stack direction="row" gap={10}>
              {acoesSecundariasCelular.length > 0 && (
                <DropdownMenu
                  triggerText="Mais ações"
                  align="start"
                  items={acoesSecundariasCelular}
                />
              )}
              <ExportarChamadoAcoes numero={chamado.numero} chamado={chamado} aparencia="botoes" />
            </Stack>
          </Stack>
        </div>

        <div className={styles.somenteDesktop}>
          <Stack direction="row" gap={10} wrap>
            {acoesDeFluxo && podeAceitar && (
              <Button
                onClick={() => executarAcao("aceitar", aceitarChamado)}
                loading={executandoAcao === "aceitar"}
              >
                <UserCheck size={16} />
                Aceitar chamado
              </Button>
            )}

            {acoesDeFluxo && podeMarcarResolvido && (
              <Button
                variant="secondary"
                onClick={() => executarAcao("marcar-resolvido", marcarChamadoComoResolvido)}
                loading={executandoAcao === "marcar-resolvido"}
              >
                <CheckCircle2 size={16} />
                Marcar como resolvido
              </Button>
            )}

            {acoesDeFluxo && podePausar && (
              <Button variant="secondary" onClick={() => setModalPausa("pausar")}>
                <PauseCircle size={16} />
                Pausar chamado
              </Button>
            )}

            {acoesDeFluxo && podeRetomar && (
              <Button onClick={() => setModalPausa("retomar")}>
                <PlayCircle size={16} />
                Retomar chamado
              </Button>
            )}

            {acoesDeFluxo && aguardandoConfirmacao && (
              <Button
                onClick={() => executarAcao("confirmar-resolucao", confirmarResolucaoChamado)}
                loading={executandoAcao === "confirmar-resolucao"}
              >
                <CheckCircle2 size={16} />
                Confirmar resolução
              </Button>
            )}

            {acoesDeFluxo && podeReabrir && (
              <Button
                variant="secondary"
                onClick={() => setConfirmandoReabrir(true)}
                loading={executandoAcao === "reabrir"}
              >
                <RotateCcw size={16} />
                Reabrir chamado
              </Button>
            )}

            {acoesDeFluxo && podeFechar && (
              <Button
                variant="secondary"
                onClick={() => executarAcao("fechar", fecharChamado)}
                loading={executandoAcao === "fechar"}
              >
                Fechar chamado
              </Button>
            )}

            {acoesDeFluxo && podeTransferir && (
              <Button variant="secondary" onClick={abrirTransferencia}>
                <ArrowRightLeft size={16} />
                Transferir chamado
              </Button>
            )}

            <ExportarChamadoAcoes numero={chamado.numero} chamado={chamado} aparencia="botoes" />

            {ehAdministrador && (
              <Button variant="danger" onClick={() => setConfirmandoExcluir(true)}>
                <Trash2 size={16} />
                Excluir chamado
              </Button>
            )}
          </Stack>
        </div>
      </Card>

      {chamado.ehAtendente && (
        <Card
          title="Dados do chamado"
          allowOverflow
          className={styles.depoisDaConversaNoCelular}
          actions={
            /* Celular: o card vem recolhido -- a conversa é o que mais se usa lá. */
            <button
              type="button"
              className={styles.botaoRecolherCelular}
              aria-expanded={dadosAbertosCelular}
              onClick={() => setDadosAbertosCelular((atual) => !atual)}
            >
              {dadosAbertosCelular ? "Ocultar" : "Mostrar"}
              <ChevronDown size={16} style={{ transform: dadosAbertosCelular ? "rotate(180deg)" : undefined }} />
            </button>
          }
        >
          <Stack gap={18} className={dadosAbertosCelular ? undefined : styles.recolhidoNoCelular}>
            <section className={styles.dadosSecao}>
              <h3 className={styles.dadosSecaoTitulo}>
                <ClipboardList size={15} />
                Atendimento
              </h3>

              <FormGrid columns={3}>
                <Field label="Prioridade">
                  <Dropdown
                    value={chamado.prioridade}
                    options={OPCOES_PRIORIDADE}
                    disabled={salvandoControle}
                    onValueChange={(valor) => handleAtualizar("prioridade", valor)}
                  />
                </Field>

                <Field label="Previsão de conclusão">
                  <DateInput
                    value={chamado.dataPrevistaConclusao ?? ""}
                    disabled={salvandoControle}
                    onValueChange={(valor) => handleAtualizar("dataPrevistaConclusao", valor)}
                  />
                </Field>

                <Field label="Atendente responsável">
                  <Dropdown
                    value={chamado.atendenteUsuarioId ?? ""}
                    disabled={salvandoControle}
                    onValueChange={(valor) => handleAtualizar("atendenteUsuarioId", valor)}
                    options={[
                      { value: "", label: "Sem atendente definido" },
                      ...atendentesDoSetor.map((atendente) => ({
                        value: atendente.usuarioId,
                        label: atendente.usuarioNome,
                      })),
                    ]}
                  />
                </Field>
              </FormGrid>

              <Field
                label="Atendentes adicionais"
                hint={
                  podeGerenciarAtendentes
                    ? "atendentes do setor que trabalham junto neste chamado; recebem e-mail ao entrar e nas mensagens do solicitante"
                    : "só o atendente responsável ou um administrador inclui ou remove"
                }
              >
                {/* key: volta à seleção gravada quando o chamado recarrega. */}
                <CampoAtendentesAdicionais
                  key={chamado.atendentesAdicionais.map((pessoa) => pessoa.usuarioId).join(",")}
                  salvos={chamado.atendentesAdicionais}
                  opcoes={opcoesAtendentesAdicionais}
                  podeEditar={podeIncluirAtendentes}
                  salvando={salvandoAtendentes}
                  erro={erroAtendentes}
                  onSalvar={handleSalvarAtendentes}
                />
              </Field>

              <Checkbox
                label="Chamado público"
                hint='Aparece na busca por título/descrição de "Consultar chamado", mesmo para quem não abriu o chamado nem está logado.'
                checked={chamado.publico}
                disabled={salvandoControle}
                onChange={(event) => handleAtualizar("publico", event.target.checked)}
              />
            </section>

            <section className={styles.dadosSecao}>
              <h3 className={styles.dadosSecaoTitulo}>
                <UserRound size={15} />
                Solicitante
              </h3>

              <FormGrid columns={2}>
                {chamado.solicitanteUsuarioId ? (
                  <Field
                    label="Solicitante"
                    htmlFor="chamado-solicitante"
                    hint={
                      chamado.criadoPorNome
                        ? `registrado por ${chamado.criadoPorNome} — troque se foi aberto em nome da pessoa errada`
                        : "troque se o chamado foi aberto em nome da pessoa errada"
                    }
                  >
                    <div className={styles.campoComBotao}>
                      <Input id="chamado-solicitante" value={chamado.solicitanteNome} disabled readOnly />
                      <Button
                        variant="secondary"
                        disabled={salvandoControle}
                        onClick={() => setTrocandoSolicitante(true)}
                      >
                        <UserCog size={16} />
                        Trocar
                      </Button>
                    </div>
                  </Field>
                ) : (
                  /* Aberto sem login: vincula a um usuário ou só completa os dados dos relatórios. */
                  <Field
                    label="Solicitante (sem login)"
                    htmlFor="chamado-solicitante"
                    hint="vincule a um usuário do portal ou preencha empresa, unidade e departamento"
                  >
                    <div className={styles.campoComBotao}>
                      <Input id="chamado-solicitante" value={chamado.solicitanteNome} disabled readOnly />
                      <Button
                        variant="secondary"
                        disabled={salvandoControle}
                        onClick={() => setTrocandoSolicitante(true)}
                      >
                        <UserCog size={16} />
                        Vincular
                      </Button>
                      {opcoesDadosSemLogin && (
                        <Button
                          variant="secondary"
                          disabled={salvandoControle}
                          onClick={() => setPreenchendoDados(true)}
                        >
                          <Building2 size={16} />
                          Preencher dados
                        </Button>
                      )}
                    </div>
                  </Field>
                )}

                {unidadesDisponiveis.length > 0 && (
                  <Field label="Unidade" hint="corrija se a pessoa escolheu a unidade errada">
                    <Dropdown
                      value={chamado.unidadeId ?? ""}
                      disabled={salvandoControle}
                      placeholder="Sem unidade definida"
                      onValueChange={(valor) => valor && handleAtualizar("unidadeId", valor)}
                      options={[
                        /* Unidade desativada depois da abertura continua aparecendo como valor atual. */
                        ...(chamado.unidadeId &&
                        !unidadesDisponiveis.some((unidade) => unidade.id === chamado.unidadeId)
                          ? [{ value: chamado.unidadeId, label: `${chamado.unidade ?? "Unidade"} (desativada)` }]
                          : []),
                        ...unidadesDisponiveis.map((unidade) => ({ value: unidade.id, label: unidade.nome })),
                      ]}
                    />
                  </Field>
                )}
              </FormGrid>

              {!chamado.solicitanteUsuarioId && !chamado.empresa && (
                <Alert variant="warning">
                  Chamado aberto sem login e sem empresa, unidade ou departamento — ele fica de fora
                  desses recortes nos relatórios. Use &quot;Vincular&quot; ou &quot;Preencher dados&quot;.
                </Alert>
              )}
            </section>

            <section className={styles.dadosSecao}>
              <h3 className={styles.dadosSecaoTitulo}>
                <Package size={15} />
                Equipamento
              </h3>

              {/* key: volta ao valor salvo quando o chamado recarrega (ex: outra pessoa alterou). */}
              <CampoPatrimonio
                key={chamado.patrimonio ?? ""}
                valorSalvo={chamado.patrimonio}
                descricaoSalva={chamado.patrimonioDescricao}
                empresa={chamado.empresa}
                disabled={salvandoControle}
                onSalvar={(valor) => handleAtualizar("patrimonio", valor)}
                onBuscarDescricao={() => handleAtualizar("atualizarDescricaoPatrimonio", true)}
              />
            </section>
          </Stack>
        </Card>
      )}

      {(chamado.ehAtendente || chamado.ehDono) && (
        <Card
          title="Pessoas em cópia"
          description="Recebem as respostas deste chamado por e-mail e podem acompanhar a conversa."
          allowOverflow
          className={styles.depoisDaConversaNoCelular}
        >
          <Stack gap={16}>
            {copia.length > 0 && (
              <div className={styles.copiaLista}>
                {copia.map((pessoa) => (
                  <span key={pessoa.usuarioId} className={styles.copiaChip} title={pessoa.email ?? undefined}>
                    {pessoa.nome}
                    <button
                      type="button"
                      className={styles.copiaChipRemover}
                      aria-label={`Remover ${pessoa.nome} da cópia`}
                      disabled={salvandoCopia}
                      onClick={() => handleRemoverCopia(pessoa.usuarioId)}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <UsuarioAutocomplete
              paraCopia
              placeholder="Adicionar pessoa em cópia"
              disabled={salvandoCopia}
              /* O solicitante nunca fica em cópia do próprio chamado (o servidor também recusa). */
              excluirIds={[chamado.solicitanteUsuarioId]}
              onSelecionar={(usuario) => handleAdicionarCopia(usuario)}
            />

            {erroCopia && <Alert variant="danger">{erroCopia}</Alert>}
          </Stack>
        </Card>
      )}

      {chamado.pausas.length > 0 && (
        <Card
          title="Pausas"
          description="Tempo em que o chamado ficou parado — não conta no tempo do chamado."
          className={styles.depoisDaConversaNoCelular}
        >
          <Stack gap={12}>
            <ul className={styles.pausasLista}>
              {chamado.pausas.map((pausa) => (
                <li
                  key={pausa.id}
                  className={[styles.pausaItem, pausa.retomadoEm ? "" : styles.pausaItemAberta]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div className={styles.pausaTopo}>
                    <span>
                      Pausado por <strong>{pausa.pausadoPorNome}</strong> em {formatarData(pausa.pausadoEm)}
                    </span>
                    <span className={styles.pausaDuracao}>
                      {pausa.retomadoEm ? formatarDuracao(pausa.minutos) : `em pausa há ${formatarDuracao(pausa.minutos)}`}
                    </span>
                  </div>
                  <p className={styles.pausaDetalhe}>Observação: {pausa.motivo}</p>
                  {pausa.retomadoEm && (
                    <p className={styles.pausaDetalhe}>
                      Retomado por {pausa.retomadoPorNome ?? "—"} em {formatarData(pausa.retomadoEm)}
                      {pausa.observacaoRetomada ? `\nObservação: ${pausa.observacaoRetomada}` : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <p className={styles.pausaTotal}>
              Total pausado: {formatarDuracao(minutosPausadoTotal)}
            </p>
          </Stack>
        </Card>
      )}

      <Card title="Conversa">
        <Stack gap={20}>
          <div className={styles.mensagensLista}>
            {chamado.mensagens.map((mensagem) =>
              mensagem.autorTipo === "sistema" ? (
                <p key={mensagem.id} className={styles.mensagemSistema}>
                  {mensagem.texto} ·{" "}
                  <time dateTime={mensagem.criadoEm} title={formatarData(mensagem.criadoEm)} suppressHydrationWarning>
                    {formatarTempoRelativo(mensagem.criadoEm)}
                  </time>
                </p>
              ) : (
                <div
                  key={mensagem.id}
                  className={[
                    styles.mensagem,
                    mensagem.autorTipo === "atendente" ? styles.mensagemAtendente : "",
                    mensagem.interno ? styles.mensagemInterna : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div className={styles.mensagemTopo}>
                    <span className={styles.mensagemAutor}>
                      {mensagem.autorNome}
                      {mensagem.interno && (
                        <>
                          {" "}
                          <Lock
                            size={12}
                            style={{ display: "inline", verticalAlign: "middle" }}
                          />{" "}
                          <small>nota interna</small>
                        </>
                      )}
                    </span>

                    {/* "há 2 h" (mais fácil de ler, cabe no celular); a data completa fica no title. */}
                    <time
                      className={styles.mensagemData}
                      dateTime={mensagem.criadoEm}
                      title={formatarData(mensagem.criadoEm)}
                      suppressHydrationWarning
                    >
                      {formatarTempoRelativo(mensagem.criadoEm)}
                    </time>
                  </div>

                  {mensagem.formato === "html" ? (
                    <RichTextViewer
                      compacto
                      className={styles.mensagemFormatada}
                      html={comNomeNasImagens(mensagem.texto, nomeConfirmado)}
                    />
                  ) : (
                    <p className={styles.mensagemTexto}>{mensagem.texto}</p>
                  )}

                  {mensagem.anexos.length > 0 && (
                    <AnexosMensagem anexos={mensagem.anexos} hrefDe={(id) => anexoHref(id, nomeConfirmado)} />
                  )}
                </div>
              )
            )}
          </div>

          {!podeResponder ? (
            <Alert variant="info">
              Este chamado é público e está disponível apenas para consulta.
            </Alert>
          ) : precisaAceitarAntes ? (
            <Alert variant="warning">
              Aceite o chamado (no botão acima) antes de responder.
            </Alert>
          ) : (
            <>
              {/* Pausado não bloqueia a conversa -- responder não retoma nem faz o tempo voltar a correr. */}
              {pausado && (
                <Alert variant="info">
                  {chamado.ehAtendente
                    ? 'Este chamado está pausado. Responder não retoma o chamado — o tempo continua parado até alguém clicar em "Retomar chamado".'
                    : "Este chamado está pausado pelo atendimento. Você pode continuar enviando mensagens normalmente."}
                </Alert>
              )}

              <Field
                label="Responder"
                hint={
                  <>
                    {textoVisivel.trim().length}/{LIMITE_TEXTO_MENSAGEM} caracteres
                    <span className={styles.somenteMouse}> · dá para colar prints (Ctrl+V) e tabelas do Excel</span>
                  </>
                }
              >
                <RichTextEditor
                  tabelas
                  barraCompactaNoCelular
                  alturaMinima={120}
                  value={texto}
                  placeholder="Escreva sua mensagem..."
                  imagemUpload={imagensColadas.registrar}
                  onChange={(html, visivel) => {
                    setTexto(html);
                    setTextoVisivel(visivel);
                  }}
                />
              </Field>

              <Field label="Anexos" hint="até 10 MB por arquivo">
                <FileUpload
                  multiple
                  botaoCamera
                  botaoGaleria
                  maxSizeMB={10}
                  files={anexos}
                  onFilesChange={setAnexos}
                />
              </Field>

              {chamado.ehAtendente && (
                <Checkbox
                  label="Nota interna"
                  hint="visível só para atendentes/administradores, não para quem abriu o chamado"
                  checked={interno}
                  onChange={(event) => setInterno(event.target.checked)}
                />
              )}

              {erro && <Alert variant="danger">{erro}</Alert>}

              <Stack direction="row" justify="end">
                <Button onClick={handleEnviarMensagem} loading={enviando}>
                  Enviar
                </Button>
              </Stack>
            </>
          )}
        </Stack>
      </Card>

      <ConfirmDialog
        open={confirmandoReabrir}
        title="Reabrir chamado?"
        variant="warning"
        message="O chamado volta para 'em andamento' e o atendente será notificado para continuar o atendimento. Use isso se o problema não foi realmente resolvido."
        confirmLabel="Reabrir"
        loading={executandoAcao === "reabrir"}
        onConfirm={async () => {
          await executarAcao("reabrir", reabrirChamado);
          setConfirmandoReabrir(false);
        }}
        onClose={() => setConfirmandoReabrir(false)}
      />

      <ConfirmDialog
        open={confirmandoExcluir}
        title="Excluir chamado?"
        variant="danger"
        message="Esta ação é permanente e não pode ser desfeita. Todas as mensagens e anexos deste chamado serão excluídos junto. Um registro desta exclusão ficará nos logs de monitoramento."
        confirmLabel="Excluir"
        loading={excluindo}
        onConfirm={handleExcluir}
        onClose={() => setConfirmandoExcluir(false)}
      />

      {chamado.ehAtendente && (
        <TrocarSolicitanteModal
          open={trocandoSolicitante}
          numero={chamado.numero}
          solicitanteAtualNome={chamado.solicitanteNome}
          solicitanteAtualId={chamado.solicitanteUsuarioId}
          unidadeAtualId={chamado.unidadeId}
          onClose={() => setTrocandoSolicitante(false)}
          onTrocado={() => {
            setTrocandoSolicitante(false);
            router.refresh();
          }}
        />
      )}

      {preenchendoDados && opcoesDadosSemLogin && (
        <PreencherDadosSolicitanteModal
          numero={chamado.numero}
          solicitanteNome={chamado.solicitanteNome}
          empresaAtual={chamado.empresa}
          unidadeAtualId={chamado.unidadeId}
          departamentoAtual={chamado.solicitanteDepartamento}
          opcoes={opcoesDadosSemLogin}
          onClose={() => setPreenchendoDados(false)}
          onSalvo={() => {
            setPreenchendoDados(false);
            router.refresh();
          }}
        />
      )}

      <PausaChamadoModal
        open={modalPausa !== null}
        numero={chamado.numero}
        modo={modalPausa ?? "pausar"}
        onClose={() => setModalPausa(null)}
        onConcluido={() => {
          setModalPausa(null);
          router.refresh();
        }}
      />

      <Modal
        open={transferenciaAberta}
        title="Transferir chamado"
        size="small"
        onClose={() => setTransferenciaAberta(false)}
        footer={
          <Stack direction="row" justify="end" gap={10}>
            <Button variant="secondary" onClick={() => setTransferenciaAberta(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmarTransferencia}
              loading={transferindo}
              disabled={!novoSetorId || transferenciaSemAlteracao}
            >
              Transferir
            </Button>
          </Stack>
        }
      >
        <Stack gap={16}>
          <Field label="Setor">
            <Dropdown
              value={novoSetorId}
              onValueChange={handleTrocarSetorTransferencia}
              options={setoresParaTransferir.map((setor) => ({
                value: setor.id,
                label: setor.nome,
              }))}
            />
          </Field>

          <Field
            label="Novo atendente"
            hint={
              novoSetorId !== chamado.setorId
                ? "categoria será limpa — categorias pertencem a um setor específico"
                : undefined
            }
          >
            {carregandoAtendentesTransferir ? (
              <Alert variant="info">Carregando atendentes...</Alert>
            ) : (
              <Dropdown
                value={novoAtendenteId}
                onValueChange={setNovoAtendenteId}
                options={[
                  { value: "", label: "Sem atendente definido" },
                  ...atendentesParaTransferir.map((atendente) => ({
                    value: atendente.usuarioId,
                    label: atendente.usuarioNome,
                  })),
                ]}
              />
            )}
          </Field>

          {transferenciaSemAlteracao && (
            <Alert variant="warning">
              Selecione um setor ou atendente diferente do atual para transferir.
            </Alert>
          )}

          {erroTransferencia && <Alert variant="danger">{erroTransferencia}</Alert>}
        </Stack>
      </Modal>
    </PageContainer>
  );
}
