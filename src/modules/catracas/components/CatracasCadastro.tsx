"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, DoorOpen, Pencil, Plus, RefreshCw, Square, Trash2, UserCheck, Users } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormGrid } from "@/components/ui/FormGrid";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { NumberInput } from "@/components/ui/NumberInput";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Stack } from "@/components/ui/Stack";
import { Switch } from "@/components/ui/Switch";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import {
  atualizarCatracaAdmin,
  cancelarSincronizacaoCatracaAdmin,
  coletarPassagensCatracaAdmin,
  criarCatracaAdmin,
  excluirCatracaAdmin,
  listarCatracasAdmin,
  listarEmpresasParaCatraca,
  sincronizarCatracaAdmin,
  testarConexaoCatracaAdmin,
} from "../services/catracas-admin.service";
import type { Catraca, ResultadoTesteCatraca } from "../types/catracas.types";
import styles from "./Catracas.module.css";
import { CatracasPessoas } from "./CatracasPessoas";
import { CatracasSincronizarPessoas } from "./CatracasSincronizarPessoas";

interface CatracasCadastroProps {
  onFeedback: FeedbackHandler;
}

function formInicial() {
  return {
    nome: "",
    host: "",
    usuario: "",
    senha: "",
    intervalo: "60",
    intervaloPassagens: "5",
    empresas: [] as string[],
  };
}

function formatarData(valor: string | null): string {
  return valor ? new Date(valor).toLocaleString("pt-BR") : "—";
}

