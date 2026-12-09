"use client";

import type { ReactNode } from "react";
import { FilterX, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

import styles from "./PainelBi.module.css";

interface WidgetCartaoProps {
  titulo: string;
  descricao?: string;
  largura?: "inteira" | "metade" | "terco";
  carregando: boolean;
  /* Ainda sem nenhum dado (primeira carga): mostra esqueleto em vez do conteúdo. */
  semDadoAinda: boolean;
  erro: string | null;
  filtrosIgnorados: string[];
  acoes?: ReactNode;
  rodape?: ReactNode;
  onTentarDeNovo: () => void;
  children: ReactNode;
  alturaEsqueleto?: number;
}

const CLASSE_LARGURA = {
  inteira: styles.largInteira,
  metade: styles.largMetade,
  terco: styles.largTerco,
};

/* Moldura comum dos widgets: título, aviso de filtro não aplicado, carregando, erro. */
export function WidgetCartao({
  titulo,
  descricao,
  largura = "inteira",
  carregando,
  semDadoAinda,
  erro,
  filtrosIgnorados,
  acoes,
  rodape,
  onTentarDeNovo,
  children,
  alturaEsqueleto = 260,
}: WidgetCartaoProps) {
  return (
    <section className={`${styles.widget} ${CLASSE_LARGURA[largura]}`} aria-busy={carregando}>
      <div className={styles.widgetTopo}>
        <div>
          <h2 className={styles.widgetTitulo}>{titulo}</h2>
          {descricao && <p className={styles.widgetDescricao}>{descricao}</p>}
        </div>
        {acoes}
      </div>

      {filtrosIgnorados.length > 0 && !erro && (
        <p className={styles.widgetAviso}>
          <FilterX size={14} aria-hidden />
          Não filtrado por {filtrosIgnorados.join(", ")}
        </p>
      )}

      <div className={`${styles.widgetCorpo} ${carregando && !semDadoAinda ? styles.widgetCarregando : ""}`}>
        {erro ? (
          <div className={styles.erroWidget} role="alert">
            <span className={styles.indicadorErro}>{erro}</span>
            <Button variant="secondary" onClick={onTentarDeNovo}>
              <RefreshCw size={14} />
              Tentar de novo
            </Button>
          </div>
        ) : semDadoAinda ? (
          <Skeleton height={alturaEsqueleto} />
        ) : (
          children
        )}
      </div>

      {rodape && !erro && !semDadoAinda && <div className={styles.widgetRodape}>{rodape}</div>}
    </section>
  );
}
