"use client";

import { useEffect, useMemo, useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Dropdown } from "@/components/ui/Dropdown";
import { Loader } from "@/components/ui/Loader";
import { Stack } from "@/components/ui/Stack";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { EMPRESAS_BI } from "@/lib/paineis-bi/definicoes";
import { listarMetasBi, salvarMetasBi } from "@/modules/paineis-bi/services/paineis-bi.service";
import { formatarValor } from "@/modules/paineis-bi/utils/formatar";

import type { FeedbackHandler } from "../types/toast.types";
import styles from "./AdminPermissoes.module.css";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

type Grade = Record<string, string>;

const celula = (mes: number, codEmp: number) => `${mes}:${codEmp}`;

/*
 * Metas mensais de faturamento BRUTO por empresa (Painéis BI > Faturamento:
 * card "Meta do período" e linha da meta no gráfico por mês). Célula vazia
 * = sem meta naquele mês/empresa.
 */
export function MetasPaineisBiPainel({ onFeedback }: { onFeedback: FeedbackHandler }) {
  const [anoAtual] = useState(() => new Date().getFullYear());
  const [ano, setAno] = useState(anoAtual);
  const [carregado, setCarregado] = useState<{ ano: number; grade: Grade; erro: string | null } | null>(null);
  const [grade, setGrade] = useState<Grade>({});
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let cancelado = false;
    listarMetasBi(ano).then((resultado) => {
      if (cancelado) return;
      const inicial: Grade = {};
      for (const meta of resultado.ok ? (resultado.data ?? []) : []) {
        inicial[celula(meta.mes, meta.codEmp)] = meta.valor.toFixed(2);
      }
      setCarregado({ ano, grade: inicial, erro: resultado.ok ? null : (resultado.message ?? "Não foi possível carregar as metas.") });
      setGrade(inicial);
    });
    return () => {
      cancelado = true;
    };
  }, [ano]);

  const carregando = !carregado || carregado.ano !== ano;
  const alterado = !carregando && JSON.stringify(grade) !== JSON.stringify(carregado.grade);

  const valor = (mes: number, codEmp: number) => Number(grade[celula(mes, codEmp)] || 0);
  const totalMes = (mes: number) => EMPRESAS_BI.reduce((soma, empresa) => soma + valor(mes, empresa.codigo), 0);
  const totalEmpresa = useMemo(
    () => (codEmp: number) => MESES.reduce((soma, _, indice) => soma + Number(grade[celula(indice + 1, codEmp)] || 0), 0),
    [grade]
  );
  const totalAno = MESES.reduce((soma, _, indice) => soma + totalMes(indice + 1), 0);

  async function salvar() {
    setSalvando(true);
    try {
      const metas = MESES.flatMap((_, indice) =>
        EMPRESAS_BI.map((empresa) => {
          const texto = grade[celula(indice + 1, empresa.codigo)];
          return { mes: indice + 1, codEmp: empresa.codigo, valor: texto ? Number(texto) : null };
        })
      );
      const resultado = await salvarMetasBi(ano, metas);
      if (resultado.ok) {
        setCarregado({ ano, grade, erro: null });
        onFeedback("success", "Metas salvas", `Faturamento bruto de ${ano}.`);
      } else {
        onFeedback("danger", "Não foi possível salvar as metas", resultado.message ?? "Tente novamente em instantes.");
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card
      title="Metas de faturamento"
      description="Meta mensal de faturamento BRUTO por empresa. Aparece no painel Faturamento (card “Meta do período” com o % atingido e a linha tracejada no gráfico por mês). Deixe em branco o mês/empresa sem meta."
      actions={
        <Stack direction="row" gap={8} align="center">
          <div style={{ width: 120 }}>
            <Dropdown
              value={String(ano)}
              options={[anoAtual - 1, anoAtual, anoAtual + 1].map((item) => ({ value: String(item), label: String(item) }))}
              onValueChange={(valor) => setAno(Number(valor))}
              disabled={alterado}
            />
          </div>
          <Button onClick={salvar} loading={salvando} disabled={!alterado || salvando}>
            Salvar metas
          </Button>
        </Stack>
      }
    >
      {carregando ? (
        <Loader label="Carregando metas..." />
      ) : (
        <Stack gap={12}>
          {carregado.erro && <Alert variant="danger">{carregado.erro}</Alert>}
          {alterado && <p className={styles.usuarioSub}>Há alterações não salvas — salve antes de trocar de ano.</p>}
          <div style={{ overflowX: "auto" }}>
            <Table minWidth={980}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Mês</TableHeaderCell>
                  {EMPRESAS_BI.map((empresa) => (
                    <TableHeaderCell key={empresa.codigo}>{empresa.nome}</TableHeaderCell>
                  ))}
                  <TableHeaderCell align="right">Total do mês</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {MESES.map((nomeMes, indice) => (
                  <TableRow key={nomeMes}>
                    <TableCell>
                      <strong>{nomeMes}</strong>
                    </TableCell>
                    {EMPRESAS_BI.map((empresa) => (
                      <TableCell key={empresa.codigo}>
                        <CurrencyInput
                          value={grade[celula(indice + 1, empresa.codigo)] ?? ""}
                          onValueChange={(novo) =>
                            setGrade((atual) => ({ ...atual, [celula(indice + 1, empresa.codigo)]: novo }))
                          }
                        />
                      </TableCell>
                    ))}
                    <TableCell align="right">{formatarValor(totalMes(indice + 1), "moeda")}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell>
                    <strong>Total {ano}</strong>
                  </TableCell>
                  {EMPRESAS_BI.map((empresa) => (
                    <TableCell key={empresa.codigo}>
                      <strong>{formatarValor(totalEmpresa(empresa.codigo), "moeda")}</strong>
                    </TableCell>
                  ))}
                  <TableCell align="right">
                    <strong>{formatarValor(totalAno, "moeda")}</strong>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </Stack>
      )}
    </Card>
  );
}
