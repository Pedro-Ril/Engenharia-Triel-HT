"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, FileText, History } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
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
import { listarExportacoesBi } from "@/modules/paineis-bi/services/paineis-bi.service";
import type { ExportacaoBi, PainelAdmin } from "@/modules/paineis-bi/types/paineis-bi.types";

function formatarData(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}

/*
 * Uso dos Painéis BI: quem exportou o quê (PDF/Excel), com os filtros
 * aplicados -- os dados são financeiros, então vale saber onde foram parar.
 * Acessos por painel (30 dias) ficam na aba "Painéis".
 */
export function UsoPaineisBiPainel({ paineis }: { paineis: PainelAdmin[] }) {
  const [exportacoes, setExportacoes] = useState<ExportacaoBi[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    listarExportacoesBi().then((resultado) => {
      if (cancelado) return;
      setExportacoes(resultado.ok ? (resultado.data ?? []) : []);
      setErro(resultado.ok ? null : (resultado.message ?? "Não foi possível carregar as exportações."));
    });
    return () => {
      cancelado = true;
    };
  }, []);

  const tituloPainel = (chave: string) => paineis.find((painel) => painel.chave === chave)?.titulo ?? chave;

  return (
    <Card title="Exportações" description="As 200 exportações mais recentes de painéis BI (PDF, Excel e listas de documentos).">
      {erro ? (
        <Alert variant="danger">{erro}</Alert>
      ) : exportacoes === null ? (
        <Loader label="Carregando exportações..." />
      ) : exportacoes.length === 0 ? (
        <EmptyState icon={<History size={28} />} title="Nenhuma exportação ainda" />
      ) : (
        <Stack gap={12}>
          <div style={{ overflowX: "auto" }}>
            <Table minWidth={860}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Quando</TableHeaderCell>
                  <TableHeaderCell>Quem</TableHeaderCell>
                  <TableHeaderCell>Painel</TableHeaderCell>
                  <TableHeaderCell>Formato</TableHeaderCell>
                  <TableHeaderCell>Filtros</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {exportacoes.map((exportacao) => (
                  <TableRow key={exportacao.id}>
                    <TableCell style={{ whiteSpace: "nowrap" }}>{formatarData(exportacao.exportadoEm)}</TableCell>
                    <TableCell>{exportacao.usuarioNome}</TableCell>
                    <TableCell>{tituloPainel(exportacao.painelChave)}</TableCell>
                    <TableCell>
                      <Badge variant={exportacao.formato === "pdf" ? "danger" : "success"}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {exportacao.formato === "pdf" ? <FileText size={12} /> : <FileSpreadsheet size={12} />}
                          {exportacao.formato === "pdf" ? "PDF" : "Excel"}
                        </span>
                      </Badge>
                    </TableCell>
                    <TableCell style={{ fontSize: "0.82rem", color: "var(--text-soft)" }}>{exportacao.filtros ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Stack>
      )}
    </Card>
  );
}
