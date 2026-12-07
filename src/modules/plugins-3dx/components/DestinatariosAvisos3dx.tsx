"use client";

import { useEffect, useMemo, useState } from "react";
import { Mail, Plus, Trash2 } from "lucide-react";

import { Autocomplete } from "@/components/ui/Autocomplete";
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
import { Stack } from "@/components/ui/Stack";
import { Switch } from "@/components/ui/Switch";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { PortalUsuarioAdmin } from "@/modules/admin-permissoes/types/adminPermissoes.types";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import {
  adicionarDestinatario,
  alternarDestinatario,
  listarDestinatarios,
  removerDestinatario,
} from "../services/plugins3dx.service";
import type { Ambiente3dx, Destinatario3dx, Plugin3dx } from "../types/plugins3dx.types";
import { AMBIENTES_3DX, EVENTOS_AVISO_3DX } from "../types/plugins3dx.types";
import { AMBIENTE, nomeCurtoPlugin } from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";

/* Quem recebe aviso por e-mail: carrega a lista e mostra o formulário + a tabela. */
export function DestinatariosAvisos3dx({
  plugins,
  ambiente,
  usuarios,
  onFeedback,
}: {
  plugins: Plugin3dx[];
  ambiente: Ambiente3dx | null;
  usuarios: PortalUsuarioAdmin[];
  onFeedback: FeedbackHandler;
}) {
  const [destinatarios, setDestinatarios] = useState<Destinatario3dx[] | null>(null);
  const [recarregar, setRecarregar] = useState(0);

  useEffect(() => {
    let cancelado = false;
    listarDestinatarios().then((resposta) => {
      if (!cancelado) setDestinatarios(resposta.ok && resposta.data ? resposta.data : []);
    });
    return () => {
      cancelado = true;
    };
  }, [recarregar]);

  if (!destinatarios) return <Loader label="Carregando destinatários..." />;

  /* Destinatário sem ambiente recebe dos dois, então aparece em qualquer filtro. */
  const visiveis = destinatarios.filter((d) => !ambiente || !d.ambiente || d.ambiente === ambiente);
  return (
    <ListaDestinatarios
      plugins={plugins}
      ambiente={ambiente}
      destinatarios={visiveis}
      usuarios={usuarios}
      onFeedback={onFeedback}
      onAlterado={() => setRecarregar((v) => v + 1)}
    />
  );
}

const OPCOES_AMBIENTE_AVISO = [
  { value: "", label: "Os dois" },
  ...AMBIENTES_3DX.map((valor) => ({ value: valor, label: AMBIENTE[valor].label })),
];

