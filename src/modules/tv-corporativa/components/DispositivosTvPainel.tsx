"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Pencil,
  Power,
  RefreshCw,
  RotateCw,
  ShieldOff,
  Trash2,
  Video,
} from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { NumberInput } from "@/components/ui/NumberInput";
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
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import {
  atualizarTerminal,
  enviarComandoAgente,
  excluirTerminal,
  listarGrades,
  listarTerminais,
  parearTerminal,
  revogarTerminal,
} from "../services/tvCorporativa.service";
import type { Empresa } from "@/modules/admin-permissoes/types/adminPermissoes.types";
import { listarEmpresas } from "@/modules/admin-permissoes/services/adminPermissoes.service";

import type { GradeTv, TerminalTv } from "../types/tvCorporativa.types";
import {
  estaAgenteOnline,
  estaOnline,
  formatarDataHora,
  formatarTempoRelativo,
  varianteStatusAgente,
} from "../utils/statusTerminal";
import { VisualizacaoAoVivoModal } from "./VisualizacaoAoVivoModal";

interface DispositivosTvPainelProps {
  onFeedback: FeedbackHandler;
}

export function DispositivosTvPainel({ onFeedback }: DispositivosTvPainelProps) {
  const [carregando, setCarregando] = useState(true);
  const [terminais, setTerminais] = useState<TerminalTv[]>([]);
  const [grades, setGrades] = useState<GradeTv[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);

  const [pareamentoAberto, setPareamentoAberto] = useState(false);
  const [codigoDigitado, setCodigoDigitado] = useState("");
  const [nomeDigitado, setNomeDigitado] = useState("");
  const [pareando, setPareando] = useState(false);

  const [terminalParaExcluir, setTerminalParaExcluir] = useState<TerminalTv | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [terminalParaRevogar, setTerminalParaRevogar] = useState<TerminalTv | null>(null);
  const [revogando, setRevogando] = useState(false);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [terminalParaVisualizar, setTerminalParaVisualizar] = useState<TerminalTv | null>(null);
  const [caminhoEditando, setCaminhoEditando] = useState<Record<string, string>>({});
  /* Tempo parado (s) sendo digitado -- só grava ao sair do campo. */
  const [inatividadeEditando, setInatividadeEditando] = useState<Record<string, string>>({});
  const [terminalParaReiniciar, setTerminalParaReiniciar] = useState<TerminalTv | null>(null);
  const [terminalParaDetalharAgente, setTerminalParaDetalharAgente] = useState<TerminalTv | null>(
    null
  );
  const [enviandoComandoId, setEnviandoComandoId] = useState<string | null>(null);
  const [terminalParaRenomear, setTerminalParaRenomear] = useState<TerminalTv | null>(null);
  const [nomeEditado, setNomeEditado] = useState("");
  const [renomeando, setRenomeando] = useState(false);

  async function carregarTudo() {
    const [listaTerminais, listaGrades, listaEmpresas] = await Promise.all([
      listarTerminais(),
      listarGrades(),
      listarEmpresas(),
    ]);
    setTerminais(listaTerminais);
    setGrades(listaGrades);
    setEmpresas(listaEmpresas);
  }

  useEffect(() => {
    let cancelado = false;

    async function carregar() {
      setCarregando(true);
      await carregarTudo();
      if (!cancelado) setCarregando(false);
    }

    carregar();
    const intervalo = setInterval(carregarTudo, 20000);

    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, []);

  async function handleParear() {
    setPareando(true);

    try {
      const resultado = await parearTerminal(codigoDigitado.trim(), nomeDigitado.trim());

      if (resultado.ok) {
        onFeedback("success", "Terminal pareado", resultado.message ?? "Terminal pareado.");
        setPareamentoAberto(false);
        setCodigoDigitado("");
        setNomeDigitado("");
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível parear",
          resultado.message ?? "Confira o código e tente novamente."
        );
      }
    } finally {
      setPareando(false);
    }
  }

  function abrirRenomear(terminal: TerminalTv) {
    setTerminalParaRenomear(terminal);
    setNomeEditado(terminal.nome ?? "");
  }

  async function handleRenomear() {
    if (!terminalParaRenomear) return;
    const nome = nomeEditado.trim();
    if (!nome) return;
    if (nome === terminalParaRenomear.nome) {
      setTerminalParaRenomear(null);
      return;
    }

    setRenomeando(true);

    try {
      const resultado = await atualizarTerminal(terminalParaRenomear.id, { nome });

      if (resultado.ok) {
        onFeedback("success", "Terminal renomeado", `Agora se chama "${nome}".`);
        setTerminalParaRenomear(null);
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível renomear",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } catch {
      onFeedback("danger", "Não foi possível renomear", "Tente novamente em instantes.");
    } finally {
      setRenomeando(false);
    }
  }

  async function handleRevogar() {
    if (!terminalParaRevogar) return;
    setRevogando(true);

    try {
      const resultado = await revogarTerminal(terminalParaRevogar.id);

      onFeedback(
        resultado.ok ? "success" : "danger",
        resultado.ok ? "Terminal revogado" : "Não foi possível revogar",
        resultado.message ?? "Tente novamente em instantes."
      );

      if (resultado.ok) await carregarTudo();
    } finally {
      setRevogando(false);
      setTerminalParaRevogar(null);
    }
  }

  async function handleExcluir() {
    if (!terminalParaExcluir) return;
    setExcluindo(true);

    try {
      const resultado = await excluirTerminal(terminalParaExcluir.id);

      onFeedback(
        resultado.ok ? "success" : "danger",
        resultado.ok ? "Terminal excluído" : "Não foi possível excluir",
        resultado.message ?? "Tente novamente em instantes."
      );

      if (resultado.ok) await carregarTudo();
    } finally {
      setExcluindo(false);
      setTerminalParaExcluir(null);
    }
  }

  async function handleAlterarGrade(terminal: TerminalTv, gradeId: string) {
    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, { gradeId: gradeId || null });

      if (resultado.ok) {
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível atribuir a grade",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleAlterarEmpresa(terminal: TerminalTv, empresa: string) {
    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, { empresa: empresa || null });

      if (resultado.ok) {
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível vincular a empresa",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleAlterarExibirCursor(terminal: TerminalTv, exibirCursor: boolean) {
    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, { exibirCursor });

      if (resultado.ok) {
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível atualizar o cursor",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleAlterarRecarregarInatividade(terminal: TerminalTv, recarregarInatividade: boolean) {
    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, { recarregarInatividade });

      if (resultado.ok) {
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível atualizar a recarga por inatividade",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } finally {
      setSalvandoId(null);
    }
  }

  function valorInatividade(terminal: TerminalTv): string {
    return inatividadeEditando[terminal.id] ?? String(terminal.inatividadeSegundos);
  }

  async function handleSalvarInatividade(terminal: TerminalTv) {
    const digitado = valorInatividade(terminal).trim();
    const limparEdicao = () =>
      setInatividadeEditando((atual) => {
        const copia = { ...atual };
        delete copia[terminal.id];
        return copia;
      });

    const segundos = Number(digitado);
    if (digitado === String(terminal.inatividadeSegundos)) {
      limparEdicao();
      return;
    }
    if (!Number.isInteger(segundos) || segundos < 10 || segundos > 86400) {
      onFeedback("danger", "Tempo parado inválido", "Use um número inteiro de 10 a 86400 segundos.");
      limparEdicao();
      return;
    }

    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, { inatividadeSegundos: segundos });

      if (resultado.ok) {
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível atualizar o tempo parado",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
      limparEdicao();
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleAlterarIntervalo(terminal: TerminalTv, valor: string) {
    const numero = Number(valor);
    if (!Number.isFinite(numero) || numero < 5) return;

    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, {
        intervaloAtualizacaoSegundos: numero,
      });

      if (resultado.ok) {
        await carregarTudo();
      } else {
        onFeedback(
          "danger",
          "Não foi possível atualizar o intervalo",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } finally {
      setSalvandoId(null);
    }
  }

  function valorCaminho(terminal: TerminalTv): string {
    return caminhoEditando[terminal.id] ?? terminal.caminhoInicial ?? "";
  }

  async function handleSalvarCaminho(terminal: TerminalTv) {
    const valorDigitado = valorCaminho(terminal).trim();
    if (valorDigitado === (terminal.caminhoInicial ?? "")) return;

    setSalvandoId(terminal.id);

    try {
      const resultado = await atualizarTerminal(terminal.id, {
        caminhoInicial: valorDigitado || null,
      });

      if (resultado.ok) {
        await carregarTudo();
        setCaminhoEditando((atual) => {
          const copia = { ...atual };
          delete copia[terminal.id];
          return copia;
        });
      } else {
        onFeedback(
          "danger",
          "Não foi possível atualizar a página inicial",
          resultado.message ?? "Tente novamente em instantes."
        );
      }
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleAtualizarAgente(terminal: TerminalTv) {
    setEnviandoComandoId(terminal.id);

    try {
      const resultado = await enviarComandoAgente(terminal.id, "atualizar_agente");

      onFeedback(
        resultado.ok ? "success" : "danger",
        resultado.ok ? "Comando enviado" : "Não foi possível enviar o comando",
        resultado.message ?? "Tente novamente em instantes."
      );
    } finally {
      setEnviandoComandoId(null);
    }
  }

  async function handleReiniciarMaquina() {
    if (!terminalParaReiniciar) return;
    setEnviandoComandoId(terminalParaReiniciar.id);

    try {
      const resultado = await enviarComandoAgente(terminalParaReiniciar.id, "reiniciar_maquina");

      onFeedback(
        resultado.ok ? "success" : "danger",
        resultado.ok ? "Comando enviado" : "Não foi possível enviar o comando",
        resultado.message ?? "Tente novamente em instantes."
      );
    } finally {
      setEnviandoComandoId(null);
      setTerminalParaReiniciar(null);
    }
  }

  if (carregando) {
    return <Loader label="Carregando terminais..." />;
  }

  const opcoesGrade = [
    { value: "", label: "Nenhuma" },
    ...grades.map((grade) => ({ value: grade.id, label: grade.nome })),
  ];

  const opcoesEmpresa = [
    { value: "", label: "Nenhuma" },
    ...empresas
      .filter((empresa) => empresa.codigo)
      .map((empresa) => ({ value: empresa.codigo as string, label: empresa.nome })),
  ];

  return (
    <Card
      title="Dispositivos"
      description="TVs pareadas com o portal — cada uma exibe a grade de programação atribuída."
      actions={
        <Stack direction="row" gap={8}>
          <Button variant="secondary" onClick={carregarTudo}>
            <RefreshCw size={15} />
            Atualizar
          </Button>
          <Button onClick={() => setPareamentoAberto(true)}>Parear terminal</Button>
        </Stack>
      }
    >
      {terminais.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 size={26} />}
          title="Nenhum terminal pareado ainda"
          description='Abra o player (/tv) numa TV e clique em "Parear terminal" com o código exibido na tela.'
        />
      ) : (
        <Table minWidth={1340}>
          <TableHead>
            <TableRow>
              <TableHeaderCell align="center">Status</TableHeaderCell>
              <TableHeaderCell>Nome</TableHeaderCell>
              <TableHeaderCell>Grade atribuída</TableHeaderCell>
              <TableHeaderCell>Empresa</TableHeaderCell>
              <TableHeaderCell align="center">Intervalo (s)</TableHeaderCell>
              <TableHeaderCell>Página inicial</TableHeaderCell>
              <TableHeaderCell align="center">Cursor</TableHeaderCell>
              <TableHeaderCell align="center">Recarregar parado</TableHeaderCell>
              <TableHeaderCell>Última atividade</TableHeaderCell>
              <TableHeaderCell>Agente</TableHeaderCell>
              <TableHeaderCell align="center">Ações</TableHeaderCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {terminais.map((terminal) => {
              const online = estaOnline(terminal);

              return (
                <TableRow key={terminal.id}>
                  <TableCell align="center">
                    <Badge variant={online ? "success" : "neutral"}>
                      {online ? "Online" : "Offline"}
                    </Badge>
                  </TableCell>

                  <TableCell>{terminal.nome ?? "—"}</TableCell>

                  <TableCell>
                    <Dropdown
                      value={terminal.gradeId ?? ""}
                      options={opcoesGrade}
                      onValueChange={(valor) => handleAlterarGrade(terminal, valor)}
                    />
                  </TableCell>

                  <TableCell>
                    <Dropdown
                      value={terminal.empresa ?? ""}
                      options={opcoesEmpresa}
                      onValueChange={(valor) => handleAlterarEmpresa(terminal, valor)}
                    />
                  </TableCell>

                  <TableCell align="center">
                    <div style={{ width: 90, margin: "0 auto" }}>
                      <NumberInput
                        value={String(terminal.intervaloAtualizacaoSegundos)}
                        min={5}
                        onChange={(event) => handleAlterarIntervalo(terminal, event.target.value)}
                        disabled={salvandoId === terminal.id}
                      />
                    </div>
                  </TableCell>

                  <TableCell>
                    <div style={{ width: 120 }}>
                      <Input
                        value={valorCaminho(terminal)}
                        placeholder="/tv"
                        onChange={(event) =>
                          setCaminhoEditando((atual) => ({
                            ...atual,
                            [terminal.id]: event.target.value,
                          }))
                        }
                        onBlur={() => handleSalvarCaminho(terminal)}
                        disabled={salvandoId === terminal.id}
                      />
                    </div>
                  </TableCell>

                  <TableCell align="center">
                    <Switch
                      label=""
                      compact
                      checked={terminal.exibirCursor}
                      disabled={salvandoId === terminal.id}
                      onChange={(event) =>
                        handleAlterarExibirCursor(terminal, event.target.checked)
                      }
                    />
                  </TableCell>

                  {/*
                    Ligado: se o terminal ficar esse tempo sem nenhuma entrada
                    (mouse, teclado, rolagem), o agente reabre o navegador -- uma vez,
                    e só conta de novo depois que alguém mexer.
                  */}
                  <TableCell align="center">
                    <Stack direction="row" gap={6} align="center" justify="center">
                      <Switch
                        label=""
                        compact
                        checked={terminal.recarregarInatividade}
                        disabled={salvandoId === terminal.id}
                        onChange={(event) =>
                          handleAlterarRecarregarInatividade(terminal, event.target.checked)
                        }
                      />
                      <div style={{ width: 84 }} title="Segundos sem mexer até recarregar">
                        <NumberInput
                          value={valorInatividade(terminal)}
                          min={10}
                          max={86400}
                          aria-label={`Segundos parado até recarregar ${terminal.nome ?? "o terminal"}`}
                          onChange={(event) =>
                            setInatividadeEditando((atual) => ({
                              ...atual,
                              [terminal.id]: event.target.value,
                            }))
                          }
                          onBlur={() => handleSalvarInatividade(terminal)}
                          disabled={salvandoId === terminal.id || !terminal.recarregarInatividade}
                        />
                      </div>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>s</span>
                    </Stack>
                  </TableCell>

                  <TableCell>
                    {terminal.ultimoHeartbeatEm
                      ? formatarTempoRelativo(terminal.ultimoHeartbeatEm)
                      : "Nunca"}
                  </TableCell>

                  <TableCell>
                    {!terminal.agenteUltimaVerificacaoEm ? (
                      <Badge variant="neutral">Sem agente</Badge>
                    ) : (
                      <Stack direction="row" gap={6} align="center">
                        {terminal.agenteSistemaOperacional && (
                          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {terminal.agenteSistemaOperacional === "windows" ? "Windows" : "Linux"}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setTerminalParaDetalharAgente(terminal)}
                          style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}
                        >
                          <Badge variant={varianteStatusAgente(terminal)}>
                            {estaAgenteOnline(terminal) ? "Online" : "Offline"}
                          </Badge>
                        </button>
                      </Stack>
                    )}
                  </TableCell>

                  <TableCell align="center">
                    <DropdownMenu
                      label={`Ações do terminal ${terminal.nome ?? ""}`.trim()}
                      items={[
                        {
                          value: "editar",
                          label: "Editar nome",
                          icon: <Pencil size={15} />,
                          onSelect: () => abrirRenomear(terminal),
                        },
                        {
                          value: "ao-vivo",
                          label: online ? "Ver ao vivo" : "Ver ao vivo (terminal offline)",
                          icon: <Video size={15} />,
                          disabled: !online,
                          onSelect: () => setTerminalParaVisualizar(terminal),
                        },
                        {
                          value: "atualizar-agente",
                          label: estaAgenteOnline(terminal)
                            ? "Atualizar agente"
                            : "Atualizar agente (agente offline)",
                          icon: <RotateCw size={15} />,
                          disabled: !estaAgenteOnline(terminal) || enviandoComandoId === terminal.id,
                          onSelect: () => void handleAtualizarAgente(terminal),
                        },
                        {
                          value: "reiniciar",
                          label: estaAgenteOnline(terminal)
                            ? "Reiniciar terminal"
                            : "Reiniciar terminal (agente offline)",
                          icon: <Power size={15} />,
                          danger: true,
                          separatorBefore: true,
                          disabled: !estaAgenteOnline(terminal) || enviandoComandoId === terminal.id,
                          onSelect: () => setTerminalParaReiniciar(terminal),
                        },
                        {
                          value: "revogar",
                          label: "Revogar pareamento",
                          icon: <ShieldOff size={15} />,
                          danger: true,
                          onSelect: () => setTerminalParaRevogar(terminal),
                        },
                        {
                          value: "excluir",
                          label: "Excluir terminal",
                          icon: <Trash2 size={15} />,
                          danger: true,
                          onSelect: () => setTerminalParaExcluir(terminal),
                        },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Modal
        open={pareamentoAberto}
        onClose={() => setPareamentoAberto(false)}
        title="Parear terminal"
        description="Digite o código de 6 dígitos exibido na tela do terminal e dê um nome pra ele."
      >
        <Stack gap={16}>
          <Field label="Código" htmlFor="tv-codigo-pareamento" required>
            <Input
              id="tv-codigo-pareamento"
              value={codigoDigitado}
              onChange={(event) => setCodigoDigitado(event.target.value)}
              placeholder="123456"
              maxLength={8}
            />
          </Field>

          <Field label="Nome do terminal" htmlFor="tv-nome-terminal" required>
            <Input
              id="tv-nome-terminal"
              value={nomeDigitado}
              onChange={(event) => setNomeDigitado(event.target.value)}
              placeholder="Ex: Recepção, Chão de fábrica"
            />
          </Field>

          <Stack direction="row" justify="end">
            <Button
              onClick={handleParear}
              loading={pareando}
              disabled={!codigoDigitado.trim() || !nomeDigitado.trim()}
            >
              Parear
            </Button>
          </Stack>
        </Stack>
      </Modal>

      <Modal
        open={terminalParaRenomear !== null}
        onClose={() => setTerminalParaRenomear(null)}
        title="Editar terminal"
        description="O nome só aparece no portal; a TV continua pareada e exibindo a mesma grade."
        size="small"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleRenomear();
          }}
        >
          <Stack gap={16}>
            <Field label="Nome do terminal" htmlFor="tv-renomear-terminal" required>
              <Input
                id="tv-renomear-terminal"
                value={nomeEditado}
                onChange={(event) => setNomeEditado(event.target.value)}
                placeholder="Ex: Recepção, Chão de fábrica"
                maxLength={150}
                autoFocus
              />
            </Field>

            <Stack direction="row" justify="end" gap={10}>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTerminalParaRenomear(null)}
                disabled={renomeando}
              >
                Cancelar
              </Button>
              <Button type="submit" loading={renomeando} disabled={!nomeEditado.trim()}>
                Salvar
              </Button>
            </Stack>
          </Stack>
        </form>
      </Modal>

      <ConfirmDialog
        open={terminalParaRevogar !== null}
        title="Revogar pareamento?"
        message={`O terminal "${terminalParaRevogar?.nome}" vai parar de conseguir buscar programação e vai precisar ser pareado de novo, com um código novo.`}
        confirmLabel="Revogar"
        variant="danger"
        loading={revogando}
        onClose={() => setTerminalParaRevogar(null)}
        onConfirm={handleRevogar}
      />

      <ConfirmDialog
        open={terminalParaExcluir !== null}
        title="Excluir terminal?"
        message={`O cadastro de "${terminalParaExcluir?.nome}" será apagado permanentemente. Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={excluindo}
        onClose={() => setTerminalParaExcluir(null)}
        onConfirm={handleExcluir}
      />

      <ConfirmDialog
        open={terminalParaReiniciar !== null}
        title="Reiniciar terminal?"
        message={`A máquina de "${terminalParaReiniciar?.nome}" vai reiniciar assim que o agente pegar o comando (até alguns minutos) — a tela fica fora do ar durante o processo.`}
        confirmLabel="Reiniciar"
        variant="danger"
        loading={enviandoComandoId === terminalParaReiniciar?.id}
        onClose={() => setTerminalParaReiniciar(null)}
        onConfirm={handleReiniciarMaquina}
      />

      <VisualizacaoAoVivoModal
        terminal={terminalParaVisualizar}
        onClose={() => setTerminalParaVisualizar(null)}
      />

      <Modal
        open={terminalParaDetalharAgente !== null}
        onClose={() => setTerminalParaDetalharAgente(null)}
        title={`Agente — ${terminalParaDetalharAgente?.nome ?? ""}`}
        size="small"
      >
        {terminalParaDetalharAgente && (
          <Stack gap={12}>
            <Stack direction="row" gap={8} align="center">
              <Badge variant={estaAgenteOnline(terminalParaDetalharAgente) ? "success" : "danger"}>
                {estaAgenteOnline(terminalParaDetalharAgente) ? "Online" : "Offline"}
              </Badge>
              <Badge variant={terminalParaDetalharAgente.agenteAtualizado ? "success" : "warning"}>
                {terminalParaDetalharAgente.agenteAtualizado ? "Atualizado" : "Desatualizado"}
              </Badge>
            </Stack>

            <Stack gap={4}>
              <span>
                <strong>Última verificação:</strong>{" "}
                {terminalParaDetalharAgente.agenteUltimaVerificacaoEm
                  ? formatarTempoRelativo(terminalParaDetalharAgente.agenteUltimaVerificacaoEm)
                  : "—"}
              </span>
              <span>
                <strong>Próxima sincronização:</strong>{" "}
                {terminalParaDetalharAgente.agenteProximaVerificacaoEm &&
                estaAgenteOnline(terminalParaDetalharAgente)
                  ? formatarDataHora(terminalParaDetalharAgente.agenteProximaVerificacaoEm)
                  : "—"}
              </span>
              <span>
                <strong>Sistema operacional:</strong>{" "}
                {terminalParaDetalharAgente.agenteSistemaOperacional === "windows"
                  ? "Windows"
                  : terminalParaDetalharAgente.agenteSistemaOperacional === "linux"
                    ? "Linux"
                    : "—"}
              </span>
              <span>
                <strong>IP:</strong> {terminalParaDetalharAgente.agenteIp ?? "—"}
              </span>
              <span>
                <strong>Conexão:</strong>{" "}
                {terminalParaDetalharAgente.agenteTipoConexao === "wifi"
                  ? `Wi-Fi${
                      terminalParaDetalharAgente.agenteWifiSsid
                        ? ` (${terminalParaDetalharAgente.agenteWifiSsid}${
                            terminalParaDetalharAgente.agenteWifiIntensidade !== null
                              ? `, ${terminalParaDetalharAgente.agenteWifiIntensidade}%`
                              : ""
                          })`
                        : ""
                    }`
                  : terminalParaDetalharAgente.agenteTipoConexao === "cabeada"
                    ? "Cabeada"
                    : terminalParaDetalharAgente.agenteTipoConexao === "desconectado"
                      ? "Desconectado"
                      : "—"}
              </span>
              <span>
                <strong>CPU:</strong>{" "}
                {terminalParaDetalharAgente.agenteCpuPercentual !== null
                  ? `${terminalParaDetalharAgente.agenteCpuPercentual.toFixed(1)}%`
                  : "—"}
              </span>
              <span>
                <strong>Memória:</strong>{" "}
                {terminalParaDetalharAgente.agenteMemoriaPercentual !== null
                  ? `${terminalParaDetalharAgente.agenteMemoriaPercentual.toFixed(1)}%`
                  : "—"}
              </span>
            </Stack>
          </Stack>
        )}
      </Modal>
    </Card>
  );
}
