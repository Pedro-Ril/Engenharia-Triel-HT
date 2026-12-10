# Painéis BI: padrão para criar e ampliar painéis

Módulo `/paineis` (chave `paineis-bi`), separado do antigo "Dashboard BI"
(`/bi`). Dados do Focco ERP pela API Oracle_Db_FoccoERP
(`/api/bi/{dataset}`); permissão por painel e por usuário no portal.

**Regra de ouro:** painel novo é só **definição**. A tela, os filtros, os
cliques, a exportação e o layout são sempre os mesmos componentes. Se um
painel novo "precisa" de CSS ou componente próprio, o padrão é que está
incompleto: melhore o componente comum (vale para todos), não crie um
caminho paralelo.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Definição dos painéis (widgets, datasets, filtros por clique, empresas) | `src/lib/paineis-bi/definicoes.ts` |
| Chamada ao ERP + normalização da resposta | `src/lib/paineis-bi/erp-bi.ts` |
| Montagem/validação da consulta de um widget | `src/lib/paineis-bi/consulta.ts` |
| Permissão, catálogo, registro de acesso | `src/lib/paineis-bi/paineis.ts`, `autorizacao-paineis.ts` |
| Tela do painel (filtros, grade, chips, exportar) | `src/modules/paineis-bi/components/PainelBiPage.tsx` |
| Widgets | `WidgetIndicadoresBi`, `WidgetGraficoBi`, `TabelaDadosBi`, `WidgetCartao` |
| Layout (único CSS do módulo) | `src/modules/paineis-bi/components/PainelBi.module.css` |
| Cores (paleta validada) | `src/modules/paineis-bi/utils/cores.ts` |
| Excel/PDF | `src/modules/paineis-bi/utils/exportarPainel.ts` |
| Admin (ativar, ordem, quem vê, empresas por usuário, metas, uso) | `src/modules/admin-permissoes/components/PaineisBiPainel.tsx`, `MetasPaineisBiPainel.tsx`, `UsoPaineisBiPainel.tsx` |
| Metas de faturamento | `src/lib/paineis-bi/metas.ts` |
| Lista de documentos (gaveta) | `src/modules/paineis-bi/components/DetalheDocumentosBi.tsx` |
| Banco | `db/schema/0197_paineis_bi.sql`, `0198_paineis_bi_empresas_metas_exportacoes.sql` |

## Recursos que a definição liga (sem código novo)

