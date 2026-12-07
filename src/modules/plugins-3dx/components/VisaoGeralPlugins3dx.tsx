"use client";

import { AlertTriangle, CheckCircle2, ChevronRight, Puzzle } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Loader } from "@/components/ui/Loader";
import { Stack } from "@/components/ui/Stack";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";

import type { Ambiente3dx, Plugin3dx } from "../types/plugins3dx.types";
import { AMBIENTES_3DX } from "../types/plugins3dx.types";
import {
  alertasPlugins,
  AMBIENTE,
  ehNoAgente,
  GRUPOS_PLUGIN,
  grupoDoPlugin,
  MODO,
  nomeCurtoPlugin,
  rotuloVersao,
} from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";
import type { DadosPlugins3dx } from "./usePlugins3dx";

interface VisaoGeralProps {
  ambiente: Ambiente3dx | null;
  dados: DadosPlugins3dx;
  onAbrirPlugin: (chave: string) => void;
}

/*
 * Visão geral: responde "está tudo bem?". No topo, o que pede atenção agora (cada ponto abre a página do plugin);
 * embaixo, uma tabela por grupo com o modo, os nós, a atividade das últimas 24 h e a fila de cada plugin. Clicar na
 * linha abre a página do plugin, com tudo dele (modo, ações, parâmetros, versões).
 */
export function VisaoGeralPlugins3dx({ ambiente, dados, onAbrirPlugin }: VisaoGeralProps) {
  if (dados.carregando) return <Loader label="Carregando plugins..." />;
  if (dados.erro || !dados.dados) {
    return (
      <Card title="Plugins 3DX">
        <EmptyState icon={<Puzzle size={26} />} title="Não foi possível carregar" description={dados.erro ?? ""} />
      </Card>
    );
  }

  const plugins = dados.dados.plugins;
  const alertas = alertasPlugins(plugins);
  const ambientes = ambiente ? [ambiente] : AMBIENTES_3DX;
  /* Plugin que estiver no banco e fora dos grupos cai em "Outros", para nada sumir da tela. */
  const conhecidos = new Set(GRUPOS_PLUGIN.flatMap((g) => g.plugins.map((p) => p.chave)));
  const grupos = [
    ...GRUPOS_PLUGIN.map((g) => ({
      grupo: g.grupo,
      descricao: g.descricao,
      plugins: g.plugins.flatMap((p) => plugins.filter((pl) => pl.chave === p.chave)),
    })),
    { grupo: "Outros", descricao: "Plugins ainda sem grupo na tela.", plugins: plugins.filter((p) => !conhecidos.has(p.chave)) },
  ].filter((g) => g.plugins.length > 0);

  return (
    <Stack gap={20}>
      {alertas.length === 0 ? (
        <Alert variant="success" icon={<CheckCircle2 size={18} />} title="Tudo em ordem">
          Nós no ar, autotestes OK e nenhuma falha nas últimas 24 h.
        </Alert>
      ) : (
        <Alert
          variant={alertas.some((a) => a.nivel === "danger") ? "danger" : "warning"}
          icon={<AlertTriangle size={18} />}
          title={alertas.length === 1 ? "1 ponto de atenção" : `${alertas.length} pontos de atenção`}
        >
          <ul className={styles.listaAlertas}>
            {alertas.map((alerta, indice) => (
              <li key={`${alerta.chave}-${indice}`}>
                <button type="button" className={styles.alertaLink} onClick={() => onAbrirPlugin(alerta.chave)}>
                  {alerta.texto}
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {grupos.map((g) => (
        <Card key={g.grupo} title={g.grupo} description={g.descricao}>
          <Table minWidth={860}>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Plugin</TableHeaderCell>
                {ambientes.map((amb) => (
                  <TableHeaderCell key={amb}>{AMBIENTE[amb].label}</TableHeaderCell>
                ))}
                <TableHeaderCell>Nós</TableHeaderCell>
                <TableHeaderCell align="right">Últimas 24 h</TableHeaderCell>
                <TableHeaderCell align="right">Fila</TableHeaderCell>
                <TableHeaderCell>Versão</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {g.plugins.map((plugin) => (
                <LinhaPlugin
                  key={plugin.chave}
                  plugin={plugin}
                  ambientes={ambientes}
                  onAbrir={() => onAbrirPlugin(plugin.chave)}
                />
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}
    </Stack>
  );
}

function LinhaPlugin({ plugin, ambientes, onAbrir }: { plugin: Plugin3dx; ambientes: Ambiente3dx[]; onAbrir: () => void }) {
  const est = plugin.estatisticas;
  const { resumo } = grupoDoPlugin(plugin.chave);
  const online = plugin.nos.filter((no) => !no.atrasado).length;
  const autotesteFalhou = plugin.nos.some((no) => no.autoteste === "falha");
  const agentes = plugin.nos.length > 0 && plugin.nos.every(ehNoAgente);
  const versoes = [...new Set(plugin.nos.map((no) => no.versao).filter((v): v is string => Boolean(v)))];

  return (
    <TableRow
      className={styles.linhaClicavel}
      onClick={onAbrir}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAbrir();
        }
      }}
    >
      <TableCell>
        <div className={styles.celulaObjeto}>
          <span className={styles.nomeObjeto}>{nomeCurtoPlugin(plugin.chave)}</span>
          <span className={styles.textoSecundario}>{resumo ?? plugin.descricao ?? plugin.chave}</span>
        </div>
      </TableCell>
      {ambientes.map((amb) => (
        <TableCell key={amb} style={{ whiteSpace: "nowrap" }}>
          <Badge variant={MODO[plugin.ambientes[amb].modo].variante}>{MODO[plugin.ambientes[amb].modo].label}</Badge>
        </TableCell>
      ))}
      <TableCell style={{ whiteSpace: "nowrap" }}>
        {plugin.nos.length === 0 ? (
          <span className={styles.textoSecundario}>nenhum</span>
        ) : (
          <div className={styles.badgesLinha}>
            <Badge variant={online === plugin.nos.length ? "success" : agentes ? "warning" : "danger"}>
              {online}/{plugin.nos.length} {agentes ? "agente(s)" : "no ar"}
            </Badge>
            {autotesteFalhou && <Badge variant="danger">autoteste</Badge>}
          </div>
        )}
      </TableCell>
      <TableCell align="right" style={{ whiteSpace: "nowrap" }}>
        <div className={styles.celulaNumeros}>
          <span>{est.execucoes24h} exec.</span>
          {est.falhas24h > 0 ? (
            <span className={styles.noErro}>{est.falhas24h} falha(s)</span>
          ) : (
            <span className={styles.textoSecundario}>sem falhas</span>
          )}
        </div>
      </TableCell>
      <TableCell align="right">
        {est.pendentes > 0 ? est.pendentes : <span className={styles.textoSecundario}>—</span>}
      </TableCell>
      <TableCell style={{ whiteSpace: "nowrap" }}>
        <span className={styles.celulaVersao}>
          {versoes.length === 0 ? "—" : versoes.map(rotuloVersao).join(" · ")}
          <ChevronRight size={15} aria-hidden="true" className={styles.setaLinha} />
        </span>
      </TableCell>
    </TableRow>
  );
}
