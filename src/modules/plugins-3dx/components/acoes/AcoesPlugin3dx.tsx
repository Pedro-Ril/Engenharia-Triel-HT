"use client";

import { useEffect, useState } from "react";
import { Box, CopyCheck, Image as ImageIcon, Play, ScanSearch, X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateInput } from "@/components/ui/DateInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { NumberInput } from "@/components/ui/NumberInput";
import { Stack } from "@/components/ui/Stack";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { cancelarCargaAntiga, contarCargaAntiga } from "../../services/plugins3dx.service";
import type { AcaoManual3dx, Ambiente3dx, CargaAntigaPendente3dx } from "../../types/plugins3dx.types";
import { AMBIENTE } from "../../utils/exibicao";
import styles from "../Plugins3dx.module.css";
import { ambientePadrao, OPCOES_AMBIENTE, useAcaoManual } from "./useAcaoManual";

/* Plugins com ações manuais e o que cada um oferece (a aba Ações da página do plugin só aparece nesses). */
const PLUGINS_COM_ACOES = ["replace-revision", "drawing-config-link", "thumbnail-discovery", "linkable-refresh"] as const;
type PluginComAcoes = (typeof PLUGINS_COM_ACOES)[number];

export function temAcoes(chave: string): chave is PluginComAcoes {
  return (PLUGINS_COM_ACOES as readonly string[]).includes(chave);
}

interface AcoesProps {
  /* filtro do topo do painel: vira o ambiente padrão das ações */
  ambiente: Ambiente3dx | null;
  onFeedback: FeedbackHandler;
}

/* As ações manuais de um plugin, cada uma num cartão. */
export function AcoesPlugin3dx({ chave, ambiente, onFeedback }: AcoesProps & { chave: PluginComAcoes }) {
  const [recarregar, setRecarregar] = useState(0);
  const { pedir, dialogo } = useAcaoManual(onFeedback, () => setRecarregar((v) => v + 1));
  const props = { ambiente, pedir };

  return (
    <Stack gap={20}>
      <ReprocessarItem chave={chave} {...props} />
      {chave === "replace-revision" && <VigiaDuplicidade {...props} />}
      {chave === "drawing-config-link" && <VarreduraDesenhos {...props} />}
      {chave === "thumbnail-discovery" && (
        <CargaAntigaMiniaturas {...props} onFeedback={onFeedback} recarregar={recarregar} />
      )}
      {chave === "linkable-refresh" && <VarreduraLinkable {...props} />}
      {dialogo}
    </Stack>
  );
}

interface CartaoProps {
  ambiente: Ambiente3dx | null;
  pedir: (acao: AcaoManual3dx) => void;
}

/* Campo de ambiente das ações: começa no filtro do topo (ou Teste) e segue o filtro quando ele muda. */
function useAmbienteAcao(ambiente: Ambiente3dx | null) {
  const [valor, setValor] = useState<Ambiente3dx>(ambientePadrao(ambiente));
  const [anterior, setAnterior] = useState(ambiente);
  if (ambiente !== anterior) {
    setAnterior(ambiente);
    setValor(ambientePadrao(ambiente));
  }
  return [valor, setValor] as const;
}

function CampoAmbiente({ valor, onChange }: { valor: Ambiente3dx; onChange: (v: Ambiente3dx) => void }) {
  return (
    <Field label="Ambiente">
      <Dropdown value={valor} options={OPCOES_AMBIENTE} onValueChange={(v) => onChange(v as Ambiente3dx)} />
    </Field>
  );
}

const TEXTO_REPROCESSAR: Record<PluginComAcoes, { titulo: string; descricao: string; campo: string; exemplo: string; botao: string }> = {
  "replace-revision": {
    titulo: "Reprocessar uma peça",
    descricao: "Roda o plugin de novo para a última revisão da peça: troca nos conjuntos liberados só o que faltou.",
    campo: "Nome da peça no 3DEXPERIENCE",
    exemplo: "ex.: prd-52114233-00105710",
    botao: "Reprocessar",
  },
  "drawing-config-link": {
    titulo: "Reprocessar um desenho",
    descricao: "Roda o plugin de novo para a última revisão liberada do desenho: cria só os vínculos com configurações que faltarem.",
    campo: "Nome do desenho no 3DEXPERIENCE",
    exemplo: "ex.: drw-52114233-00057908",
    botao: "Reprocessar",
  },
  "thumbnail-discovery": {
    titulo: "Gerar a miniatura de um item",
    descricao: "Manda a última revisão do item para o gerador, mesmo que já tenha miniatura (para refazer uma errada).",
    campo: "Nome do item no 3DEXPERIENCE",
    exemplo: "ex.: prd-52114233-00105710",
    botao: "Gerar",
  },
  "linkable-refresh": {
    titulo: "Gerar o linkable de uma peça",
    descricao: "Pede ao conversor o linkable (3D na web) da família CAD da peça, mesmo que já esteja em dia.",
    campo: "Nome ou título da peça SOLIDWORKS",
    exemplo: "prd-, xcadmodel-, 3sh- ou o título (ex.: 84368)",
    botao: "Gerar",
  },
};

