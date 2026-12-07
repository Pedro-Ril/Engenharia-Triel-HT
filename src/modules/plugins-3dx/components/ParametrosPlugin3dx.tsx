"use client";

import { useState } from "react";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FormGrid } from "@/components/ui/FormGrid";
import { Input } from "@/components/ui/Input";
import { Stack } from "@/components/ui/Stack";
import { Switch } from "@/components/ui/Switch";
import type { FeedbackHandler } from "@/modules/admin-permissoes/types/toast.types";

import { salvarPlugin } from "../services/plugins3dx.service";
import type { Ambiente3dx, Plugin3dx } from "../types/plugins3dx.types";
import { AMBIENTE, formatarDataHora } from "../utils/exibicao";
import styles from "./Plugins3dx.module.css";

/* Mesmo conjunto de parâmetros que o servidor aceita (PARAMETROS_PLUGIN em src/lib/plugins-3dx). */
type CampoParametro = {
  nome: string;
  tipo: "numero" | "booleano" | "texto";
  label: string;
  dica?: string;
  /* Ocupa a linha inteira (valor longo). */
  largo?: boolean;
};

export const CAMPOS: Record<string, CampoParametro[]> = {
  "duplicate-title": [{ nome: "maxTitulo", tipo: "numero", label: "Tamanho máximo do título" }],
  "replace-revision": [
    { nome: "maxInstancias", tipo: "numero", label: "Limite de instâncias por liberação", dica: "Acima disso nada é trocado" },
    { nome: "esperaLiberacaoSeg", tipo: "numero", label: "Espera pela liberação (s)" },
    { nome: "obsoletarAnteriores", tipo: "booleano", label: "Obsoletar revisões anteriores liberadas" },
    { nome: "papel", tipo: "texto", label: "Contexto de segurança (ação manual)", dica: "ctx::papel.organização.projeto" },
  ],
  "drawing-config-link": [
    { nome: "maxVinculosPorDesenho", tipo: "numero", label: "Limite de vínculos por desenho" },
    { nome: "esperaLiberacaoSeg", tipo: "numero", label: "Espera pela liberação (s)" },
    { nome: "noturnoHora", tipo: "texto", label: "Hora da rotina noturna (HH:MM)" },
    { nome: "papel", tipo: "texto", label: "Contexto de segurança", dica: "ctx::papel.organização.projeto", largo: true },
    { nome: "noturnoAtivo", tipo: "booleano", label: "Rotina noturna ativa" },
  ],
  "maturity-state": [
    { nome: "prazoMs", tipo: "numero", label: "Prazo da conferência por resposta (ms)", dica: "Passou disso, o resto fica com o estado do índice" },
    { nome: "maxObjetos", tipo: "numero", label: "Máximo de objetos conferidos por resposta" },
    { nome: "loteBanco", tipo: "numero", label: "Objetos por consulta ao banco" },
    { nome: "maxBytes", tipo: "numero", label: "Resposta maior que isso passa direto (bytes)" },
    { nome: "amostrasPorDia", tipo: "numero", label: "Amostras do formato por dia", dica: "Primeiras respostas do dia com o formato completo no registro" },
    { nome: "papel", tipo: "texto", label: "Contexto de segurança (leitura)", dica: "ctx::papel.organização.projeto", largo: true },
  ],
  "ief-checkin": [
    { nome: "resumoMinutos", tipo: "numero", label: "Intervalo do resumo (min)", dica: "Salvamentos e timers no registro de eventos" },
    { nome: "maxFalhasPorHora", tipo: "numero", label: "Máximo de erros registrados por hora", dica: "Acima disso só entram no resumo" },
    { nome: "registrarFalhas", tipo: "booleano", label: "Registrar salvamento com erro como execução" },
  ],
  "advanced-duplicate": [
    { nome: "acaoPrincipal", tipo: "texto", label: "Ação inicial do item principal", dica: "duplicar_com_desenhos, duplicar ou padrao (o que o 3DX mandar)" },
    { nome: "acaoFilhos", tipo: "texto", label: "Ação inicial dos demais itens", dica: "reutilizar, duplicar ou padrao (o que o 3DX mandar)" },
    { nome: "amostrasPorDia", tipo: "numero", label: "Amostras registradas por dia", dica: "Pedido e resposta da janela no registro de eventos" },
    { nome: "maxBytes", tipo: "numero", label: "Resposta maior que isso passa direto (bytes)" },
    { nome: "miniatura", tipo: "booleano", label: "Miniatura ao passar o mouse no título (só em Ativo; padrão desligada)" },
    { nome: "miniaturaAtrasoMs", tipo: "numero", label: "Espera antes de mostrar a miniatura (ms)" },
    { nome: "miniaturaLargura", tipo: "numero", label: "Largura máxima da miniatura (px)" },
    { nome: "miniaturaTimeoutMs", tipo: "numero", label: "Tempo máximo do serviço de miniatura (ms)" },
    {
      nome: "miniaturaNaoGirar",
      tipo: "booleano",
      label: "Não girar a miniatura das montagens SOLIDWORKS",
      dica: "Desmarcado: a montagem aparece na posição do 3DPlay (a imagem do 3DX sai em pé)",
    },
    { nome: "janelaLarguraPct", tipo: "numero", label: "Largura da janela (% do widget)", dica: "Padrão 98; 0 = tamanho da Dassault" },
    { nome: "janelaAlturaPct", tipo: "numero", label: "Altura da janela (% do widget)", dica: "Padrão 95; 0 = tamanho da Dassault" },
    { nome: "janelaSemDescricao", tipo: "booleano", label: "Não mostrar a coluna Descrição na janela" },
  ],
  "thumbnail-discovery": [
    { nome: "intervaloMin", tipo: "numero", label: "Intervalo da busca (min)", dica: "Itens alterados desde a busca anterior" },
    { nome: "maxPorRodada", tipo: "numero", label: "Máximo de itens por busca" },
    { nome: "recuperarHoras", tipo: "numero", label: "Na subida do nó, olhar as últimas (h)" },
    { nome: "maxItensCarga", tipo: "numero", label: "Limite padrão da carga antiga" },
    { nome: "origem", tipo: "texto", label: "Origem dos itens", dica: "SOLIDWORKS = só itens de CAD externo; vazio = todos" },
    { nome: "papel", tipo: "texto", label: "Contexto de segurança (leitura)", dica: "ctx::papel.organização.projeto", largo: true },
  ],
  "linkable-refresh": [
    { nome: "intervaloMin", tipo: "numero", label: "Intervalo da busca (min)", dica: "Peças alteradas desde a busca anterior" },
    { nome: "esperaMin", tipo: "numero", label: "Espera após o salvamento (min)", dica: "Tempo para o job do próprio salvamento" },
    { nome: "maxPorRodada", tipo: "numero", label: "Famílias enviadas por busca", dica: "0 = só lista, não envia" },
    { nome: "limiteFila", tipo: "numero", label: "Limite de jobs de linkable no conversor", dica: "Acima disso espera a fila baixar" },
    { nome: "prazoConversorHoras", tipo: "numero", label: "Prazo para o conversor pegar o job (h)", dica: "Passou disso vira falha (SLDSRV parada?)" },
    { nome: "horaVarredura", tipo: "numero", label: "Hora da varredura completa (0–23)" },
    { nome: "papel", tipo: "texto", label: "Contexto de segurança", dica: "ctx::papel.organização.projeto", largo: true },
  ],
  "thumbnail-builder": [
    { nome: "loteTamanho", tipo: "numero", label: "Itens por lote", dica: "O app da SKA usava 3" },
    { nome: "timeoutMin", tipo: "numero", label: "Tempo máximo de um lote (min)" },
    { nome: "pausaEntreLotesSeg", tipo: "numero", label: "Pausa entre lotes (s)" },
    { nome: "diasGuardarLotes", tipo: "numero", label: "Dias para guardar os arquivos dos lotes" },
    { nome: "usarPlacaVideo", tipo: "booleano", label: "Usar a placa de vídeo (-allow_visu)" },
  ],
};