function ListaDestinatarios({
  plugins,
  ambiente,
  destinatarios,
  usuarios,
  onFeedback,
  onAlterado,
}: {
  plugins: Plugin3dx[];
  ambiente: Ambiente3dx | null;
  destinatarios: Destinatario3dx[];
  usuarios: PortalUsuarioAdmin[];
  onFeedback: FeedbackHandler;
  onAlterado: () => void;
}) {
  const opcoesEvento = useMemo(
    () =>
      Object.entries(EVENTOS_AVISO_3DX)
        /* Avisos gerais (ambiente 3DX, sem plugin) primeiro: valor "|evento" = pluginChave vazio. */
        .sort(([, a], [, b]) => Number(Boolean(b.geral)) - Number(Boolean(a.geral)))
        .flatMap(([evento, info]) =>
          info.geral
            ? [{ value: `|${evento}`, label: info.label }]
            : info.plugins
                .filter((p) => plugins.some((pl) => pl.chave === p))
                .map((p) => ({
                  value: `${p}|${evento}`,
                  label: `${info.label} (${nomeCurtoPlugin(p)})`,
                }))
        ),
    [plugins]
  );
  /* Busca por nome ou e-mail (o label tem os dois). Nenhum usuário escolhido = e-mail livre ao lado. */
  const opcoesUsuario = useMemo(
    () =>
      usuarios
        .filter((u) => u.ativo && u.email)
        .sort((a, b) => a.nomeExibicao.localeCompare(b.nomeExibicao, "pt-BR"))
        .map((u) => ({ value: u.id, label: `${u.nomeExibicao} (${u.email})` })),
    [usuarios]
  );

  const [alvo, setAlvo] = useState(opcoesEvento[0]?.value ?? "");
  /* "" = os dois ambientes. Começa no ambiente do filtro do topo, se houver. */
  const [ambienteAviso, setAmbienteAviso] = useState<string>(ambiente ?? "");
  const [usuarioId, setUsuarioId] = useState("");
  const [email, setEmail] = useState("");
  const [adicionando, setAdicionando] = useState(false);
  const [remover, setRemover] = useState<Destinatario3dx | null>(null);

  async function adicionar() {
    const [pluginChave, evento] = alvo.split("|");
    setAdicionando(true);
    const resposta = await adicionarDestinatario({
      pluginChave: pluginChave || null,
      evento,
      ambiente: (ambienteAviso || null) as Ambiente3dx | null,
      usuarioId: usuarioId || null,
      email: usuarioId ? null : email.trim() || null,
    });
    setAdicionando(false);
    if (resposta.ok) {
      onFeedback("success", "Destinatário adicionado", "");
      setEmail("");
      setUsuarioId("");
      onAlterado();
    } else {
      onFeedback("danger", "Não foi possível adicionar", resposta.message ?? "");
    }
  }

  async function alternar(destinatario: Destinatario3dx) {
    const resposta = await alternarDestinatario(destinatario.id, !destinatario.ativo);
    if (resposta.ok) onAlterado();
    else onFeedback("danger", "Não foi possível alterar", resposta.message ?? "");
  }

  async function confirmarRemocao() {
    if (!remover) return;
    const resposta = await removerDestinatario(remover.id);
    setRemover(null);
    if (resposta.ok) onAlterado();
    else onFeedback("danger", "Não foi possível remover", resposta.message ?? "");
  }

  return (
    <Card
      title="Quem recebe aviso"
      description="E-mail enviado pelo Portal quando o evento acontece: atualização do 3DEXPERIENCE e problemas no ambiente (hotfix, padrão de visualização perdido, nó sem resposta), revisão trocada em conjuntos liberados, falhas dos plugins e o relatório diário de uso (todo dia às 7h). Revisão trocada só avisa no modo Ativo."
    >
      <Stack gap={16}>
        <div className={`${styles.formLinha} ${styles.formDestinatario}`}>
          <Field label="Evento">
            <Dropdown value={alvo} options={opcoesEvento} onValueChange={setAlvo} />
          </Field>
          <Field label="Ambiente">
            <Dropdown value={ambienteAviso} options={OPCOES_AMBIENTE_AVISO} onValueChange={setAmbienteAviso} />
          </Field>
          <Field label="Usuário do Portal">
            <Autocomplete
              options={opcoesUsuario}
              selectedOption={opcoesUsuario.find((opcao) => opcao.value === usuarioId) ?? null}
              onSelect={(opcao) => setUsuarioId(opcao?.value ?? "")}
              placeholder="Pesquise por nome ou e-mail"
              emptyMessage="Nenhum usuário ativo com e-mail encontrado."
            />
          </Field>
          {/* Fica sempre na tela (só desabilita) para a linha não pular quando escolhe um usuário. */}
          <Field label="E-mail">
            <Input
              value={usuarioId ? "" : email}
              placeholder={usuarioId ? "Usa o e-mail do usuário" : "ou digite um e-mail"}
              disabled={Boolean(usuarioId)}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Button onClick={adicionar} loading={adicionando} disabled={!alvo || (!usuarioId && !email.trim())}>
            <Plus size={15} />
            Adicionar
          </Button>
        </div>

        {destinatarios.length === 0 ? (
          <EmptyState icon={<Mail size={26} />} title="Ninguém na lista" description="Sem destinatário, nenhum aviso é enviado." />
        ) : (
          <Table minWidth={820}>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Evento</TableHeaderCell>
                <TableHeaderCell>Ambiente</TableHeaderCell>
                <TableHeaderCell>Destinatário</TableHeaderCell>
                <TableHeaderCell align="center">Ativo</TableHeaderCell>
                <TableHeaderCell align="center">Ações</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {destinatarios.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    {d.pluginChave
                      ? (plugins.find((p) => p.chave === d.pluginChave)?.nome ?? d.pluginChave)
                      : d.evento === "relatorio_diario"
                        ? "Plugins 3DX (todos)"
                        : "Ambiente 3DEXPERIENCE"}
                    <div className={styles.textoSecundario}>{EVENTOS_AVISO_3DX[d.evento]?.label ?? d.evento}</div>
                  </TableCell>
                  <TableCell>
                    {d.ambiente ? (
                      <Badge variant={AMBIENTE[d.ambiente].variante}>{AMBIENTE[d.ambiente].label}</Badge>
                    ) : (
                      <Badge variant="neutral">Os dois</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {d.usuarioNome ?? d.nome ?? d.email}
                    <div className={styles.textoSecundario}>{d.emailEfetivo ?? "sem e-mail no AD"}</div>
                  </TableCell>
                  <TableCell align="center">
                    <div className={styles.celulaCentro}>
                      <Switch compact label="" checked={d.ativo} onChange={() => alternar(d)} />
                    </div>
                  </TableCell>
                  <TableCell align="center">
                    <IconButton
                      icon={<Trash2 size={15} />}
                      label="Remover"
                      variant="danger"
                      size="small"
                      onClick={() => setRemover(d)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Stack>

      <ConfirmDialog
        open={remover !== null}
        title="Remover destinatário"
        variant="danger"
        message={`${remover?.usuarioNome ?? remover?.email ?? ""} deixa de receber este aviso.`}
        confirmLabel="Remover"
        onConfirm={confirmarRemocao}
        onClose={() => setRemover(null)}
      />
    </Card>
  );
}
