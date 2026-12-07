"use client";

import { useCallback, useEffect, useState } from "react";

import { buscarVisaoGeral, listarVersoes } from "../services/plugins3dx.service";
import type { Ambiente3dx, Versao3dx, VisaoGeralPlugins3dx } from "../types/plugins3dx.types";

export interface DadosPlugins3dx {
  dados: VisaoGeralPlugins3dx | null;
  erro: string | null;
  carregando: boolean;
  /* notas de versão (todas, mais nova primeiro); null = indisponível (ex.: migração 0174 ainda não aplicada) */
  versoes: Versao3dx[] | null;
  recarregar: () => Promise<void>;
  versoesDe: (componente: string) => Versao3dx[];
  notaDe: (componente: string, versao: string | null) => Versao3dx | undefined;
}

/*
 * Dados do painel Plugins 3DX (plugins, modos, estatísticas e nós), compartilhados pela visão geral e pela página
 * de cada plugin: buscados uma vez e atualizados a cada 30 s (saúde dos nós e fila mudam sozinhas). As notas de
 * versão vêm numa busca só, que não muda com o ambiente.
 */
export function usePlugins3dx(ambiente: Ambiente3dx | null): DadosPlugins3dx {
  const [dados, setDados] = useState<VisaoGeralPlugins3dx | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [versoes, setVersoes] = useState<Versao3dx[] | null>(null);

  useEffect(() => {
    let cancelado = false;
    listarVersoes().then((resposta) => {
      if (!cancelado) setVersoes(resposta.ok && resposta.data ? resposta.data : null);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  const recarregar = useCallback(async () => {
    const resposta = await buscarVisaoGeral(ambiente);
    if (resposta.ok && resposta.data) {
      setDados(resposta.data);
      setErro(null);
    } else {
      setErro(resposta.message ?? "Não foi possível carregar.");
    }
    setCarregando(false);
  }, [ambiente]);

  useEffect(() => {
    let cancelado = false;
    buscarVisaoGeral(ambiente).then((resposta) => {
      if (cancelado) return;
      if (resposta.ok && resposta.data) {
        setDados(resposta.data);
        setErro(null);
      } else {
        setErro(resposta.message ?? "Não foi possível carregar.");
      }
      setCarregando(false);
    });
    const timer = setInterval(() => {
      buscarVisaoGeral(ambiente).then((resposta) => {
        if (!cancelado && resposta.ok && resposta.data) setDados(resposta.data);
      });
    }, 30_000);
    return () => {
      cancelado = true;
      clearInterval(timer);
    };
  }, [ambiente]);

  const versoesDe = useCallback(
    (componente: string) => (versoes ?? []).filter((v) => v.componente === componente),
    [versoes]
  );
  const notaDe = useCallback(
    (componente: string, versao: string | null) =>
      versao ? versoes?.find((v) => v.componente === componente && v.versao === versao) : undefined,
    [versoes]
  );

  return { dados, erro, carregando, versoes, recarregar, versoesDe, notaDe };
}