export function CatracasCadastro({ onFeedback }: CatracasCadastroProps) {
  const [catracas, setCatracas] = useState<Catraca[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [empresas, setEmpresas] = useState<{ codigo: string; nome: string }[]>([]);

  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<Catraca | null>(null);
  const [form, setForm] = useState(formInicial());
  const [testando, setTestando] = useState(false);
  const [teste, setTeste] = useState<ResultadoTesteCatraca | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);

  const [excluindo, setExcluindo] = useState<Catraca | null>(null);
  const [sincronizando, setSincronizando] = useState<Catraca | null>(null);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [coletandoId, setColetandoId] = useState<string | null>(null);

  const [pessoasDe, setPessoasDe] = useState<Catraca | null>(null);
  const [escolherPessoasDe, setEscolherPessoasDe] = useState<Catraca | null>(null);

  const carregar = useCallback(async () => {
    const resposta = await listarCatracasAdmin();
    if (resposta.ok && resposta.data) setCatracas(resposta.data);
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
    listarEmpresasParaCatraca().then(setEmpresas);
  }, [carregar]);

  /* Enquanto alguma sincronização roda, atualiza a lista a cada 3 s. */
  const algumaEmAndamento = catracas.some((catraca) => catraca.emAndamento);
  useEffect(() => {
    if (!algumaEmAndamento) return;
    const timer = setInterval(carregar, 3000);
    return () => clearInterval(timer);
  }, [algumaEmAndamento, carregar]);

  const nomeEmpresa = (codigo: string) => empresas.find((empresa) => empresa.codigo === codigo)?.nome ?? `Empresa ${codigo}`;

  function abrirNova() {
    setEditando(null);
    setForm(formInicial());
    setTeste(null);
    setErroForm(null);
    setModalAberto(true);
  }

  function abrirEdicao(catraca: Catraca) {
    setEditando(catraca);
    setForm({
      nome: catraca.nome,
      host: catraca.host,
      usuario: catraca.usuario,
      senha: "",
      intervalo: catraca.intervaloMinutos ? String(catraca.intervaloMinutos) : "",
      intervaloPassagens: catraca.intervaloPassagensMinutos ? String(catraca.intervaloPassagensMinutos) : "",
      empresas: catraca.empresas,
    });
    setTeste(null);
    setErroForm(null);
    setModalAberto(true);
  }

  function atualizarConexao(campo: "host" | "usuario" | "senha", valor: string) {
    setForm((atual) => ({ ...atual, [campo]: valor }));
    setTeste(null);
  }

  async function handleTestar() {
    setTestando(true);
    setTeste(null);
    try {
      const resposta = await testarConexaoCatracaAdmin({
        id: editando?.id,
        host: form.host,
        usuario: form.usuario,
        senha: form.senha.trim() || undefined,
      });
      setTeste(
        resposta.ok && resposta.data
          ? resposta.data
          : { sucesso: false, mensagem: resposta.message ?? "Não foi possível testar.", info: null }
      );
    } finally {
      setTestando(false);
    }
  }

  const conexaoMudou =
    !editando || form.host !== editando.host || form.usuario !== editando.usuario || form.senha.trim() !== "";

  async function handleSalvar() {
    setSalvando(true);
    setErroForm(null);
    try {
      const intervalo = form.intervalo.trim() ? Number(form.intervalo) : null;
      const dados = {
        nome: form.nome,
        host: form.host,
        usuario: form.usuario,
        senha: form.senha.trim() || null,
        intervaloMinutos: intervalo,
        intervaloPassagensMinutos: form.intervaloPassagens.trim() ? Number(form.intervaloPassagens) : null,
        empresas: form.empresas,
      };
      const resposta = editando ? await atualizarCatracaAdmin(editando.id, dados) : await criarCatracaAdmin(dados);

      if (resposta.ok && resposta.data) {
        setModalAberto(false);
        await carregar();
        onFeedback("success", editando ? "Catraca atualizada" : "Catraca cadastrada", `"${resposta.data.nome}" foi salva.`);
      } else {
        setErroForm(resposta.message ?? "Não foi possível salvar.");
      }
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivo(catraca: Catraca, ativo: boolean) {
    const resposta = await atualizarCatracaAdmin(catraca.id, { ativo });
    if (resposta.ok && resposta.data) {
      setCatracas((atual) => atual.map((item) => (item.id === catraca.id ? (resposta.data as Catraca) : item)));
    } else {
      onFeedback("danger", "Não foi possível atualizar", resposta.message ?? "Tente novamente.");
    }
  }

  async function confirmarSincronizacao() {
    if (!sincronizando) return;
    const catraca = sincronizando;
    setSincronizando(null);
    setAcaoId(catraca.id);
    try {
      const resposta = await sincronizarCatracaAdmin(catraca.id);
      if (resposta.ok) {
        onFeedback("success", "Sincronização iniciada", `Acompanhe "${catraca.nome}" aqui e na aba Histórico.`);
        await carregar();
      } else {
        onFeedback("danger", "Não foi possível sincronizar", resposta.message ?? "Tente novamente.");
      }
    } finally {
      setAcaoId(null);
    }
  }

  async function coletarPassagens(catraca: Catraca) {
    setColetandoId(catraca.id);
    try {
      const resposta = await coletarPassagensCatracaAdmin(catraca.id);
      if (resposta.ok) {
        onFeedback("success", "Passagens coletadas", `"${catraca.nome}": ${resposta.message ?? ""}`);
        await carregar();
      } else {
        onFeedback("danger", "Não foi possível coletar", resposta.message ?? "Tente novamente.");
      }
    } finally {
      setColetandoId(null);
    }
  }

  async function cancelar(catraca: Catraca) {
    setAcaoId(catraca.id);
    try {
      const resposta = await cancelarSincronizacaoCatracaAdmin(catraca.id);
      onFeedback(resposta.ok ? "success" : "danger", resposta.ok ? "Cancelamento pedido" : "Não foi possível cancelar", resposta.message ?? "");
      await carregar();
    } finally {
      setAcaoId(null);
    }
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    const resposta = await excluirCatracaAdmin(excluindo.id);
    if (resposta.ok) {
      setCatracas((atual) => atual.filter((item) => item.id !== excluindo.id));
      onFeedback("success", "Catraca removida", `"${excluindo.nome}" saiu do portal.`);
    } else {
      onFeedback("danger", "Não foi possível excluir", resposta.message ?? "Tente novamente.");
    }
    setExcluindo(null);
  }

  function abrirPessoas(catraca: Catraca) {
    setPessoasDe(catraca);
  }

  const podeSalvar =
    form.nome.trim() &&
    form.host.trim() &&
    form.usuario.trim() &&
    (editando || form.senha.trim()) &&
    form.empresas.length > 0 &&
    (!conexaoMudou || teste?.sucesso) &&
    !testando;

  return (
    <Stack gap={20}>
      <Card
        title="Catracas"
        description="Catracas Topdata que recebem os colaboradores ativos do SIA (cartão e digitais) das empresas escolhidas. Cartões cadastrados à mão na catraca não são alterados."
        actions={
          <Button onClick={abrirNova}>
            <Plus size={16} />
            Adicionar catraca
          </Button>
        }
      >
        <Stack gap={16}>
          {carregando ? (
            <Loader label="Carregando catracas..." />
          ) : catracas.length === 0 ? (
            <EmptyState icon={<DoorOpen size={28} />} title="Nenhuma catraca cadastrada" />
          ) : (
            <Table minWidth={980}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Catraca</TableHeaderCell>
                  <TableHeaderCell>Empresas</TableHeaderCell>
                  <TableHeaderCell>Na catraca</TableHeaderCell>
                  <TableHeaderCell>Última sincronização</TableHeaderCell>
                  <TableHeaderCell align="center">Ativa</TableHeaderCell>
                  <TableHeaderCell align="center">Ações</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {catracas.map((catraca) => (
                  <TableRow key={catraca.id}>
                    <TableCell>
                      <div>{catraca.nome}</div>
                      <div className={styles.textoSecundario}>
                        {catraca.host}
                        {catraca.numeroSerie ? ` · série ${catraca.numeroSerie}` : ""}
                        {catraca.versaoFirmware ? ` · fw ${catraca.versaoFirmware}` : ""}
                      </div>
                    </TableCell>
                    <TableCell>
                      {catraca.empresas.map(nomeEmpresa).join(", ")}
                      <div className={styles.textoSecundario}>
                        Pessoas: {catraca.intervaloMinutos ? `a cada ${catraca.intervaloMinutos} min` : "só manual"}
                        {" · "}
                        Passagens:{" "}
                        {catraca.intervaloPassagensMinutos
                          ? `a cada ${catraca.intervaloPassagensMinutos} min`
                          : catraca.intervaloMinutos
                            ? "junto com as pessoas"
                            : "só manual"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className={styles.numeros}>
                        <Badge variant="neutral">{catraca.totalPessoas} pessoas</Badge>
                        <Badge variant="info">{catraca.totalComDigital} com digital</Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      {catraca.emAndamento ? (
                        <Badge variant="warning">Sincronizando...</Badge>
                      ) : catraca.ultimoErro ? (
                        <Badge variant="danger">Falhou</Badge>
                      ) : catraca.ultimaSincronizacaoEm ? (
                        <Badge variant="success">OK</Badge>
                      ) : (
                        <Badge variant="neutral">Nunca</Badge>
                      )}
                      <div className={styles.textoSecundario}>Pessoas: {formatarData(catraca.ultimaSincronizacaoEm)}</div>
                      <div className={styles.textoSecundario}>Passagens: {formatarData(catraca.ultimaColetaEm)}</div>
                      {catraca.ultimoErro && <p className={styles.textoErro}>{catraca.ultimoErro}</p>}
                    </TableCell>
                    <TableCell align="center">
                      <div className={styles.centro}>
                        <Switch
                          label=""
                          compact
                          checked={catraca.ativo}
                          onChange={(event) => alternarAtivo(catraca, event.target.checked)}
                        />
                      </div>
                    </TableCell>
                    <TableCell align="center">
                      <div className={styles.centro}>
                        <DropdownMenu
                          label={`Ações da catraca ${catraca.nome}`}
                          items={[
                            catraca.emAndamento
                              ? {
                                  value: "cancelar",
                                  label: acaoId === catraca.id ? "Cancelando..." : "Cancelar sincronização",
                                  icon: <Square size={15} />,
                                  danger: true,
                                  disabled: acaoId === catraca.id,
                                  onSelect: () => cancelar(catraca),
                                }
                              : {
                                  value: "sincronizar",
                                  label: acaoId === catraca.id ? "Iniciando..." : "Sincronizar agora",
                                  icon: <RefreshCw size={15} />,
                                  disabled: acaoId === catraca.id,
                                  onSelect: () => setSincronizando(catraca),
                                },
                            {
                              value: "passagens",
                              label: coletandoId === catraca.id ? "Coletando passagens..." : "Coletar só as passagens agora",
                              icon: <Download size={15} />,
                              disabled: catraca.emAndamento || coletandoId === catraca.id,
                              onSelect: () => coletarPassagens(catraca),
                            },
                            {
                              value: "escolhidas",
                              label: "Sincronizar pessoas escolhidas",
                              icon: <UserCheck size={15} />,
                              disabled: catraca.emAndamento,
                              onSelect: () => setEscolherPessoasDe(catraca),
                            },
                            {
                              value: "pessoas",
                              label: "Pessoas na catraca",
                              icon: <Users size={15} />,
                              separatorBefore: true,
                              onSelect: () => abrirPessoas(catraca),
                            },
                            {
                              value: "editar",
                              label: "Editar catraca",
                              icon: <Pencil size={15} />,
                              onSelect: () => abrirEdicao(catraca),
                            },
                            {
                              value: "excluir",
                              label: "Excluir catraca",
                              icon: <Trash2 size={15} />,
                              danger: true,
                              separatorBefore: true,
                              onSelect: () => setExcluindo(catraca),
                            },
                          ]}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Stack>
      </Card>

      <Modal
        open={modalAberto}
        title={editando ? `Editar "${editando.nome}"` : "Adicionar catraca"}
        onClose={() => setModalAberto(false)}
        footer={
          <Stack direction="row" justify="end" gap={10}>
            <Button variant="secondary" onClick={() => setModalAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSalvar} loading={salvando} disabled={!podeSalvar}>
              Salvar
            </Button>
          </Stack>
        }
      >
        <Stack gap={16}>
          <FormGrid columns={2}>
            <Field label="Nome">
              <Input
                value={form.nome}
                onChange={(event) => setForm((atual) => ({ ...atual, nome: event.target.value }))}
                placeholder="Portaria principal"
              />
            </Field>
            <Field label="Host/IP">
              <Input
                value={form.host}
                onChange={(event) => atualizarConexao("host", event.target.value)}
                placeholder="192.168.5.92"
              />
            </Field>
          </FormGrid>

          <FormGrid columns={2}>
            <Field label="Usuário da catraca">
              <Input value={form.usuario} onChange={(event) => atualizarConexao("usuario", event.target.value)} />
            </Field>
            <Field label="Senha" hint={editando ? "em branco mantém a senha salva" : "obrigatória"}>
              <PasswordInput
                autoComplete="new-password"
                placeholder={editando ? "••••••••" : ""}
                value={form.senha}
                onChange={(event) => atualizarConexao("senha", event.target.value)}
              />
            </Field>
          </FormGrid>

          <Field label="Empresas" hint="colaboradores ativos destas empresas vão para a catraca">
            <MultiSelect
              value={form.empresas}
              options={empresas.map((empresa) => ({
                value: empresa.codigo,
                label: `${empresa.codigo} · ${empresa.nome}`,
              }))}
              onValueChange={(valor) => setForm((atual) => ({ ...atual, empresas: valor }))}
              placeholder="Escolha as empresas"
            />
          </Field>

          <FormGrid columns={2}>
            <Field label="Sincronizar pessoas a cada (min)" hint="5 a 1440, também coleta as passagens; vazio = só pelo botão">
              <NumberInput
                value={form.intervalo}
                onChange={(event) => setForm((atual) => ({ ...atual, intervalo: event.target.value }))}
              />
            </Field>
            <Field label="Coletar passagens a cada (min)" hint="1 a 1440, só os eventos; vazio = junto com as pessoas">
              <NumberInput
                value={form.intervaloPassagens}
                onChange={(event) => setForm((atual) => ({ ...atual, intervaloPassagens: event.target.value }))}
              />
            </Field>
          </FormGrid>

          {teste && (
            <Alert variant={teste.sucesso ? "success" : "danger"}>
              {teste.mensagem}
              {teste.info && ` Firmware ${teste.info.versaoFirmware}, cartão de ${teste.info.digitosCartao} dígitos, ${teste.info.moduloBiometrico ? "com" : "sem"} leitor biométrico.`}
            </Alert>
          )}
          {conexaoMudou && !teste && (
            <Alert variant="info">Teste a conexão antes de salvar: o portal só grava se conseguir entrar na catraca.</Alert>
          )}
          {erroForm && <Alert variant="danger">{erroForm}</Alert>}

          <Stack direction="row" justify="end">
            <Button
              variant="secondary"
              onClick={handleTestar}
              loading={testando}
              disabled={!form.host.trim() || !form.usuario.trim() || (!form.senha.trim() && !editando)}
            >
              Testar conexão
            </Button>
          </Stack>
        </Stack>
      </Modal>

      {pessoasDe && (
        <CatracasPessoas
          catraca={pessoasDe}
          nomeEmpresa={nomeEmpresa}
          onClose={() => setPessoasDe(null)}
          onFeedback={onFeedback}
        />
      )}

      {escolherPessoasDe && (
        <CatracasSincronizarPessoas
          catraca={escolherPessoasDe}
          onClose={() => setEscolherPessoasDe(null)}
          onConcluido={carregar}
        />
      )}

      <ConfirmDialog
        open={Boolean(sincronizando)}
        title="Sincronizar agora?"
        message={
          sincronizando
            ? `O portal vai enviar para "${sincronizando.nome}" os colaboradores ativos com cartão (e digitais) do SIA, remover quem ele mesmo enviou e saiu do SIA, e coletar as passagens. Pode levar alguns minutos.`
            : ""
        }
        confirmLabel="Sincronizar"
        onConfirm={confirmarSincronizacao}
        onClose={() => setSincronizando(null)}
      />

      <ConfirmDialog
        open={Boolean(excluindo)}
        title="Excluir catraca?"
        variant="danger"
        message={
          excluindo
            ? `"${excluindo.nome}" sai do portal junto com o histórico de execuções e as passagens já coletadas. Nada é apagado no equipamento: os cadastros e digitais continuam nele.`
            : ""
        }
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
        onClose={() => setExcluindo(null)}
      />
    </Stack>
  );
}
