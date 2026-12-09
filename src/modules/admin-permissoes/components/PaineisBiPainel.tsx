"use client";

import { useEffect, useMemo, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChartPie, ExternalLink, GripVertical, History, KeyRound, LayoutList, Target } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Stack } from "@/components/ui/Stack";
import { Switch } from "@/components/ui/Switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import {
  alterarAtivoPainelBi,
  concederPainelBi,
  listarEmpresasUsuariosBi,
  listarPaineisBiAdmin,
  reordenarPaineisBi,
  revogarPainelBi,
  salvarEmpresasUsuarioBi,
} from "@/modules/paineis-bi/services/paineis-bi.service";
import { EMPRESAS_BI } from "@/lib/paineis-bi/definicoes";
import type { EmpresasUsuarioBi, PainelAdmin, PermissaoPainelBi } from "@/modules/paineis-bi/types/paineis-bi.types";

import type { PortalUsuarioAdmin } from "../types/adminPermissoes.types";
import type { FeedbackHandler } from "../types/toast.types";
import styles from "./AdminPermissoes.module.css";
import { MetasPaineisBiPainel } from "./MetasPaineisBiPainel";
import { UsoPaineisBiPainel } from "./UsoPaineisBiPainel";

interface PaineisBiPainelProps {
  usuarios: PortalUsuarioAdmin[];
  onFeedback: FeedbackHandler;
}

type Aba = "paineis" | "acessos" | "metas" | "uso";

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function formatarData(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}

/*
 * Administração dos Painéis BI (/paineis): quais painéis estão ativos (e
 * em que ordem aparecem) e quem vê cada um. O conteúdo de cada painel é
 * definido no código (src/lib/paineis-bi/definicoes.ts).
 */
