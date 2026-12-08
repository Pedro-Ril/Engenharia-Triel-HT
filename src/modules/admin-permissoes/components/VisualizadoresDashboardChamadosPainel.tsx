"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Stack } from "@/components/ui/Stack";
import {
  adicionarVisualizadorDashboardChamados,
  listarVisualizadoresDashboardChamados,
  removerVisualizadorDashboardChamados,
} from "@/modules/chamados/services/chamados.service";
import type {
  SetorAceiteChamados,
  VisualizadorDashboardChamados,
} from "@/modules/chamados/types/chamados.types";

import type { PortalUsuarioAdmin } from "../types/adminPermissoes.types";
import type { FeedbackHandler } from "../types/toast.types";
import styles from "./AdminPermissoes.module.css";

interface VisualizadoresDashboardChamadosPainelProps {
  usuarios: PortalUsuarioAdmin[];
  /* Só os setores que aceitam chamados -- os outros não têm dashboard. */
  setores: SetorAceiteChamados[];
  onFeedback: FeedbackHandler;
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/*
 * Quem pode ver o dashboard de chamados sem ser atendente, setor a setor
 * (ver src/lib/chamados/visualizadores-dashboard.ts). Mesmo layout de
 * "Atendentes de chamados": usuário à esquerda, setores à direita.
 */
export function VisualizadoresDashboardChamadosPainel({
  usuarios,
  setores,
  onFeedback,
}: VisualizadoresDashboardChamadosPainelProps) {
  const [carregando, setCarregando] = useState(true);
  const [visualizadores, setVisualizadores] = useState<VisualizadorDashboardChamados[]>([]);
  const [busca, setBusca] = useState("");
  const [usuarioSelecionadoId, setUsuarioSelecionadoId] = useState<string | null>(usuarios[0]?.id ?? null);
  const [alterando, setAlterando] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<{
    usuario: PortalUsuarioAdmin;
    setor: SetorAceiteChamados;
  } | null>(null);

  useEffect(() => {
    let cancelado = false;

    listarVisualizadoresDashboardChamados()
      .then((lista) => {
        if (!cancelado) setVisualizadores(lista);
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });

    return () => {
      cancelado = true;
    };
  }, []);

  const usuariosFiltrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    if (!termo) return usuarios;
    return usuarios.filter((usuario) => normalizar(usuario.nomeExibicao).includes(termo));
  }, [busca, usuarios]);

  const usuarioSelecionado = usuarios.find((usuario) => usuario.id === usuarioSelecionadoId) ?? null;

  function liberadosDoUsuario(usuarioId: string) {
    return visualizadores.filter((item) => item.usuarioId.toLowerCase() === usuarioId.toLowerCase());
  }

  function buscarLiberacao(usuarioId: string, setorId: string) {
    return visualizadores.find(
      (item) =>
        item.usuarioId.toLowerCase() === usuarioId.toLowerCase() &&
        item.setorId.toLowerCase() === setorId.toLowerCase()
    );
  }

  async function alternar(usuario: PortalUsuarioAdmin, setor: SetorAceiteChamados, marcar: boolean) {
    const chave = `${usuario.id}:${setor.id}`;
    setAlterando(chave);

    try {
      if (marcar) {
        const resultado = await adicionarVisualizadorDashboardChamados({ usuarioId: usuario.id, setorId: setor.id });

        if (resultado.ok && resultado.data) {
          setVisualizadores((atual) => [...atual, resultado.data as VisualizadorDashboardChamados]);
        } else {
          onFeedback("danger", "Não foi possível liberar o dashboard", resultado.message ?? "Tente novamente em instantes.");
        }
      } else {
        const existente = buscarLiberacao(usuario.id, setor.id);
        if (!existente) return;

        const resultado = await removerVisualizadorDashboardChamados(existente.id);

        if (resultado.ok) {
          setVisualizadores((atual) => atual.filter((item) => item.id !== existente.id));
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
      title="Visualizadores do dashboard"
      description="Quem pode ver o dashboard de chamados (gráficos, indicadores e o relatório em PDF/Excel) dos setores marcados, sem ser atendente — não dá acesso à fila nem aos chamados. Atendentes já veem os setores que atendem; administradores veem todos."
    >
      {carregando ? (
        <Loader label="Carregando visualizadores..." />
      ) : setores.length === 0 ? (
        <EmptyState
          icon={<BarChart3 size={28} />}
          title="Nenhum setor aceita chamados"
          description='Habilite um setor em "Setores que aceitam chamados" acima.'
        />
      ) : (
        <div className={styles.painelPermissoes}>
          <Stack gap={8}>
            <Input
              value={busca}
              placeholder="Buscar usuário"
              onChange={(event) => setBusca(event.target.value)}
            />
            <div className={styles.listaUsuarios}>
              {usuariosFiltrados.map((usuario) => (
                <button
                  key={usuario.id}
                  type="button"
                  className={`${styles.usuarioItem} ${
                    usuario.id === usuarioSelecionadoId ? styles.usuarioItemAtivo : ""
                  }`}
                  onClick={() => setUsuarioSelecionadoId(usuario.id)}
                >
                  <span className={styles.usuarioItemNome}>{usuario.nomeExibicao}</span>
                  <span>{liberadosDoUsuario(usuario.id).length}</span>
                </button>
              ))}
            </div>
          </Stack>

          <div className={styles.painelPermissoesConteudo}>
            {usuarioSelecionado && (
              <Stack gap={16}>
                <p className={styles.usuarioSub}>
                  Dashboard dos setores para <strong>{usuarioSelecionado.nomeExibicao}</strong>
                  {usuarioSelecionado.ehAdministrador &&
                    " — já é administrador, então vê todos os setores independente da seleção abaixo."}
                </p>

                <Stack direction="row" gap={16} wrap>
                  {setores.map((setor) => {
                    const chave = `${usuarioSelecionado.id}:${setor.id}`;

                    return (
                      <Checkbox
                        key={setor.id}
                        label={setor.nome}
                        checked={Boolean(buscarLiberacao(usuarioSelecionado.id, setor.id))}
                        disabled={alterando === chave}
                        onChange={(event) => {
                          if (event.target.checked) {
                            alternar(usuarioSelecionado, setor, true);
                          } else {
                            setRemovendo({ usuario: usuarioSelecionado, setor });
                          }
                        }}
                      />
                    );
                  })}
                </Stack>
              </Stack>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={removendo !== null}
        title="Remover acesso ao dashboard?"
        variant="warning"
        message={
          removendo
            ? `${removendo.usuario.nomeExibicao} deixa de ver o dashboard de chamados do setor "${removendo.setor.nome}".`
            : ""
        }
        confirmLabel="Remover"
        loading={removendo ? alterando === `${removendo.usuario.id}:${removendo.setor.id}` : false}
        onConfirm={async () => {
          if (!removendo) return;
          await alternar(removendo.usuario, removendo.setor, false);
          setRemovendo(null);
        }}
        onClose={() => setRemovendo(null)}
      />
    </Card>
  );
}