| Recurso | Como ligar | Observação |
|---|---|---|
| Comparar com o ano anterior | `comparar: true` no indicador | Só para fluxo (faturamento, pedidos, devoluções). Saldo (contas a receber/pagar) não tem foto do passado. |
| Indicador de outro dataset | `dataset` no indicador | Ex.: "% do faturamento" no painel de devoluções. |
| Meta | `fonte: "meta"` no indicador (com `dataset`/`metrica` do realizado); `meta: true` no gráfico por mês | Meta de faturamento **bruto**, cadastrada em Admin → Painéis BI → Metas. |
| Indicador calculado | `fonte: "calculo"`, `calculo: { mais, menos, tipo }` | `tipo: "diferenca"` (padrão; ex.: saldo = a receber - a pagar) ou `"razao"` (mais ÷ menos × 100, ex.: % vencido). |
| Contagem de distintos | `fonte: "contagem"`, `contar: "cliente"` | Ex.: clientes com título vencido (com `parametros: { situacao: "vencido" }`). O clique na própria dimensão filtra a contagem. |
| Abas no painel | `secoes: [{ id, titulo }]` no painel e `secao` em cada widget | Ex.: Visão geral / Inadimplência / A vencer. Filtros e cliques valem para todas; só a aba aberta é consultada e exportada. Use quando o painel passar de ~8 widgets ou tiver perguntas diferentes (saldo x cobrança). |
| Recorte fixo de um widget | `parametros` no widget (ex.: `{ situacao: "vencido" }`) | Ranking "Clientes com mais vencido" = ranking de clientes com `situacao=vencido`. O fixo vence o clique, exceto quando é um grupo e o clique é parte dele (`situacao=abertas` + clique em "Em produção"; ver `GRUPOS_FILTRO`). Empresa fixa (`cod_emp`) nunca amplia o que o usuário vê: cruza com o filtro e com a restrição dele. |
| Filtro "Nível" (produção) | `filtros: { nivel: "topo" \| "todos" }` no painel (valor com que abre) | Produto final x componentes, nos datasets ordens/producao/carga. |
| Gráfico que mostra outra métrica que não a 1ª do dataset | `ordenarPor` (+ `exibir` em gráfico) e `limite` alto | O ERP ordena, corta o limite e calcula o ABC pela 1ª métrica do dataset (ex.: peças). Com `ordenarPor`, o portal reordena e recalcula o ABC pela métrica mostrada. Sem isso, "horas por centro" mostrava os 12 maiores em PEÇAS. Só use quando o agrupamento tem poucas linhas (centros, máquinas, operadores); para itens (milhares), deixe a 1ª métrica do dataset como 1ª do widget. |
| Tradução do clique para o filtro | `VALORES_FILTRO_CRUZADO["dataset.dimensao"]` | Quando o código da dimensão não é o valor do filtro (ex.: situação `LIB` → `liberado`; `TP` → `tp`). |
| Gráfico comparativo | `fontes: [...]` (uma série por dataset) + `metricas` com as mesmas chaves | Junta pela dimensão do eixo (ex.: receber x pagar por mês). |
| Linha de saldo | `saldo: { rotulo, mais, menos, acumulado }` + métrica `saldo` em `metricas` | Desenhada como linha sobre as colunas. |
| Filtro "vendas do grupo" | `filtros: { intercompany: true }` no painel | Só faturamento, faturamento líquido e devoluções aceitam; os outros avisam "Não filtrado". Padrão: incluir. |
| Lista de documentos | automática em ranking de cliente/fornecedor/item/representante de dataset com detalhe | Botão "Ver documentos" na linha; soma bate com o agregado; até 500 documentos. |

## Restrição de empresa por usuário

Em Admin → Painéis BI → Quem vê → "Empresas que pode ver". Vale para
todos os painéis do usuário (vazio = todas; administrador sempre vê
todas). É aplicada **no servidor** em toda consulta (`consulta.ts`):
- sem empresa escolhida na tela, consulta só as permitidas;
- empresa fora da lista, no filtro ou no clique, é recusada com 400;
- a gaveta de documentos e as metas seguem a mesma regra.

## Registro de uso

- Toda abertura de painel fica em `portal_bi_acessos`.
- Toda exportação (PDF, Excel e Excel da lista de documentos) fica em
  `portal_bi_exportacoes`, com os filtros aplicados.
- O Admin mostra esses registros na aba "Uso".

## Como criar um painel novo

1. **Dataset no ERP.** Peça à sessão/rota do ERP um dataset curado (SQL
   fixo, com as regras de negócio do Agile BI). Anote dimensões, métricas,
   filtros e se o período é obrigatório (`GET /api/bi/datasets`).
2. **Tipo.** Acrescente o id em `DatasetErp`
   (`src/modules/paineis-bi/types/paineis-bi.types.ts`) e o mapa de filtro
   por clique em `FILTROS_CRUZADOS_DATASET`:
   - `dimensão → parâmetro da API`;
   - `"periodo"` para a dimensão de tempo;
   - `"cod_emp"` para empresa.
   Se o código que a dimensão devolve não é o valor do filtro (ex.:
   situação `LIB` → `situacao=liberado`), use `VALORES_FILTRO_CRUZADO`.
3. **Definição.** Acrescente o `PainelDefinicao` em `PAINEIS_BI`, com
   chave nova (`area-assunto`, ex.: `suprimentos-compras`), área, ícone
   (nome do lucide) e período (`obrigatorio`, `padrao`, `referencia`).
4. **Testar inativo.** Ele nasce inativo: só administradores veem, com o
   selo DEV. Confira os números contra o ERP/Agile BI.