export function PaineisBiPainel({ usuarios, onFeedback }: PaineisBiPainelProps) {
  const [aba, setAba] = useState<Aba>("paineis");
  const [carregando, setCarregando] = useState(true);
  const [paineis, setPaineis] = useState<PainelAdmin[]>([]);
  const [permissoes, setPermissoes] = useState<PermissaoPainelBi[]>([]);
  const [empresasUsuarios, setEmpresasUsuarios] = useState<EmpresasUsuarioBi[]>([]);

  async function recarregar() {
    const resultado = await listarPaineisBiAdmin();
    if (resultado.ok && resultado.data) {
      setPaineis(resultado.data.paineis);
      setPermissoes(resultado.data.permissoes);
    } else {
      onFeedback("danger", "Não foi possível carregar os painéis", resultado.message ?? "Tente novamente em instantes.");
    }
  }

  useEffect(() => {
    let cancelado = false;
    Promise.all([listarPaineisBiAdmin(), listarEmpresasUsuariosBi()])
      .then(([resultado, empresas]) => {
        if (cancelado) return;
        if (resultado.ok && resultado.data) {
          setPaineis(resultado.data.paineis);
          setPermissoes(resultado.data.permissoes);
        }
        if (empresas.ok && empresas.data) setEmpresasUsuarios(empresas.data);
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  return (
    <Stack gap={16}>
      <SegmentedTabs<Aba>
        itens={[
          { valor: "paineis", label: "Painéis", icon: <LayoutList size={16} /> },
          { valor: "acessos", label: "Quem vê", icon: <KeyRound size={16} /> },
          { valor: "metas", label: "Metas", icon: <Target size={16} /> },
          { valor: "uso", label: "Uso", icon: <History size={16} /> },
        ]}
        ativo={aba}
        onSelecionar={setAba}
      />

      {carregando ? (
        <Card>
          <Loader label="Carregando painéis..." />
        </Card>
      ) : aba === "paineis" ? (
        <ListaPaineis
          paineis={paineis}
          setPaineis={setPaineis}
          recarregar={recarregar}
          onFeedback={onFeedback}
        />
      ) : aba === "metas" ? (
        <MetasPaineisBiPainel onFeedback={onFeedback} />
      ) : aba === "uso" ? (
        <UsoPaineisBiPainel paineis={paineis} />
      ) : (
        <AcessosPaineis
          usuarios={usuarios}
          paineis={paineis}
          permissoes={permissoes}
          setPermissoes={setPermissoes}
          empresasUsuarios={empresasUsuarios}
          setEmpresasUsuarios={setEmpresasUsuarios}
          onFeedback={onFeedback}
        />
      )}
    </Stack>
  );
}

/* ---------------- Aba "Painéis" ---------------- */

function LinhaPainel({
  painel,
  alterando,
  onAlternarAtivo,
}: {
  painel: PainelAdmin;
  alterando: boolean;
  onAlternarAtivo: (painel: PainelAdmin, ativo: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: painel.chave });

  return (
    <TableRow
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
    >
      <TableCell>
        <IconButton
          icon={<GripVertical size={15} />}
          label={`Arrastar para reordenar ${painel.titulo}`}
          size="small"
          className={styles.alcaArrastar}
          {...attributes}
          {...listeners}
        />
      </TableCell>
      <TableCell>
        <strong>{painel.titulo}</strong>
        <div className={styles.usuarioSub}>{painel.area}</div>
      </TableCell>
      <TableCell>
        <Switch
          compact
          label={painel.ativo ? "Ativo" : "Inativo"}
          checked={painel.ativo}
          disabled={alterando}
          onChange={(evento) => onAlternarAtivo(painel, evento.target.checked)}
        />
      </TableCell>
      <TableCell align="right">{painel.usuariosComAcesso}</TableCell>
      <TableCell align="right">{painel.acessos30Dias}</TableCell>
      <TableCell>{formatarData(painel.ultimoAcessoEm)}</TableCell>
      <TableCell align="right">
        <IconButton
          icon={<ExternalLink size={15} />}
          label={`Abrir ${painel.titulo} em outra aba`}
          size="small"
          onClick={() => window.open(`/paineis/${painel.chave}`, "_blank", "noopener")}
        />
      </TableCell>
    </TableRow>
  );
}

function ListaPaineis({
  paineis,
  setPaineis,
  recarregar,
  onFeedback,
}: {
  paineis: PainelAdmin[];
  setPaineis: (paineis: PainelAdmin[]) => void;
  recarregar: () => Promise<void>;
  onFeedback: FeedbackHandler;
}) {
  const [alterando, setAlterando] = useState<string | null>(null);
  const [ativando, setAtivando] = useState<PainelAdmin | null>(null);

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function salvarAtivo(painel: PainelAdmin, ativo: boolean) {
    setAlterando(painel.chave);
    try {
      const resultado = await alterarAtivoPainelBi(painel.chave, ativo);
      if (resultado.ok) {
        setPaineis(paineis.map((item) => (item.chave === painel.chave ? { ...item, ativo } : item)));
        onFeedback("success", ativo ? "Painel ativado" : "Painel desativado", painel.titulo);
      } else {
        onFeedback("danger", "Não foi possível alterar o painel", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setAlterando(null);
    }
  }

  function alternarAtivo(painel: PainelAdmin, ativo: boolean) {
    /* Ativar libera dados do ERP para quem tem permissão: passa por confirmação. */
    if (ativo) setAtivando(painel);
    else void salvarAtivo(painel, false);
  }

  async function reordenar(evento: DragEndEvent) {
    const { active, over } = evento;
    if (!over || active.id === over.id) return;

    const antigo = paineis.findIndex((painel) => painel.chave === active.id);
    const novo = paineis.findIndex((painel) => painel.chave === over.id);
    if (antigo === -1 || novo === -1) return;

    const reordenados = arrayMove(paineis, antigo, novo).map((painel, indice) => ({ ...painel, ordem: indice }));
    setPaineis(reordenados);

    const resultado = await reordenarPaineisBi(reordenados.map((painel) => painel.chave)).catch(() => null);
    if (!resultado?.ok) {
      onFeedback(
        "danger",
        "Não foi possível salvar a nova ordem",
        "A lista foi restaurada com os dados reais do servidor — tente reordenar novamente."
      );
      await recarregar();
    }
  }

  return (
    <Card
      title="Painéis"
      description="Painel inativo só aparece para administradores (com o selo DEV) — use para conferir os números antes de liberar. Arraste para mudar a ordem na vitrine."
    >
      {paineis.length === 0 ? (
        <EmptyState icon={<ChartPie size={28} />} title="Nenhum painel definido" />
      ) : (
        <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={reordenar}>
          <SortableContext items={paineis.map((painel) => painel.chave)} strategy={verticalListSortingStrategy}>
            <Table minWidth={760}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell aria-label="Ordem" />
                  <TableHeaderCell>Painel</TableHeaderCell>
                  <TableHeaderCell>Situação</TableHeaderCell>
                  <TableHeaderCell align="right">Com acesso</TableHeaderCell>
                  <TableHeaderCell align="right">Acessos (30 dias)</TableHeaderCell>
                  <TableHeaderCell>Último acesso</TableHeaderCell>
                  <TableHeaderCell aria-label="Abrir" />
                </TableRow>
              </TableHead>
              <TableBody>
                {paineis.map((painel) => (
                  <LinhaPainel
                    key={painel.chave}
                    painel={painel}
                    alterando={alterando === painel.chave}
                    onAlternarAtivo={alternarAtivo}
                  />
                ))}
              </TableBody>
            </Table>
          </SortableContext>
        </DndContext>
      )}

      <ConfirmDialog
        open={ativando !== null}
        title="Ativar painel?"
        variant="warning"
        message={
          ativando
            ? `"${ativando.titulo}" passa a aparecer para ${ativando.usuariosComAcesso} ${
                ativando.usuariosComAcesso === 1 ? "usuário liberado" : "usuários liberados"
              } em "Quem vê", com os dados do ERP.`
            : ""
        }
        confirmLabel="Ativar"
        loading={ativando ? alterando === ativando.chave : false}
        onConfirm={async () => {
          if (!ativando) return;
          await salvarAtivo(ativando, true);
          setAtivando(null);
        }}
        onClose={() => setAtivando(null)}
      />
    </Card>
  );
}

/* ---------------- Aba "Quem vê" ---------------- */

function AcessosPaineis({
  usuarios,
  paineis,
  permissoes,
  setPermissoes,
  empresasUsuarios,
  setEmpresasUsuarios,
  onFeedback,
}: {
  usuarios: PortalUsuarioAdmin[];
  paineis: PainelAdmin[];
  permissoes: PermissaoPainelBi[];
  setPermissoes: (atualizar: (atual: PermissaoPainelBi[]) => PermissaoPainelBi[]) => void;
  empresasUsuarios: EmpresasUsuarioBi[];
  setEmpresasUsuarios: (atualizar: (atual: EmpresasUsuarioBi[]) => EmpresasUsuarioBi[]) => void;
  onFeedback: FeedbackHandler;
}) {
  const [busca, setBusca] = useState("");
  const [usuarioSelecionadoId, setUsuarioSelecionadoId] = useState<string | null>(usuarios[0]?.id ?? null);
  const [alterando, setAlterando] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<{ usuario: PortalUsuarioAdmin; painel: PainelAdmin } | null>(null);

  const usuariosFiltrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    return termo ? usuarios.filter((usuario) => normalizar(usuario.nomeExibicao).includes(termo)) : usuarios;
  }, [busca, usuarios]);

  const usuarioSelecionado = usuarios.find((usuario) => usuario.id === usuarioSelecionadoId) ?? null;
  const areas = [...new Set(paineis.map((painel) => painel.area))];

  const mesmoId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const doUsuario = (usuarioId: string) => permissoes.filter((item) => mesmoId(item.usuarioId, usuarioId));
  const buscarPermissao = (usuarioId: string, chave: string) =>
    permissoes.find((item) => mesmoId(item.usuarioId, usuarioId) && item.painelChave === chave);

  async function alternar(usuario: PortalUsuarioAdmin, painel: PainelAdmin, marcar: boolean) {
    const chave = `${usuario.id}:${painel.chave}`;
    setAlterando(chave);
    try {
      if (marcar) {
        const resultado = await concederPainelBi(painel.chave, usuario.id);
        if (resultado.ok && resultado.data) {
          const nova = resultado.data;
          setPermissoes((atual) => [...atual, nova]);
        } else {
          onFeedback("danger", "Não foi possível liberar o painel", resultado.message ?? "Tente novamente em instantes.");
        }
      } else {
        const existente = buscarPermissao(usuario.id, painel.chave);
        if (!existente) return;
        const resultado = await revogarPainelBi(existente.id);
        if (resultado.ok) {
          setPermissoes((atual) => atual.filter((item) => item.id !== existente.id));
        } else {
          onFeedback("danger", "Não foi possível remover o acesso", resultado.message ?? "Tente novamente em instantes.");
        }
      }
    } finally {
      setAlterando(null);
    }
  }

  return (
    <Card
      title="Quem vê cada painel"
      description="Acesso por usuário, painel a painel. Administradores veem todos os painéis, inclusive os inativos. O usuário só enxerga o painel depois que ele estiver ativo."
    >
      <div className={styles.painelPermissoes}>
        <Stack gap={8}>
          <Input value={busca} placeholder="Buscar usuário" onChange={(evento) => setBusca(evento.target.value)} />
          <div className={styles.listaUsuarios}>
            {usuariosFiltrados.map((usuario) => (
              <button
                key={usuario.id}
                type="button"
                className={`${styles.usuarioItem} ${usuario.id === usuarioSelecionadoId ? styles.usuarioItemAtivo : ""}`}
                onClick={() => setUsuarioSelecionadoId(usuario.id)}
              >
                <span className={styles.usuarioItemNome}>{usuario.nomeExibicao}</span>
                <span>{doUsuario(usuario.id).length}</span>
              </button>
            ))}
          </div>
        </Stack>

        <div className={styles.painelPermissoesConteudo}>
          {usuarioSelecionado && (
            <Stack gap={16}>
              <p className={styles.usuarioSub}>
                Painéis liberados para <strong>{usuarioSelecionado.nomeExibicao}</strong>
                {usuarioSelecionado.ehAdministrador && " — já é administrador, então vê todos os painéis independente da seleção abaixo."}
              </p>

              {areas.map((area) => (
                <Stack key={area} gap={8}>
                  <strong>{area}</strong>
                  <Stack direction="row" gap={16} wrap>
                    {paineis
                      .filter((painel) => painel.area === area)
                      .map((painel) => {
                        const chave = `${usuarioSelecionado.id}:${painel.chave}`;
                        return (
                          <Checkbox
                            key={painel.chave}
                            label={painel.ativo ? painel.titulo : `${painel.titulo} (inativo)`}
                            checked={Boolean(buscarPermissao(usuarioSelecionado.id, painel.chave))}
                            disabled={alterando === chave}
                            onChange={(evento) => {
                              if (evento.target.checked) void alternar(usuarioSelecionado, painel, true);
                              else setRemovendo({ usuario: usuarioSelecionado, painel });
                            }}
                          />
                        );
                      })}
                  </Stack>
                </Stack>
              ))}

              <EmpresasDoUsuario
                key={usuarioSelecionado.id}
                usuario={usuarioSelecionado}
                empresas={
                  empresasUsuarios.find((item) => mesmoId(item.usuarioId, usuarioSelecionado.id))?.empresas ?? []
                }
                onSalvo={(empresas) =>
                  setEmpresasUsuarios((atual) => [
                    ...atual.filter((item) => !mesmoId(item.usuarioId, usuarioSelecionado.id)),
                    ...(empresas.length ? [{ usuarioId: usuarioSelecionado.id, empresas }] : []),
                  ])
                }
                onFeedback={onFeedback}
              />
            </Stack>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={removendo !== null}
        title="Remover acesso ao painel?"
        variant="warning"
        message={removendo ? `${removendo.usuario.nomeExibicao} deixa de ver o painel "${removendo.painel.titulo}".` : ""}
        confirmLabel="Remover"
        loading={removendo ? alterando === `${removendo.usuario.id}:${removendo.painel.chave}` : false}
        onConfirm={async () => {
          if (!removendo) return;
          await alternar(removendo.usuario, removendo.painel, false);
          setRemovendo(null);
        }}
        onClose={() => setRemovendo(null)}
      />
    </Card>
  );
}

/*
 * Restrição de empresa do usuário (vale para todos os painéis dele): o
 * servidor só consulta o ERP com essas empresas. Vazio = vê todas.
 */
function EmpresasDoUsuario({
  usuario,
  empresas,
  onSalvo,
  onFeedback,
}: {
  usuario: PortalUsuarioAdmin;
  empresas: number[];
  onSalvo: (empresas: number[]) => void;
  onFeedback: FeedbackHandler;
}) {
  const [selecao, setSelecao] = useState<string[]>(empresas.map(String));
  const [salvando, setSalvando] = useState(false);
  const alterado = [...selecao].sort().join(",") !== empresas.map(String).sort().join(",");

  async function salvar() {
    setSalvando(true);
    try {
      const codigos = selecao.map(Number);
      const resultado = await salvarEmpresasUsuarioBi(usuario.id, codigos);
      if (resultado.ok) {
        onSalvo(codigos);
        onFeedback("success", "Empresas salvas", resultado.message ?? usuario.nomeExibicao);
      } else {
        onFeedback("danger", "Não foi possível salvar as empresas", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Stack gap={8}>
      <strong>Empresas que pode ver</strong>
      <p className={styles.usuarioSub}>
        {usuario.ehAdministrador
          ? "Administrador vê todas as empresas, independente desta lista."
          : "Vale para todos os painéis deste usuário. Sem nenhuma marcada, vê todas."}
      </p>
      <Stack direction="row" gap={8} wrap>
        <div style={{ flex: "1 1 280px", maxWidth: 420 }}>
          <MultiSelect
            value={selecao}
            options={EMPRESAS_BI.map((empresa) => ({ value: String(empresa.codigo), label: empresa.nome }))}
            onValueChange={setSelecao}
            placeholder="Todas as empresas"
            resumoMultiplos={(quantidade) => `${quantidade} empresas`}
          />
        </div>
        <Button onClick={salvar} loading={salvando} disabled={!alterado || salvando}>
          Salvar empresas
        </Button>
      </Stack>
    </Stack>
  );
}
