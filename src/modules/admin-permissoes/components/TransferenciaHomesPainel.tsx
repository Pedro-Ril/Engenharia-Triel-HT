"use client";

import { useEffect, useMemo, useState } from "react";
import { Folder, FolderSearch, Pencil, RefreshCw } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Stack } from "@/components/ui/Stack";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

import { buscarVinculosHome, vincularPastaHome } from "../services/adminPermissoes.service";
import type { VinculoHomeUsuario, VinculosHome } from "../types/adminPermissoes.types";
import type { FeedbackHandler } from "../types/toast.types";
import styles from "./TransferenciaHomesPainel.module.css";

const ITENS_POR_PAGINA = 10;

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function pastaEfetiva(usuario: VinculoHomeUsuario): string | null {
  if (usuario.pastaVinculada) return usuario.vinculoQuebrado ? null : usuario.pastaVinculada;
  return usuario.pastaAutomatica;
}

function SituacaoPasta({ usuario }: { usuario: VinculoHomeUsuario }) {
  if (usuario.vinculoQuebrado) return <Badge variant="danger">Pasta sumiu</Badge>;
  if (usuario.pastaVinculada) return <Badge variant="info">Manual</Badge>;
  if (usuario.pastaAutomatica) return <Badge variant="success">Automática</Badge>;
  return <Badge variant="warning">Sem pasta</Badge>;
}

/*
 * Vínculo usuário -> pasta pessoal (home). A pasta no NAS tem o nome da
 * pessoa ("Pedro Ril"), não o login; o portal tenta achar pelo nome do
 * AD e, quando não acha (ou acha errado), o admin vincula aqui.
 */