5. **Liberar.** Em Administração → Painéis BI, ative o painel e marque
   quem vê na aba "Quem vê".

Nenhum passo exige migração, rota de API nova ou componente novo.

## Layout: regras fixas

A grade tem 12 colunas. `largura` do widget: `inteira` (12), `metade`
(6) ou `terco` (4). Abaixo de 1100 px tudo vira largura inteira.

1. **Primeiro widget = `indicadores`, largura inteira, de 3 a 6 itens.**
   - Até 5 indicadores ficam numa linha (inclusive a 1280 px); 6 viram
     3 + 3. O componente decide sozinho (`--colunas`), sem CSS no painel.
   - No tablet ficam 3 por linha; no celular, 2.
   - Mais de 6 indicadores: divida em dois widgets de indicadores.
2. **Logo depois, o gráfico principal de tempo** (por mês), largura
   inteira, com `serie` se quiser empilhar (empresa, situação).
3. **Gráficos de composição em pares ou trios:** 2 × `metade` ou
   3 × `terco` na mesma linha. Nunca deixe um `metade` sozinho na linha:
   a soma da linha precisa dar 12.
4. **Rankings (curva ABC) no fim.**
   - Em largura `inteira`, a tabela mostra todas as métricas, a barra de
     participação, o acumulado e a classe.
   - Em `metade`, entra o modo compacto: só a métrica principal,
     participação e classe.
   - Ponha em `inteira` o ranking que precisa de várias métricas.
5. **Título da aba do navegador:** as páginas dos painéis não definem
   `metadata`/`generateMetadata`. A aba fica "Portal Grupo Triel-HT", como
   no resto do portal.
6. **No máximo 6 a 8 widgets por painel.** Se precisar de mais, é outro
   painel (ex.: "Faturamento" e "Devoluções" separados).

## Gráficos: quando usar cada tipo

| Tipo | Use para | Regras |
|---|---|---|
| `colunas` | tempo (mês) e faixas ordenadas (aging) | `serie` empilha; `limite` alto (1000) para tempo |
| `barras` | ranking de nomes (UF, banco, origem) | sempre `ordenarPorValor` + `limite: 10`; o rodapé mostra "os 10 maiores" |
| `pizza` | composição com **até 6** partes (empresa, situação, natureza) | acima de 6, as menores viram "Outros" automaticamente |
| `linha` | tendência com várias séries comparadas | evite com mais de 4 séries |
| `ranking` | curva ABC de clientes, itens, fornecedores, representantes | `curvaAbc: true`, `limite: 200` |

Regras que os componentes já garantem (não refaça no painel):
- **Rótulos de eixo** nunca quebram linha: cortam com "…", e o nome
  inteiro aparece no tooltip. Eixo X até 14 caracteres; eixo Y das barras
  com 160 px e até 19 caracteres.
- **Rótulos que não cabem:** o eixo pula rótulos, mantendo o primeiro e
  o último, em vez de encavalar.
- **Valores:** curtos no eixo e no card ("R$ 12,4 mi") e completos no
  tooltip, na tabela, no Excel e no PDF.
- **Empresa:** sempre o nome curto de `EMPRESAS_BI` (Matriz, Filial, ES,
  Usitec, Versátil), nunca a razão social do ERP. A cor de cada empresa é
  fixa em todos os painéis.
- **Faixa de vencimento:** fica curta no eixo ("31-60 dias", "+1 ano") e
  completa na tabela.
- **Pizza:** a legenda mostra o nome e o percentual.
- **Rankings ordenáveis:** clicar no cabeçalho (nome ou qualquer métrica)
  ordena. O "#" continua sendo a posição na curva ABC.
- **Visão em tabela:** todo gráfico tem o botão "Ver como tabela"
  (acessibilidade: duas cores da paleta têm contraste < 3:1).
- **Espaçamento:** dentro de um widget, elementos irmãos (busca, tabela,
  botão, aviso) nunca ficam soltos num fragmento. Ficam num bloco flex em
  coluna com `gap` (14 px nas tabelas, 12 px no cartão do widget). Mesma
  regra do "Card com mais de uma seção precisa de Stack" do CLAUDE.md.