function ReprocessarItem({ chave, ambiente, pedir }: CartaoProps & { chave: PluginComAcoes }) {
  const [amb, setAmb] = useAmbienteAcao(ambiente);
  const [nome, setNome] = useState("");
  const texto = TEXTO_REPROCESSAR[chave];
  const valor = nome.trim();

  function acao(): AcaoManual3dx | null {
    if (!valor) return null;
    if (chave === "thumbnail-discovery" || chave === "linkable-refresh") {
      return { ambiente: amb, plugin: chave, acao: "gerar", nome: valor };
    }
    return { ambiente: amb, plugin: chave, acao: "reprocessar", nome: valor };
  }

  return (
    <Card title={texto.titulo} description={texto.descricao}>
      <div className={`${styles.formLinha} ${styles.formItem}`}>
        <CampoAmbiente valor={amb} onChange={setAmb} />
        <Field label={texto.campo}>
          <Input value={nome} placeholder={texto.exemplo} onChange={(e) => setNome(e.target.value)} />
        </Field>
        <Button
          disabled={!valor}
          onClick={() => {
            const a = acao();
            if (a) pedir(a);
          }}
        >
          <Play size={15} />
          {texto.botao}
        </Button>
      </div>
    </Card>
  );
}

function VarreduraDesenhos({ ambiente, pedir }: CartaoProps) {
  const [amb, setAmb] = useAmbienteAcao(ambiente);
  const [limite, setLimite] = useState("0");
  return (
    <Card
      title="Varredura dos desenhos liberados"
      description="Confere todos os desenhos liberados e cria os vínculos com configurações que faltarem (a mesma da rotina noturna). Pode levar dezenas de minutos."
    >
      <div className={`${styles.formLinha} ${styles.formVarredura}`}>
        <CampoAmbiente valor={amb} onChange={setAmb} />
        <Field label="Limite de desenhos (0 = todos)">
          <NumberInput value={limite} onChange={(e) => setLimite(e.target.value)} min={0} step={1} />
        </Field>
        <Button
          variant="secondary"
          onClick={() =>
            pedir({
              ambiente: amb,
              plugin: "drawing-config-link",
              acao: "varredura",
              limite: Math.max(0, Math.trunc(Number(limite) || 0)),
            })
          }
        >
          <ScanSearch size={15} />
          Iniciar varredura
        </Button>
      </div>
    </Card>
  );
}

function VigiaDuplicidade({ ambiente, pedir }: CartaoProps) {
  const [amb, setAmb] = useAmbienteAcao(ambiente);
  const [dias, setDias] = useState("30");
  return (
    <Card
      title="Conjuntos com componente duplicado"
      description="Confere os conjuntos que tiveram a revisão trocada pelo plugin no período e procura o componente trocado mais de uma vez na mesma posição (salvamento do SOLIDWORKS com a sessão aberta antes da troca). Só leitura; a vigia automática faz o mesmo a cada hora e avisa por e-mail as novas."
    >
      <div className={`${styles.formLinha} ${styles.formVarredura}`}>
        <CampoAmbiente valor={amb} onChange={setAmb} />
        <Field label="Conjuntos atualizados nos últimos (dias)">
          <NumberInput value={dias} onChange={(e) => setDias(e.target.value)} min={1} max={400} step={1} />
        </Field>
        <Button
          variant="secondary"
          onClick={() =>
            pedir({
              ambiente: amb,
              plugin: "replace-revision",
              acao: "vigia",
              dias: Math.min(400, Math.max(1, Math.trunc(Number(dias) || 30))),
            })
          }
        >
          <CopyCheck size={15} />
          Verificar
        </Button>
      </div>
    </Card>
  );
}

