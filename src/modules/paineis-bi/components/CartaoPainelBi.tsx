"use client";

import { createElement, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tooltip } from "@/components/ui/Tooltip";
import { resolverIcone } from "@/lib/icons/icon-registry";
import { buscarDefinicaoPainel } from "@/lib/paineis-bi/definicoes";

import { buscarDadosWidget } from "../services/paineis-bi.service";
import type { PainelResumo, ResultadoIndicador } from "../types/paineis-bi.types";
import { formatarValor, formatarValorCurto, textoComparacao } from "../utils/formatar";
import { ROTULOS_PRESET, intervaloDoPreset } from "../utils/periodo";
import { ROTULOS_PERIODO_FIXO } from "./rotulos";
import styles from "./PainelBi.module.css";

interface CartaoPainelBiProps {
  painel: PainelResumo;
  ehAdministrador: boolean;
}

/*
 * Card da vitrine: além do nome, o número principal do painel (o indicador
 * de `destaque` da definição), no período padrão do painel e com a mesma
 * permissão/restrição de empresa da tela do painel.
 */
export function CartaoPainelBi({ painel, ehAdministrador }: CartaoPainelBiProps) {
  const definicao = buscarDefinicaoPainel(painel.chave);
  const destaque = definicao?.destaque;
  const widget = definicao?.widgets.find((item) => item.id === destaque?.widget);
  const indicador = widget?.tipo === "indicadores" ? widget.itens.find((item) => item.id === destaque?.indicador) : undefined;

  const [estado, setEstado] = useState<{ resultado: ResultadoIndicador | null; erro: boolean } | null>(null);

  useEffect(() => {
    if (!definicao || !destaque || !indicador) return;
    const controle = new AbortController();
    const intervalo = intervaloDoPreset(definicao.periodo.padrao);
    buscarDadosWidget(
      definicao.chave,
      destaque.widget,
      { dtInicio: intervalo?.dtInicio ?? null, dtFim: intervalo?.dtFim ?? null, empresas: [], cruzados: [] },
      false,
      controle.signal,
      [destaque.indicador]
    )
      .then((resposta) => {
        const resultado = resposta.ok ? (resposta.data?.indicadores?.[destaque.indicador] ?? null) : null;
        setEstado({ resultado, erro: !resposta.ok || Boolean(resultado?.erro) });
      })
      .catch(() => {
        if (!controle.signal.aborted) setEstado({ resultado: null, erro: true });
      });
    return () => controle.abort();
  }, [definicao, destaque, indicador]);

  /*
   * Período do número: o fixo do indicador ("próximos 30 dias") ou o padrão
   * do painel. Calculado (saldo = a receber - a pagar) herda o da sua parcela.
   */
  const parcela =
    indicador?.fonte === "calculo" && widget?.tipo === "indicadores"
      ? widget.itens.find((item) => item.id === indicador.calculo?.mais)
      : indicador;
  const periodo =
    parcela?.periodo && parcela.periodo !== "filtro"
      ? ROTULOS_PERIODO_FIXO[parcela.periodo]
      : definicao
        ? ROTULOS_PRESET[definicao.periodo.padrao]
        : null;
  const valor = estado?.resultado?.valor ?? null;
  const comparacao =
    indicador && estado?.resultado
      ? textoComparacao(valor, estado.resultado.anterior, estado.resultado.anoAnterior, indicador.formato)
      : null;

  return (
    <Link href={`/paineis/${painel.chave}`} className={styles.cartao}>
      <div className={styles.cartaoTopo}>
        <span className={styles.cartaoIcone}>
          {createElement(resolverIcone(painel.icone), { size: 20 })}
        </span>
        <h3 className={styles.cartaoTitulo}>{painel.titulo}</h3>
        {ehAdministrador && !painel.ativo && (
          <Tooltip content="Só administradores veem. Ative em Administração → Painéis BI.">
            <Badge variant="warning">Inativo</Badge>
          </Tooltip>
        )}
      </div>

      <p className={styles.cartaoDescricao}>{painel.descricao}</p>

      {indicador && (
        <div className={styles.cartaoDestaque}>
          <span className={styles.cartaoDestaqueRotulo}>{indicador.rotulo}</span>
          {!estado ? (
            <Skeleton height={30} width="60%" />
          ) : estado.erro ? (
            <span className={styles.cartaoDestaqueErro}>Não foi possível carregar agora</span>
          ) : (
            <strong className={styles.cartaoDestaqueValor} title={formatarValor(valor, indicador.formato)}>
              {formatarValorCurto(valor, indicador.formato)}
            </strong>
          )}
          <span className={styles.cartaoDestaqueDetalhe}>{[comparacao, periodo].filter(Boolean).join(" · ")}</span>
        </div>
      )}

      <span className={styles.cartaoAbrir}>
        Abrir painel
        <ArrowRight size={15} aria-hidden />
      </span>
    </Link>
  );
}