/* O plugin tem parâmetros editáveis na tela? (a aba Parâmetros só aparece nesses) */
export function temParametros(chave: string): boolean {
  return (CAMPOS[chave] ?? []).length > 0;
}

export function ParametrosPlugin3dx({
  plugin,
  ambientes,
  onFeedback,
  onSalvo,
}: {
  plugin: Plugin3dx;
  ambientes: Ambiente3dx[];
  onFeedback: FeedbackHandler;
  onSalvo: () => void;
}) {
  const campos = CAMPOS[plugin.chave] ?? [];
  if (campos.length === 0) return null;

  return (
    <Card title="Parâmetros" description="Lidos pelos nós a cada minuto, separados por ambiente. Campo vazio = valor padrão do plugin.">
      <div>
        {ambientes.map((amb) => (
          <ParametrosAmbiente
            /* Recria o formulário depois de salvar (volta a refletir o que está gravado). */
            key={`${amb}-${plugin.ambientes[amb].atualizadoEm ?? ""}`}
            plugin={plugin}
            ambiente={amb}
            campos={campos}
            onFeedback={onFeedback}
            onSalvo={onSalvo}
          />
        ))}
      </div>
    </Card>
  );
}

function ParametrosAmbiente({
  plugin,
  ambiente,
  campos,
  onFeedback,
  onSalvo,
}: {
  plugin: Plugin3dx;
  ambiente: Ambiente3dx;
  campos: CampoParametro[];
  onFeedback: FeedbackHandler;
  onSalvo: () => void;
}) {
  const config = plugin.ambientes[ambiente];
  const [valores, setValores] = useState<Record<string, unknown>>(config.parametros);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const parametros: Record<string, unknown> = {};
    for (const campo of campos) {
      const valor = valores[campo.nome];
      if (valor === undefined || valor === "") continue;
      parametros[campo.nome] = campo.tipo === "numero" ? Number(valor) : valor;
    }
    setSalvando(true);
    const resposta = await salvarPlugin(plugin.chave, { ambiente, parametros });
    setSalvando(false);
    if (resposta.ok) {
      onFeedback("success", `Parâmetros salvos (${AMBIENTE[ambiente].label})`, resposta.message ?? "");
      onSalvo();
    } else {
      onFeedback("danger", "Não foi possível salvar", resposta.message ?? "");
    }
  }

  const camposValor = campos.filter((campo) => campo.tipo !== "booleano");
  const camposLiga = campos.filter((campo) => campo.tipo === "booleano");

  return (
    <section className={styles.secaoAmbiente}>
      <div className={styles.linhaModoInfo}>
        <span className={styles.ambienteNome}>
          <span className={styles[`ponto_${ambiente}`]} aria-hidden="true" />
          {AMBIENTE[ambiente].label}
        </span>
        {config.atualizadoEm && (
          <span className={styles.textoSecundario}>
            alterado por {config.atualizadoPorNome ?? "—"} em {formatarDataHora(config.atualizadoEm)}
          </span>
        )}
      </div>

      {camposValor.length > 0 && (
        <FormGrid columns={camposValor.length === 1 ? 2 : 3}>
          {camposValor.map((campo) => (
            <Field
              key={campo.nome}
              label={campo.label}
              hint={campo.dica}
              className={campo.largo ? styles.campoLargo : undefined}
            >
              <Input
                type={campo.tipo === "numero" ? "number" : "text"}
                value={valores[campo.nome] === undefined ? "" : String(valores[campo.nome])}
                disabled={salvando}
                onChange={(e) => setValores((v) => ({ ...v, [campo.nome]: e.target.value }))}
              />
            </Field>
          ))}
        </FormGrid>
      )}

      {camposLiga.length > 0 && (
        <div className={styles.switches}>
          {camposLiga.map((campo) => (
            <Switch
              key={campo.nome}
              label={campo.label}
              hint={campo.dica}
              checked={valores[campo.nome] === true}
              disabled={salvando}
              onChange={(e) => setValores((v) => ({ ...v, [campo.nome]: e.target.checked }))}
            />
          ))}
        </div>
      )}

      <Stack direction="row" justify="end">
        <Button onClick={salvar} loading={salvando}>
          <Save size={15} />
          Salvar parâmetros de {AMBIENTE[ambiente].label.toLowerCase()}
        </Button>
      </Stack>
    </section>
  );
}