export function TransferenciaHomesPainel({ onFeedback }: { onFeedback: FeedbackHandler }) {
  const [carregando, setCarregando] = useState(true);
  const [dados, setDados] = useState<VinculosHome | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [soSemPasta, setSoSemPasta] = useState(false);
  const [pagina, setPagina] = useState(1);

  const [editando, setEditando] = useState<VinculoHomeUsuario | null>(null);
  const [pastaEscolhida, setPastaEscolhida] = useState<string | null>(null);
  const [buscaPasta, setBuscaPasta] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const resultado = await buscarVinculosHome();
      if (resultado.ok) {
        setDados(resultado.data ?? null);
      } else {
        setErro(resultado.message ?? "Não foi possível listar as pastas pessoais.");
      }
    } catch {
      setErro("Não foi possível listar as pastas pessoais.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusca(buscaDigitada);
      setPagina(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  /* A pasta escolhida fica sempre no topo da lista, mesmo fora do filtro. */
  const pastasFiltradas = useMemo(() => {
    const termo = normalizar(buscaPasta);
    const achadas = (dados?.pastas ?? []).filter((pasta) => !termo || normalizar(pasta).includes(termo));
    const lista = pastaEscolhida ? [pastaEscolhida, ...achadas.filter((pasta) => pasta !== pastaEscolhida)] : achadas;
    return lista.slice(0, 100);
  }, [dados, buscaPasta, pastaEscolhida]);

  const filtrados = useMemo(() => {
    const termo = normalizar(busca);
    return (dados?.usuarios ?? []).filter((usuario) => {
      if (soSemPasta && pastaEfetiva(usuario)) return false;
      if (!termo) return true;
      return (
        normalizar(usuario.nomeExibicao).includes(termo) ||
        normalizar(usuario.samAccountName).includes(termo) ||
        normalizar(pastaEfetiva(usuario) ?? "").includes(termo)
      );
    });
  }, [dados, busca, soSemPasta]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / ITENS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const daPagina = filtrados.slice((paginaAtual - 1) * ITENS_POR_PAGINA, paginaAtual * ITENS_POR_PAGINA);

  const semPasta = (dados?.usuarios ?? []).filter((usuario) => !pastaEfetiva(usuario)).length;
  const manuais = (dados?.usuarios ?? []).filter((usuario) => usuario.pastaVinculada).length;

  function abrirEdicao(usuario: VinculoHomeUsuario) {
    setEditando(usuario);
    setPastaEscolhida(pastaEfetiva(usuario));
    setBuscaPasta("");
  }

  async function salvar(pasta: string | null) {
    if (!editando) return;
    setSalvando(true);
    try {
      const resultado = await vincularPastaHome(editando.usuarioId, pasta);
      if (resultado.ok) {
        onFeedback(
          "success",
          pasta ? "Pasta vinculada" : "Vínculo removido",
          pasta
            ? `${editando.nomeExibicao} → ${pasta}`
            : `${editando.nomeExibicao} volta a usar a pasta achada pelo nome.`
        );
        setEditando(null);
        await carregar();
      } else {
        onFeedback("danger", "Não foi possível salvar", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card
      title="Pastas pessoais (home)"
      description="Pasta de cada usuário em que caem os envios com 'Salvar na minha pasta pessoal'. O portal acha pelo nome do AD; vincule à mão quem ficou sem pasta ou com a pasta errada."
    >
      {carregando && !dados ? (
        <Loader label="Lendo as pastas pessoais..." />
      ) : erro ? (
        <Alert variant="danger">{erro}</Alert>
      ) : !dados ? (
        <EmptyState
          icon={<FolderSearch size={28} />}
          title="Pasta das homes não configurada"
          description="Preencha a pasta das homes acima e salve."
        />
      ) : (
        <Stack gap={16}>
          <Stack direction="row" gap={12} align="center" wrap>
            <span>
              <strong>{dados.usuarios.length}</strong> usuários ativos · <strong>{dados.pastas.length}</strong> pastas em{" "}
              {dados.pastaHomes} · <strong>{manuais}</strong> vinculado{manuais === 1 ? "" : "s"} à mão ·{" "}
              <strong>{semPasta}</strong> sem pasta
            </span>
            <Button variant="secondary" onClick={() => void carregar()} loading={carregando}>
              <RefreshCw size={14} />
              Atualizar
            </Button>
          </Stack>

          <Stack direction="row" gap={16} align="center" wrap>
            <Input
              placeholder="Buscar por nome, login ou pasta"
              value={buscaDigitada}
              onChange={(event) => setBuscaDigitada(event.target.value)}
            />
            <Checkbox
              label="Só quem está sem pasta"
              checked={soSemPasta}
              onChange={(event) => {
                setSoSemPasta(event.target.checked);
                setPagina(1);
              }}
            />
          </Stack>

          {filtrados.length === 0 ? (
            <EmptyState icon={<FolderSearch size={28} />} title="Nenhum usuário encontrado" />
          ) : (
            <>
              <Table minWidth={640}>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Usuário</TableHeaderCell>
                    <TableHeaderCell>Pasta</TableHeaderCell>
                    <TableHeaderCell align="center">Situação</TableHeaderCell>
                    <TableHeaderCell align="center">Ações</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {daPagina.map((usuario) => (
                    <TableRow key={usuario.usuarioId}>
                      <TableCell>
                        <strong>{usuario.nomeExibicao}</strong>
                        <div>{usuario.samAccountName}</div>
                      </TableCell>
                      <TableCell>
                        {pastaEfetiva(usuario) ?? (usuario.vinculoQuebrado ? usuario.pastaVinculada : "—")}
                      </TableCell>
                      <TableCell align="center">
                        <SituacaoPasta usuario={usuario} />
                      </TableCell>
                      <TableCell align="center">
                        <IconButton
                          icon={<Pencil size={15} />}
                          label="Vincular pasta"
                          size="small"
                          onClick={() => abrirEdicao(usuario)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination page={paginaAtual} totalPages={totalPaginas} onPageChange={setPagina} />
            </>
          )}
        </Stack>
      )}

      <Modal
        open={editando !== null}
        title="Vincular pasta pessoal"
        description={editando ? `${editando.nomeExibicao} (${editando.samAccountName})` : undefined}
        onClose={() => setEditando(null)}
        footer={
          <Stack direction="row" justify="end" gap={10} wrap>
            {editando?.pastaVinculada && (
              <Button variant="secondary" onClick={() => void salvar(null)} disabled={salvando}>
                Voltar ao automático
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditando(null)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={() => void salvar(pastaEscolhida)} loading={salvando} disabled={!pastaEscolhida}>
              Vincular
            </Button>
          </Stack>
        }
      >
        <Stack gap={12}>
          {editando && (
            <span>
              Pelo nome do AD: <strong>{editando.pastaAutomatica ?? "nenhuma pasta encontrada"}</strong>
            </span>
          )}
          <Field label="Pasta" htmlFor="pastaHomeVinculo">
            <Input
              id="pastaHomeVinculo"
              placeholder="Digite parte do nome da pasta"
              value={buscaPasta}
              onChange={(event) => setBuscaPasta(event.target.value)}
            />
          </Field>
          {/* Lista dentro do próprio Modal: um menu suspenso ficaria cortado pelo corpo do Modal. */}
          <div className={styles.listaPastas} role="listbox" aria-label="Pastas">
            {pastasFiltradas.length === 0 ? (
              <span className={styles.semPastas}>Nenhuma pasta com esse nome.</span>
            ) : (
              pastasFiltradas.map((pasta) => (
                <button
                  key={pasta}
                  type="button"
                  role="option"
                  aria-selected={pastaEscolhida === pasta}
                  className={`${styles.opcaoPasta} ${pastaEscolhida === pasta ? styles.opcaoPastaAtiva : ""}`}
                  onClick={() => setPastaEscolhida(pasta)}
                >
                  <Folder size={14} />
                  {pasta}
                </button>
              ))
            )}
          </div>
        </Stack>
      </Modal>
    </Card>
  );
}
