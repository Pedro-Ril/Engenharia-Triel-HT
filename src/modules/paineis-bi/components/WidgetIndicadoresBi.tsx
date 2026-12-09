"use client";

import type { CSSProperties } from "react";

import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";

import type { DadosWidget, WidgetIndicadores } from "../types/paineis-bi.types";
import { formatarValor, formatarValorCurto, textoComparacao, textoMeta } from "../utils/formatar";
import { ROTULOS_PERIODO_FIXO } from "./rotulos";
import styles from "./PainelBi.module.css";

interface WidgetIndicadoresBiProps {
  widget: WidgetIndicadores;
  dados: DadosWidget | null;
  carregando: boolean;
}

/*
 * Cards de indicador. Valor curto no card ("R$ 12,4 mi") e o completo no
 * título (passar o mouse) -- o completo também vai no Excel/PDF.
 */
export function WidgetIndicadoresBi({ widget, dados, carregando }: WidgetIndicadoresBiProps) {
  /* Até 5 cabem numa linha mesmo a 1280 px; 6 viram 3 + 3 (ver .indicadores no CSS). */
  const quantidade = Math.min(widget.itens.length, 6);
  const colunas = {
    "--colunas": quantidade,
    "--colunas-meio": quantidade <= 5 ? quantidade : Math.ceil(quantidade / 2),
  } as CSSProperties;

  return (
    <div className={`${styles.indicadores} ${carregando && dados ? styles.widgetCarregando : ""}`} style={colunas}>
      {widget.itens.map((item) => {
        if (!dados) {
          return <Skeleton key={item.id} height={96} />;
        }

        const resultado = dados.indicadores?.[item.id];
        const valor = resultado?.valor ?? null;
        const periodoFixo = item.periodo && item.periodo !== "filtro" ? ROTULOS_PERIODO_FIXO[item.periodo] : null;
        /* Primeiro o que muda a leitura (comparação ou meta), depois a dica fixa. */
        const destaque =
          item.fonte === "meta"
            ? textoMeta(resultado?.atingido, valor)
            : textoComparacao(valor, resultado?.anterior, resultado?.anoAnterior, item.formato);
        const descricao = resultado?.erro
          ? resultado.erro
          : [destaque, item.dica, periodoFixo].filter(Boolean).join(" · ") || undefined;

        return (
          <div
            key={item.id}
            className={styles.indicador}
            title={resultado?.erro ? undefined : formatarValor(valor, item.formato)}
          >
            <StatCard
              label={item.rotulo}
              value={formatarValorCurto(valor, item.formato)}
              description={descricao}
              variant={resultado?.erro ? "danger" : (item.variante ?? "neutral")}
            />
          </div>
        );
      })}
    </div>
  );
}
