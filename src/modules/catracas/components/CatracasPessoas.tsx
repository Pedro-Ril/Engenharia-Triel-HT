"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileText, Users } from "lucide-react";

import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Dropdown } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { listarPessoasCatracaAdmin } from "../services/catracas-admin.service";
import type { Catraca, PessoaCatraca } from "../types/catracas.types";
import { exportarPessoasExcel, exportarPessoasPdf, type FiltroAplicado } from "../utils/exportarCatracas";
import styles from "./Catracas.module.css";

const POR_PAGINA = 20;

type FiltroDigital = "" | "com" | "sem";

interface CatracasPessoasProps {
  catraca: Catraca;
  nomeEmpresa: (codigo: string) => string;
  onClose: () => void;
  onFeedback: FeedbackHandler;
}

function formatarData(valor: string): string {
  return new Date(valor).toLocaleString("pt-BR");
}

/*
 * Colaboradores que a integração colocou na catraca. A lista vem inteira
 * (algumas centenas) e filtra/pagina aqui; a exportação usa os mesmos filtros.
 */
export function CatracasPessoas({ catraca, nomeEmpresa, onClose, onFeedback }: CatracasPessoasProps) {
  const [pessoas, setPessoas] = useState<PessoaCatraca[] | null>(null);
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [digital, setDigital] = useState<FiltroDigital>("");
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    let cancelado = false;
    listarPessoasCatracaAdmin(catraca.id).then((resposta) => {
      if (!cancelado) setPessoas(resposta.ok && resposta.data ? resposta.data : []);
    });
    return () => {
      cancelado = true;
    };
  }, [catraca.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusca(buscaDigitada.trim().toLocaleLowerCase("pt-BR"));
      setPagina(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [buscaDigitada]);

  const empresasPresentes = useMemo(
    () => [...new Set((pessoas ?? []).map((pessoa) => pessoa.codEmpresa))].sort((a, b) => Number(a) - Number(b)),
    [pessoas]
  );

  const filtradas = useMemo(
    () =>
      (pessoas ?? []).filter((pessoa) => {
        if (empresa && pessoa.codEmpresa !== empresa) return false;
        if (digital === "com" && pessoa.qtdDigitais === 0) return false;
        if (digital === "sem" && pessoa.qtdDigitais > 0) return false;
        if (!busca) return true;
        return (
          pessoa.nome.toLocaleLowerCase("pt-BR").includes(busca) ||
          pessoa.cartao.includes(busca) ||
          String(pessoa.codFuncionario) === busca
        );
      }),
    [pessoas, empresa, digital, busca]
  );

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtradas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  function filtrosAplicados(): FiltroAplicado[] {
    const lista: FiltroAplicado[] = [];
    if (buscaDigitada.trim()) lista.push(["Busca", buscaDigitada.trim()]);
    if (empresa) lista.push(["Empresa", `${empresa} · ${nomeEmpresa(empresa)}`]);
    if (digital) lista.push(["Digitais", digital === "com" ? "Só com digital" : "Só crachá (sem digital)"]);
    return lista;
  }

  function exportar(formato: "pdf" | "excel") {
    try {
      if (formato === "pdf") exportarPessoasPdf(catraca, filtradas, nomeEmpresa, filtrosAplicados());
      else exportarPessoasExcel(catraca, filtradas, nomeEmpresa, filtrosAplicados());
    } catch (error) {
      onFeedback("danger", "Não foi possível exportar", error instanceof Error ? error.message : "Tente novamente.");
    }
  }

  return (
    <Modal
      open
      size="xlarge"
      title={`Pessoas em "${catraca.nome}"`}
      description="Colaboradores que a integração enviou para esta catraca (cadastros feitos à mão na catraca não aparecem)."
      onClose={onClose}
    >
      <Stack gap={16}>
        <Stack direction="row" gap={12} align="end" className={styles.filtrosPessoas}>
          <Field label="Buscar">
            <Input
              value={buscaDigitada}
              onChange={(event) => setBuscaDigitada(event.target.value)}
              placeholder="Nome, crachá ou código"
            />
          </Field>
          <Field label="Empresa">
            <Dropdown
              value={empresa}
              options={[
                { value: "", label: "Todas" },
                ...empresasPresentes.map((codigo) => ({ value: codigo, label: `${codigo} · ${nomeEmpresa(codigo)}` })),
              ]}
              onValueChange={(valor) => {
                setEmpresa(valor);
                setPagina(1);
              }}
            />
          </Field>
          <Field label="Digitais">
            <Dropdown
              value={digital}
              options={[
                { value: "", label: "Todos" },
                { value: "com", label: "Com digital" },
                { value: "sem", label: "Só crachá" },
              ]}
              onValueChange={(valor) => {
                setDigital(valor as FiltroDigital);
                setPagina(1);
              }}
            />
          </Field>
          <DropdownMenu
            label="Exportar colaboradores com os filtros aplicados"
            triggerText="Exportar"
            triggerIcon={<Download size={15} />}
            align="end"
            disabled={!pessoas || filtradas.length === 0}
            items={[
              { value: "pdf", label: "Relatório em PDF", icon: <FileText size={15} />, onSelect: () => exportar("pdf") },
              {
                value: "excel",
                label: "Relatório em Excel",
                icon: <FileSpreadsheet size={15} />,
                onSelect: () => exportar("excel"),
              },
            ]}
          />
        </Stack>

        {pessoas === null ? (
          <Loader label="Carregando..." />
        ) : pessoas.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Nenhuma pessoa enviada ainda" />
        ) : filtradas.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Ninguém com estes filtros" />
        ) : (
          <>
            <Table minWidth={680}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Nome</TableHeaderCell>
                  <TableHeaderCell>Empresa / código</TableHeaderCell>
                  <TableHeaderCell>Crachá</TableHeaderCell>
                  <TableHeaderCell align="center">Digitais</TableHeaderCell>
                  <TableHeaderCell>Enviado em</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visiveis.map((pessoa) => (
                  <TableRow key={pessoa.cartao}>
                    <TableCell>{pessoa.nome}</TableCell>
                    <TableCell>
                      {pessoa.codEmpresa} / {pessoa.codFuncionario}
                    </TableCell>
                    <TableCell>{pessoa.cartao}</TableCell>
                    <TableCell align="center">{pessoa.qtdDigitais}</TableCell>
                    <TableCell>{formatarData(pessoa.sincronizadoEm)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Stack direction="row" justify="between" align="center">
              <span className={styles.resumoRodape}>
                {filtradas.length === pessoas.length
                  ? `${pessoas.length} pessoa(s)`
                  : `${filtradas.length} de ${pessoas.length} pessoa(s)`}
                {" · "}
                {filtradas.filter((pessoa) => pessoa.qtdDigitais > 0).length} com digital
              </span>
              <Pagination page={paginaAtual} totalPages={totalPaginas} onPageChange={setPagina} />
            </Stack>
          </>
        )}
      </Stack>
    </Modal>
  );
}