function CargaAntigaMiniaturas({
  ambiente,
  pedir,
  onFeedback,
  recarregar,
}: CartaoProps & { onFeedback: FeedbackHandler; recarregar: number }) {
  const [amb, setAmb] = useAmbienteAcao(ambiente);
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [max, setMax] = useState("5000");
  const [pendente, setPendente] = useState<CargaAntigaPendente3dx | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [atualizar, setAtualizar] = useState(0);

  useEffect(() => {
    let cancelado = false;
    contarCargaAntiga(amb).then((resposta) => {
      if (!cancelado) setPendente(resposta.ok ? (resposta.data ?? null) : null);
    });
    return () => {
      cancelado = true;
    };
  }, [amb, recarregar, atualizar]);

  async function confirmarCancelamento() {
    setCancelando(true);
    const resposta = await cancelarCargaAntiga(amb);
    setCancelando(false);
    setCancelar(false);
    if (resposta.ok) {
      onFeedback("success", "Carga antiga cancelada", resposta.message ?? "");
      setAtualizar((v) => v + 1);
    } else {
      onFeedback("danger", "Não foi possível cancelar", resposta.message ?? "");
    }
  }

  const acao: AcaoManual3dx | null =
    de && ate && ate >= de
      ? {
          ambiente: amb,
          plugin: "thumbnail-discovery",
          acao: "carga_antiga",
          de,
          ate,
          maxItens: Math.max(1, Math.trunc(Number(max) || 5000)),
        }
      : null;

  return (
    <Card
      allowOverflow /* o calendário do DateInput abre para fora do cartão */
      title="Carga antiga"
      description="Procura, dia a dia no período, os itens SOLIDWORKS (última revisão) sem miniatura e manda para o gerador. A busca periódica só olha o que mudou recentemente; use isto para o histórico, um mês por vez."
    >
      <Stack gap={16}>
        <div className={`${styles.formLinha} ${styles.formCargaAntiga}`}>
          <CampoAmbiente valor={amb} onChange={setAmb} />
          <Field label="De">
            <DateInput value={de} max={ate || undefined} onValueChange={setDe} />
          </Field>
          <Field label="Até">
            <DateInput value={ate} min={de || undefined} onValueChange={setAte} />
          </Field>
          <Field label="Limite de itens">
            <NumberInput value={max} onChange={(e) => setMax(e.target.value)} min={1} max={20000} step={1} />
          </Field>
          <Button variant="secondary" disabled={!acao} onClick={() => acao && pedir(acao)}>
            <ImageIcon size={15} />
            Iniciar carga
          </Button>
        </div>
        {pendente && (
          <div className={styles.linhaCargaPendente}>
            <span className={styles.textoSecundario}>
              Esperando na fila de {AMBIENTE[amb].label.toLowerCase()}: <strong>{pendente.itens}</strong> item(ns) da
              carga antiga
              {pendente.buscas > 0 && ` e ${pendente.buscas} busca(s) de carga ainda não iniciada(s)`}
              {pendente.buscasRodando > 0 && `; ${pendente.buscasRodando} busca(s) em andamento`}.
            </span>
            {pendente.itens + pendente.buscas > 0 && (
              <Button variant="danger" onClick={() => setCancelar(true)}>
                <X size={15} />
                Cancelar pendentes
              </Button>
            )}
          </div>
        )}
      </Stack>

      <ConfirmDialog
        open={cancelar}
        title={`Cancelar a carga antiga em ${AMBIENTE[amb].label}`}
        variant="danger"
        message={
          `${pendente?.itens ?? 0} item(ns) da carga antiga saem da fila do gerador` +
          (pendente?.buscas ? ` e ${pendente.buscas} busca(s) de carga não começam` : "") +
          ". O lote que já está gerando termina normalmente; os itens novos (busca periódica) não são afetados." +
          (pendente?.buscasRodando
            ? " Uma busca de carga em andamento continua mandando itens até terminar: cancele de novo depois."
            : "")
        }
        confirmLabel="Cancelar pendentes"
        loading={cancelando}
        onConfirm={confirmarCancelamento}
        onClose={() => setCancelar(false)}
      />
    </Card>
  );
}

function VarreduraLinkable({ ambiente, pedir }: CartaoProps) {
  const [amb, setAmb] = useAmbienteAcao(ambiente);
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  /* sem datas = base inteira; com as duas datas = só as peças alteradas no período */
  const acao: AcaoManual3dx | null =
    !(de || ate) || (de && ate && ate >= de)
      ? { ambiente: amb, plugin: "linkable-refresh", acao: "varredura", de: de || null, ate: ate || null }
      : null;

  return (
    <Card
      allowOverflow /* o calendário do DateInput abre para fora do cartão */
      title="Varredura do linkable"
      description="Confere as peças SOLIDWORKS (última versão) e refaz a lista de pendências. Sem datas, confere a base inteira (a mesma da varredura noturna); com período, só as peças alteradas nele. Não cria job: a busca periódica manda as famílias ao conversor aos poucos."
    >
      <div className={`${styles.formLinha} ${styles.formLinkable}`}>
        <CampoAmbiente valor={amb} onChange={setAmb} />
        <Field label="De (opcional)">
          <DateInput value={de} max={ate || undefined} onValueChange={setDe} />
        </Field>
        <Field label="Até (opcional)">
          <DateInput value={ate} min={de || undefined} onValueChange={setAte} />
        </Field>
        <Button variant="secondary" disabled={!acao} onClick={() => acao && pedir(acao)}>
          <Box size={15} />
          Iniciar varredura
        </Button>
      </div>
    </Card>
  );
}