## Cores

- **Séries:** `PALETA_CATEGORICA` em `cores.ts`, validada com o
  validador do dataviz para os temas claro (#ffffff) e escuro (#1f2124).
- **Cor e entidade:** a cor segue a entidade, nunca a posição. Empresa
  usa `COR_FIXA_EMPRESA`.
- **Cores novas:** não invente. Se precisar, valide antes com
  `validate_palette.js` nos dois modos.
- **Texto do gráfico** (eixo, legenda) usa os tokens de texto, nunca a
  cor da série.
- **Destaque de status nos indicadores:** use só `variante`: `danger`
  para vencido/atrasado, `warning` para bloqueado.

## Interação (clique filtra o painel)

- Clicar numa barra, fatia, coluna ou linha de tabela cria um filtro (o
  chip "Selecionado nos gráficos").
- O gráfico clicado não se filtra pelo próprio eixo, só destaca o valor.
  A série dele (ex.: empresa nas colunas por mês) filtra normalmente.
- Um widget cujo dataset não aceita aquele filtro avisa "Não filtrado
  por …". Não esconda isso.
- Um indicador de período fixo (mês atual, ano atual) não muda com o
  clique num mês.
- Um parâmetro fixo da definição (ex.: `situacao: "liberado"` num
  indicador) vence o filtro do clique.

## Filtros da barra

- **Período:** presets + personalizado. "Tudo em aberto" só existe em
  painel com período opcional. De/Até aparecem preenchidos e desabilitados
  nos presets e somem no "Tudo em aberto".
- **Empresas:** multisseleção de `EMPRESAS_BI`. Vazio = grupo inteiro.
- **Layout:** flex com largura própria por campo (`.filtroPeriodo`,
  `.filtroData`, `.filtroEmpresas`), nunca grade de colunas fixas. Um
  campo que some não pode deslocar os outros.
- **Atualizar** ignora o cache de 10 min do ERP. A hora mostrada é a do
  dado mais antigo na tela.
- **Filtro novo de painel** (ex.: intercompany): entra na barra, em
  `FiltrosPainel` e em `validarFiltros` (`consulta.ts`). Valide sempre
  no servidor; o navegador nunca manda parâmetro livre para o ERP.

## Exportação

O PDF e o Excel saem do que está na tela, com os mesmos filtros e
cliques. Não precisam de código por painel:
- **PDF:** página gerencial com os 6 primeiros indicadores e os 4
  primeiros gráficos (por isso a ordem dos widgets importa), e depois uma
  tabela por gráfico/ranking.
- **Excel:** aba Resumo e uma aba por widget, com número como número e
  código + descrição.

## Segurança e dados

- **Acesso:**
  - a página usa `requirePainelBi`, a API usa `verificarAcessoPainelApi`;
  - administrador vê tudo;
  - os demais veem só painel ativo com permissão própria.
- **Consulta ao ERP:** dataset, agrupamento e métricas saem da definição,
  nunca do navegador. Código de filtro passa por regex; empresa, pela
  lista.
- **Log:** a resposta de sucesso do ERP não vai para o log de chamadas
  externas (`respostaSomenteEmFalha`), por ser dado financeiro.
- **Ambiente de teste:** `ERP_BI_URL` aponta o portal para um ERP
  simulado. Os testes com dado real são só de leitura.

## Checklist antes de liberar um painel

- [ ] `npx tsc --noEmit` e `npx eslint` nos arquivos tocados.
- [ ] Painel aberto inativo a 1920, 1280 e 390 px, nos temas claro e
      escuro, sem rótulo cortado, encavalado ou sobreposto.
- [ ] Cada linha da grade soma 12; os indicadores não deixam card sozinho.
- [ ] Clique em cada gráfico filtra (ou avisa "Não filtrado por").
- [ ] Totais conferidos com o ERP/Agile BI (anote o `geradoEm`).
- [ ] PDF e Excel abertos e conferidos.
- [ ] Ativar e liberar só depois disso.
