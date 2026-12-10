# Plugins 3DX (3DSpace)

Plugins Triel que rodam **dentro do 3DSpace** (TomEE) e registram tudo no banco do Portal. A tela para
administrar fica em **Administração → Plugins 3DX**.

| Jar | Pasta | O que faz |
|---|---|---|
| `triel-3dx-core.jar` | `triel-3dx-core/` | Núcleo comum: entrada única no Collaborative Lifecycle (`LifecycleDispatcher`), configuração vinda do Portal, fila persistente, registro assíncrono no banco (com spool em arquivo), heartbeat dos nós, contexto de sistema e utilitários de MQL |
| `TrielDuplicateTitle.jar` | `triel-duplicate-title/` | `duplicate-title`: título automático na Duplicação |
| `TrielReplaceRevision.jar` | `triel-replace-revision/` | `replace-revision`: atualização da revisão nos conjuntos liberados e obsolescência das revisões anteriores |
| `TrielDrawingConfigLink.jar` | `triel-drawing-config-link/` | `drawing-config-link`: desenho ligado a todas as configurações da peça SOLIDWORKS (liberação, rotina noturna e ação manual) |
| `TrielMaturityState.jar` | `triel-maturity-state/` | `maturity-state`: filtro web (próprio `web-fragment.xml`) na busca `dseng:EngItem/search` e na estrutura `cvservlet/zonequeries` que o integrador do SOLIDWORKS lê: o estado de maturidade de cada objeto é conferido no **banco** (o índice de busca atrasa até ~1,5 min) e, em Ativo, só esse campo é trocado. Em Simulação só registra divergências e custo; qualquer problema devolve a resposta como veio |
| `TrielIefCheckin.jar` + `WEB-INF/classes` | `triel-ief-checkin/` | `ief-checkin`: correção do salvamento pelo conector CAD. A classe da Dassault `ENOIEFCheckinHandler` corrigida (gerada do `ENOIEFCmdHandlers.jar` pelo `build.sh`) e o `IefCheckinGuard` ficam em `WEB-INF/classes`; o jar só traz o modo do Portal, o resumo, o registro dos salvamentos com erro e o autoteste. Ver a seção própria abaixo |
| `TrielAdvancedDuplicate.jar` | `triel-advanced-duplicate/` | `advanced-duplicate`: janela de Duplicação avançada. Filtro web na estrutura (`lifecycle/expand/federated`): o item principal já vem como "Duplicar com Desenhos" e os demais como "Reutilizar". Miniatura do item ao passar o mouse no título (0.3.0). Ver a seção própria abaixo |
| `TrielThumbnail.jar` | `triel-thumbnail/` | `thumbnail-discovery` ("Miniaturas: busca"): acha os itens SOLIDWORKS (última revisão) sem miniatura e coloca na fila do gerador. Ver a seção própria abaixo |
| `TrielLinkable.jar` | `triel-linkable/` | `linkable-refresh` ("Visualização 3D"): acha as peças SOLIDWORKS sem linkable (o que o 3D na web abre) ou com ele desatualizado e pede a geração ao conversor pelo mesmo caminho do botão "Gerar". Ver a seção própria abaixo |
| `TrielThumbnailAgent` (Windows) | `triel-thumbnail-agent/` | `thumbnail-builder` ("Miniaturas: gerador"): agente no servidor do app 3DEXPERIENCE (TUMBSERVER01, 192.168.0.216) que gera as miniaturas da fila pelo PLMThumbnailBuilder da Dassault. Não vai no 3DSpace |

`triel-visualizacao/` é outra coisa: o script que aplica o padrão de visualização do "Abrir com" (3DPlay/3D Navigate). Não é plugin.

## Como funciona

- **Entrada:** o 3DSpace chama `LifecycleDispatcher.Postprocess` (registrado em `META-INF/services` do núcleo). O núcleo repassa a cada plugin que **não está DESLIGADO**. Os plugins são descobertos por `META-INF/services/br.com.trielht.plm.core.PluginModule` de cada jar. Um erro de plugin nunca chega ao usuário.
- **Modo e parâmetros:** vêm de `dbo.portal_3dx_plugins`, relidos a cada 30 s e mudados pela tela, sem reiniciar.
  - `DESLIGADO`: não faz nada.
  - `SIMULACAO`: registra o que faria (itens `seria_*`), sem alterar o 3DX.
  - `ATIVO`: altera o 3DX e registra.
- **Fila:** `dbo.portal_3dx_plugins_execucoes`, status `pendente`.
  - Sobrevive a reinício.
  - Com 2 nós, cada trabalho é pego por um só (`READPAST`/`UPDLOCK`).
  - Trabalho órfão (nó parou no meio) volta à fila depois de 10 min, até 3 tentativas.
  - A `chave_dedup` impede o mesmo trabalho duas vezes.
  - As ações manuais do Portal entram nessa mesma fila.
- **Registro:**
  - uma execução por trabalho;
  - um item por objeto afetado (de → para, foto da hora);
  - eventos técnicos.

  A gravação é feita por uma thread do núcleo: a liberação ou duplicação do usuário nunca espera o banco. Se o banco cair:
  - o registro vai para `spool.dir` e é regravado depois;
  - um trabalho novo roda direto no nó (`Job.local`).
- **Avisos:** o Portal (agendador em `src/lib/plugins-3dx/notificacoes.ts`) envia e-mail para a lista configurada na tela quando:
  - o plugin de revisão troca revisões;
  - qualquer plugin termina em falha ou parcial.

## Banco

- Migração `db/schema/0172_plugins_3dx.sql`: tabelas `portal_3dx_plugins*`.
- Migração `db/schema/0173_plugins_3dx_ambientes.sql`: modo e parâmetros por plugin **e por ambiente** (`portal_3dx_plugins_ambientes`), e o ambiente em execuções, nós, eventos e destinatários. A fila é por ambiente. TESTE herdou o modo de antes; PRODUCAO começa `DESLIGADO`.
- Aplicar as migrações com `sqlcmd ... -f 65001`, senão os acentos do seed ficam corrompidos.
- Login `triel_3dx_plugins`, com permissões mínimas: `sql/criar_login_plugins.sql`. A senha fica só no SQL Server e no arquivo abaixo.

## Arquivo local em cada servidor do 3DSpace

`/App/triel/triel-plugins.properties` (dono `admintriel`, `chmod 600`):

```properties
# OBRIGATÓRIO: TESTE (dev-plm) ou PRODUCAO. Sem ele o nó deixa todos os plugins DESLIGADOS
# (dev e produção usam o mesmo banco e a mesma fila; o ambiente separa config, fila e registros).
ambiente=TESTE
db.url=jdbc:sqlserver://192.168.0.22:1433;databaseName=PortalTrielHT;encrypt=true;trustServerCertificate=true
db.usuario=triel_3dx_plugins
db.senha=<senha>
spool.dir=/App/triel/spool
```

Sem esse arquivo os plugins funcionam no modo `plugin.<chave>.modo` do próprio arquivo (padrão `SIMULACAO`) e só registram no `catalina.out`.

## Versões

Toda mudança em um jar sobe a versão **dele**: a constante `VERSION` do módulo, ou `Core.VERSION` no núcleo. O build grava essa versão no manifesto do jar, e a tela mostra versão e md5 por nó. Correção que não muda o comportamento sobe o último número (1.1.**1**); funcionalidade nova sobe o do meio (1.**1**.0).

**Nota de cada versão:** fica no próprio código, ao lado da versão: `Core.RELEASES` no núcleo e `releases()` em cada módulo (o mais novo primeiro). Na subida do nó, o núcleo grava as notas que ainda não estão em `dbo.portal_3dx_plugins_versoes` (migração 0174; uma linha por componente + versão, nunca sobrescreve). No log aparece `[TRIEL-CORE] N nota(s) de versao registrada(s) no Portal`. O Portal lê em `GET /api/admin/plugins-3dx/versoes[?componente=core|<chave>]`.

Ao mudar um jar: suba `VERSION` **e** acrescente a linha correspondente em `releases()`/`RELEASES`. Texto com acento, uma ou duas frases, do ponto de vista de quem usa.

Versões atuais: núcleo 1.4.0, título (`duplicate-title`) 6.2.1, revisão (`replace-revision`) 7.3.2 (dev-plm desde 04/12/2026, produção desde 07/12/2026), desenho (`drawing-config-link`) 3.2.1, estado pelo banco (`maturity-state`) 1.3.0, salvamento do conector (`ief-checkin`) 1.3.1, visualização 3D (`linkable-refresh`) 0.1.1 no dev-plm desde 10/12/2026 (produção na 0.1.0, que criava todo job sem entradas), busca de miniaturas (`thumbnail-discovery`) 0.1.6 no dev-plm desde 10/12/2026 (produção na 0.1.5), agente de miniaturas (`thumbnail-builder`) 0.2.2 em produção (MINIATURAS-PROD, 192.168.0.213) desde 10/12/2026 (teste na 0.2.1). Documentação completa: "Documentação Técnica - Plugins e melhorias do 3DEXPERIENCE" (pasta Portal Triel-HT).

## Depois de um hotfix ou atualização do 3DEXPERIENCE

O Portal confere o ambiente a cada 15 minutos (Administração > Plugins 3DX; migração 0175), só lendo pela rede, sem login e sem instalar nada no 3DSpace:

- **Versão do 3DSpace** em cada nó de `dbo.portal_3dx_servidores` (build lido de `webapps/3DPlayExperienceModule/.3DPlayExperienceModule.mkversion.mk`). Build mudou = a Dassault foi atualizada.
- **Padrão de visualização** do "Abrir com" (os 4 arquivos de `triel-visualizacao/`), com a mesma regra do `aplicar_padrao_visualizacao.py --conferir`: *aplicado*, *perdido* (voltou ao original da Dassault: reaplicar o script) ou *mudou* (a Dassault alterou o arquivo: analisar no dev-plm antes). Mudou a regra no script? Mude também `src/lib/plugins-3dx/padrao-visualizacao.ts`.
- **Nós dos plugins:** heartbeat parado há 10 min (3DSpace parado, jar apagado por redeploy, sem banco) ou **autoteste** com falha.

**Autoteste** (núcleo 1.3.0+): na subida, o núcleo confere se as classes e métodos internos da Dassault que ele e cada plugin usam (`SelfTest.CORE_REQUIRES` e `requires()` de cada módulo) existem neste 3DSpace e grava `ok`/`falha` no heartbeat. Ao usar uma API nova da Dassault num plugin, acrescente-a em `requires()`.

Toda **mudança** de estado (inclusive a volta ao normal) vira evento e um e-mail por ambiente para a lista do evento **Ambiente 3DX** (destinatário sem plugin). O nó sem resposta só vira erro na segunda verificação seguida, para um reinício não gerar aviso.

## Compilar

No servidor (precisa do JDK do 3DSpace):

```sh
sh build.sh /App/Tomee/Tomee3DSpace/webapps/3dspace/WEB-INF/lib /App/Tomee/Tomee3DSpace/lib
```

Gera `out/` com os jars e `TrielIefCheckin-classes.tar.gz` (classe corrigida para `WEB-INF/classes`). O ief-checkin só é gerado se o `ENOIEFCmdHandlers.jar` tiver o md5 conhecido.

## Instalar (por nó)

1. Copiar para `webapps/3dspace/WEB-INF/lib`:
   - os jars (o ief-checkin tem também a parte de `WEB-INF/classes`, ver a seção dele);
   - o driver `mssql-jdbc-12.x.jre11.jar` (o 3DSpace não tem driver JDBC de SQL Server).
2. Remover os jars antigos com o mesmo nome. As versões anteriores tinham uma classe de entrada própria cada uma; agora a entrada é só o núcleo.
3. Reiniciar o nó pelo `systemctl`.
4. Em Plugins 3DX → Visão geral, o nó deve aparecer com versão, md5 e "ok" em até 1 min.

**Na atualização (hotfix/upgrade) da plataforma:**
- confira se os 5 jars continuam no `WEB-INF/lib`, porque a Dassault pode recriar a pasta;
- refaça os testes de cada plugin no `dev-plm` antes da produção.

## replace-revision: conjunto reservado e vigia de duplicidade (7.3.0)

**O defeito (04/12/2026, conjuntos 311033 e 220444):** a troca de revisão da Dassault (`IConnectionAuthoringServices.replace`)
**sempre** cria uma `VPMInstance` nova e apaga a antiga. Para instância de produto o algoritmo é fixo: `replaceAlgorithmKindOf`
devolve 0 (DuplicateDelete) no adaptador padrão, e só o EBOM usa o ChangeTo, que mantém a instância. Nenhum parâmetro muda isso,
e as instâncias novas têm `physicalid` e `logicalid` novos (conferido no dev-plm). O conector do SOLIDWORKS salva a estrutura
pelo ID da instância que o cliente guardou (`ENOPSUIEFObjectAuthoringAdapterServices.updateXCADInstances`). Quem estava com o
conjunto aberto antes da troca salva com o ID antigo, que não existe mais, e o conector cria outra instância. Resultado: o
componente fica duplicado na estrutura do 3DX, na mesma posição. O arquivo do SOLIDWORKS não fica duplicado.

**Proteção 1 — conjunto reservado não é trocado na hora.** Logo antes da troca, o plugin confere `reserved`/`reservedby` do pai.
Se o pai estiver reservado:
- fica como está, com o item `pai_reservado` na execução e no e-mail de revisão trocada;
- o plugin enfileira um trabalho `reagendado`, que tenta de novo só esses pais a cada `reservaEsperaMin` (padrão 30), sem
  esperar a liberação e sem obsoletar de novo;
- passado `reservaPrazoHoras` (padrão 24) com o pai ainda reservado, vira `pai_reservado_pendente`: falha, com aviso por e-mail
  para a lista "Falha do plugin", e o conjunto não é trocado. Depois que a reserva sair, use Reprocessar no Portal.

Se, na nova tentativa, o pai já não usar nenhuma revisão anterior (alguém atualizou e salvou no SOLIDWORKS), ela registra o
item `pai_ja_atualizado` e não troca nada (7.3.2). Se outra revisão for liberada nesse meio tempo, a nova tentativa encerra (a peça não está mais RELEASED) e a liberação nova
cuida desses pais. Sem reserva não há como saber se alguém está com o conjunto aberto (foi o caso do 220444). Para isso existe
a proteção 2.

**Proteção 2 — vigia de duplicidade (só leitura).** A cada `vigiaIntervaloMin` (padrão 60; os dois nós agendam, mas só enfileira
quem não achar uma vigia no intervalo), o plugin pega no Portal os conjuntos que ele atualizou em ATIVO nos últimos `vigiaDias`
(padrão 30). Em cada um, procura instâncias da peça trocada com a mesma matriz de posição (`LPAbstractInstance.V_matrix_1..12`,
arredondada a 1e-6).
- Cada duplicidade nova vira o item `duplicidade_encontrada` (falha) e um e-mail próprio para a lista "Falha do plugin", com
  o que fazer.
- A mesma duplicidade (mesmo conjunto e mesmas instâncias) não é avisada de novo.
- Rodada sem nada novo fica "ignorada".
- Para conferir na hora: em Ações > Conjuntos com componente duplicado, escolha o período em dias. As já avisadas aparecem
  como `duplicidade_ja_avisada`.
- `vigiaAtivo=false` desliga a vigia.

Gatilhos novos `reagendado` e `vigia`: migração 0186.

**7.3.1 — só a revisão mais nova dispara a troca.** A trava antiga comparava `id` com `last.id`, mas no 3DX `last.id` devolve
o próprio objeto (e `islast` é TRUE) em todas as revisões, então ela nunca barrava nada. Na prática:
- quando o plugin obsoleta as revisões anteriores, o serviço de maturidade leva junto os objetos CAD ligados, e cada um
  passava pelo `onPostprocess` como se fosse uma liberação. Isso gerava execuções "barradas" (não ficou RELEASED, estado
  OBSOLETE, ator User Agent). Eram inofensivas, mas apareceram 16 em produção antes de 04/12/2026;
- liberar uma revisão antiga com outra mais nova já criada rebaixaria os conjuntos.

Agora a trava usa `majorids.lastmajorid` (physicalid da revisão mais nova) comparado ao physicalid do objeto liberado.

## ief-checkin: correção do salvamento pelo conector CAD

**O defeito (Dassault, `ENOIEFCmdHandlers.jar`):** a cada salvamento pelo conector do SOLIDWORKS, o `ENOIEFCheckinHandler.execute()` liga um timer
(`Executors.newScheduledThreadPool(1)`, conferência de cancelamento a cada 2 s), guarda num campo **estático** e só o encerra no cancelamento, e aí
encerra o do último salvamento de qualquer pessoa. Cada salvamento deixa uma thread viva até o reinício; o timer de um salvamento cancelado fica limpando
o cache da sessão do usuário e quebra os salvamentos seguintes (NPE em `ENOIEFCommitHandler.run:143`, o erro "null"/`Map.get` ao salvar).

**A correção:** o `build.sh` gera a classe corrigida a partir do jar instalado (`tool/PatchCheckinHandler.java`, ASM interno do JDK 21): o
`execute()` original vira `triel$execute()` sem nenhuma outra mudança, e o novo `execute()` chama `IefCheckinGuard.enter()`, o original e
`exit()` (ou `failed()` no erro); a 1.1.0 passa o handler em `enter(this)`. O `newScheduledThreadPool` vira `IefCheckinGuard.newScheduler` (threads `triel-ief-checkin-N`). O
`IefCheckinGuard` (`classes-src/`) não depende do núcleo: sem o jar do plugin, o salvamento segue o original.

| Modo | Comportamento |
|---|---|
| `DESLIGADO` | Exatamente o original da Dassault, sem contar nada |
| `SIMULACAO` | Original, mas conta salvamentos, timers deixados vivos e cancelamentos (resumo no registro de eventos) |
| `ATIVO` | Encerra o timer de cada salvamento no fim dele |

- **Timer órfão (1.1.0):** cada timer sabe de qual salvamento é e se ele já terminou. Quando a Dassault desliga um timer a partir do timer ou do salvamento de **outro** usuário/salvamento, o guard avisa: *órfão nasceu* (cancelamento durante o salvamento desligou o timer de outro; vira evento) ou *órfão agiu* (o timer de um salvamento cancelado e já terminado detectou o cancelamento de novo: limpou o cache da sessão, abortou o salvamento em andamento e desligou o timer de outro; vira **execução em falha** com o usuário afetado). Reproduzido no dev-plm em 26/11/2026: cancelar um salvamento e salvar de novo em seguida, sem fechar o SOLIDWORKS, leva ao erro "Map.get … null" (`ENOIEFCommitHandler.run:143`) nos salvamentos seguintes.
- **Ativo (1.2.0):** ao entrar em Ativo (e a cada 15 s), os timers de salvamentos já terminados que sobraram da Simulação, órfãos inclusive, são encerrados na hora, sem reinício. E quando a Dassault manda desligar o timer de um salvamento em andamento por causa do cancelamento de **outro**, a correção desliga o timer do salvamento cancelado (o que ela pretendia) e mantém o do outro.
- **Verificação de cliente antiga (1.3.0):** a Dassault cria, a cada operação, uma verificação "o SOLIDWORKS ainda existe?" (`ENOIEFClientExistanceVerifier`, um `java.util.Timer` de 30 s, guardado na sessão em `MCAD_CLIENT_CHECK_TIMER`) e o cliente só avisa a mais recente. A de um salvamento cancelado não é encerrada: ~60 s depois ela conclui que o cliente sumiu, aborta o salvamento em andamento (caixa de erro em branco), limpa o cache da sessão e marca a operação como cancelada (o que reativa os timers órfãos). A classe interna `ENOIEFClientExistanceVerifier$ENOIEFExistanceVerifier` corrigida (gerada do `ENOIEFCmdManagers.jar` por `tool/PatchVerifier.java`, md5 em `IefCheckinModule.DASSAULT_MANAGERS_JAR_MD5`) chama `IefCheckinGuard.verifierTick` no início de `run()`: verificação que já não é a atual da sessão (outra a substituiu, ou a chave foi removida no fim normal de um salvamento posterior), em Ativo, se encerra sem agir; em Simulação, registra quando vai agir. A externa continua no jar (mesmo carregador: o autoteste confere o *nest host*).
- **Aviso próprio (1.2.0):** as execuções com gatilho `salvamento` não entram em "Falha do plugin": vão para o evento `salvamento_conector` ("Salvamento derrubado ou com erro"), num e-mail-resumo por ambiente a cada rodada do agendador.
- **Resumo:** evento a cada `resumoMinutos`.
- **Salvamento com erro no servidor:** vira execução em falha (gatilho `salvamento`, até `maxFalhasPorHora`), que entra no aviso "Falha do plugin".
- **Autoteste:** confere se a classe corrigida está carregada (`triel$execute`) e se o `ENOIEFCmdHandlers.jar` é o mesmo de onde ela foi gerada
  (md5 em `IefCheckinModule.DASSAULT_JAR_MD5`). Se um hotfix trocar o jar, o autoteste falha e o Portal avisa: nossa classe estaria por cima da
  nova. Nesse caso, remover a classe corrigida (abaixo) ou refazer a análise e gerar de novo no dev-plm.
- **Testes:** `tool/GuardTest.java` (modos, erro, cancelamento, aninhamento) e `tool/VerifyLoad.java` (verificação completa do bytecode, rodada pelo `build.sh`).

**Instalar (por nó, com reinício):**

```sh
W=/App/Tomee/Tomee3DSpace/webapps/3dspace/WEB-INF    # em produção: Tomee3DSpaceNode1 / Node2
tar xzf out/TrielIefCheckin-classes.tar.gz -C $W/classes --no-same-owner --no-overwrite-dir
cp out/TrielIefCheckin.jar $W/lib/
chown -R admintriel:admintriel $W/classes/br $W/classes/com/dassault_systems/MCADIntegration/server/handler/ENOIEFCheckinHandler.class \
  "$W/classes/com/dassault_systems/MCADIntegration/server/manager/ENOIEFClientExistanceVerifier\$ENOIEFExistanceVerifier.class" $W/lib/TrielIefCheckin.jar
```

**Remover (volta ao original da Dassault, com reinício):** apagar `$W/classes/com/dassault_systems/MCADIntegration/server/handler/ENOIEFCheckinHandler.class`, `$W/classes/com/dassault_systems/MCADIntegration/server/manager/ENOIEFClientExistanceVerifier$ENOIEFExistanceVerifier.class`,
`$W/classes/br/com/trielht/plm/ief/` e `$W/lib/TrielIefCheckin.jar`. Trocar o modo pelo Portal não precisa de reinício.

Migração `db/schema/0180_plugins_3dx_ief_checkin.sql` (TESTE nasce em Simulação, PRODUCAO em Desligado; gatilho `salvamento`).

## advanced-duplicate: Duplicação avançada

**Ação inicial (0.2.0).** O filtro lê a resposta de `POST /resources/lifecycle/expand/federated` só quando o pedido é de duplicação
(`"command":"duplicate"`) e ajusta o atributo `expand::defaultAction` de cada objeto, que a janela (`AdvancedView.js`) usa como ação inicial
da linha: principal → `acaoPrincipal` (padrão `duplicar_com_desenhos`, só para SOLIDWORKS/CATIA V5 com Duplicar entre as capacidades), demais →
`acaoFilhos` (padrão `reutilizar`, só se a capacidade existir e o objeto não "seguir o pai"). Simulação registra o que mudaria. Resposta
assíncrona, comprimida, acima de `maxBytes` ou fora do formato: sai como veio. Teste: `tool/RewriterTest.java`.

**Miniatura (0.3.0).** Passando o mouse no **Título** de uma linha aparece a imagem do item, a mesma do Comparador
(`/resources/compare/thumbnailUrl/{physicalId}`, da Dassault). Três endereços no filtro (`ThumbnailUi`), todos parados em Desligado:

| Endereço | O que o filtro faz |
|---|---|
| `GET /webapps/AdvancedView/AdvancedView.js` | Sai como veio + um carregador fixo de ~400 bytes no fim (ETag com `-trielN`, sem 304/Range para emendar) |
| `GET /webapps/TrielAdvancedDuplicate/miniatura.js` | Sem cache. Em Ativo com `miniatura` marcado: o código do balão (`resources/META-INF/triel-advanced-duplicate/miniatura.js`); senão, script vazio |
| `GET /webapps/TrielAdvancedDuplicate/evento?v=&m=` | Falha vista no navegador → evento "aviso" no Portal (até 3 por janela, 50 por dia por nó) |
| `GET /webapps/TrielAdvancedDuplicate/orientacao?pid=` | (0.4.0) `{"girar":true}` se o item é montagem SOLIDWORKS (`VPMReference` com `from[VPMInstance]` e `to[XCADItem]`); consulta só de leitura, guardada por item no nó |
| `POST /webapps/TrielAdvancedDuplicate/descricoes` | (0.4.0) corpo = physicalids; devolve `{physicalid: descrição}`; só para usuário logado (sem sessão: 401), leitura com o contexto de sistema (a sessão vem sem contexto de segurança e não enxerga o VPLM); lotes de 200 por `temp query ... physicalid matchlist` |

- Em `/webapps/*` o `BypassAuthFilter` da Dassault repassa o pedido com `forward`; por isso o mapeamento do `web-fragment.xml` tem `FORWARD`.
- O `AdvancedView.js` fica em cache por 7 dias no **navegador** de cada usuário (`StaticContentCachingFilter2` no web.xml).
  O carregador não decide nada: quem decide é o `miniatura.js`, sem cache. Ligar/desligar pelo Portal vale na hora, mas o
  carregador só chega a cada navegador quando a cópia dele vencer (até 7 dias). Ctrl+F5 não adianta (o arquivo só é
  carregado quando a janela abre). O proxy do 3DDashboard busca o arquivo de novo várias vezes por dia e não segura.
- **Não** adianta trocar `uwp.widgetCompiler.cache.version`: a data no caminho dos widgets é a versão do próprio
  3DDashboard (`app_version.txt`, `dsVersion`), conferido no dev-plm em 27/11/2026.
- Para um navegador específico na hora: de dentro de um widget do 3DSpace no 3DDashboard, buscar
  `require.toUrl('DS/AdvancedView/AdvancedView.js')` com `fetch(..., {cache: 'reload'})`; isso atualiza o cache do navegador
  e o do proxy. Ou limpar "Imagens e arquivos armazenados em cache" do navegador.
- O balão roda dentro de try/catch: qualquer erro esconde o balão e a janela segue a da Dassault. Só age na grade
  `.assemblyTreeListContainer` com `wux-identifier="duplicate"`, coluna 0 (Título), e acha o item por `getCellInfosFromHtmlElement`
  (`nodeModel.options.physicalId`). Endereço do 3DSpace via `i3DXCompassServices`.
- **Montagem SOLIDWORKS gira (0.4.0).** O lote PLMThumbnailBuilder da Dassault grava a imagem da montagem com o eixo Z para
  cima ("em pé"); o 3DPlay mostra a mesma montagem com o Y para cima. As duas são vistas isométricas do mesmo ponto, então
  girar a imagem −120° no plano deixa igual ao 3DPlay (conferido em 29/11/2026 com 289999, 309949 e 73938; a peça 49317 já
  sai certa). O balão gira e reenquadra num canvas (recorta o fundo branco quando o FCS libera a leitura dos pixels; senão
  enquadra a imagem girada inteira). A imagem gravada no 3DX não muda: o arquivo fica no store de streams (`plmx`, formato
  `6`, com checksum) e só o lote/serviço interno da Dassault grava ali — telas da Dassault continuam mostrando em pé.
- **Janela maior e coluna Descrição (0.4.0).** A janela é um painel modal do widget (`.command_dialog.dupDlg`, não um
  WUX Dialog) com `width/height/max-*` fixos no `style` e o `.modal-body` com altura fixa calculada na abertura. O script
  muda os dois para `janelaLarguraPct`×`janelaAlturaPct` **do widget** (98×95; 0 = não mexe), mantendo a folga do título e
  dos botões, e refaz quando o widget muda de tamanho. A janela não sai do widget (iframe): maximizando o widget ela fica
  maior. Com a estrutura carregada, pede as descrições (`attribute[PLMEntity.V_description]`) numa ida só e inclui a coluna
  `trielDescricao` logo depois do Título (`dgv.columns = [...]` + `setAttribute` em lote com `prepareUpdate/pushUpdate`).
  A descrição não vem na resposta do expand (a janela não pede esse atributo). Falha = janela como a da Dassault.
- Parâmetros: `miniatura` (padrão **desmarcado**), `miniaturaAtrasoMs` (350), `miniaturaLargura` (200 px), `miniaturaTimeoutMs` (5000), `miniaturaNaoGirar` (padrão desmarcado = gira as montagens), `janelaLarguraPct` (98), `janelaAlturaPct` (95), `janelaSemDescricao` (padrão desmarcado = mostra a coluna).
- Autoteste: `ExpandResponse#fromResultAsJSON`, `INode#getDefaultAction`, `CompareWebService#fetchThumbnailUrl` e os trechos do
  `AdvancedView.js` (`UI_MARKERS` para a ação inicial, `THUMB_MARKERS` para a miniatura; faltando, só a parte afetada fica de fora).

Migração `db/schema/0181_plugins_3dx_advanced_duplicate.sql` (TESTE nasce em Simulação, PRODUCAO em Desligado).

## Miniaturas: thumbnail-discovery + thumbnail-builder

Refeito no padrão do Portal a partir do 3DXThumbnailGenerator da SKA (`\\TUMBSERVER01\App\SKA`, IP 192.168.0.216, só executável). As peças
já ganham miniatura pelo próprio 3DX; as montagens SOLIDWORKS dependem deste lote.

**Regra "tem miniatura"** (a mesma do serviço da Dassault `CompareWebService#fetchThumbnailUrl`): existe um
`PLMDerivedObjRepresentation` com o `physicalid` do item ou do `3DShape` ligado a ele (`from[VPMRepInstance]`).

**thumbnail-discovery** (`TrielThumbnail.jar`, no 3DSpace):
- a cada `intervaloMin` busca `VPMReference` alterados desde a busca anterior (30 min de folga; na subida do nó, as
  últimas `recuperarHoras`), `revision == last` e `to[XCADItem]` (CAD externo) quando `origem` não está vazio;
- separa os sem miniatura e enfileira um trabalho para `thumbnail-builder` (`chave_dedup = thumb:<physicalid>:<modified>`);
  o que o gerador já tentou nas últimas 24 h não volta; se ele concluiu e a miniatura não apareceu, vira item
  "nao_confirmada";
- com dois nós, só o primeiro (por nome) com heartbeat recente busca; buscas sem nada novo não viram execução (log do
  3DSpace + resumo por hora nos eventos);
- **Carga antiga** (Portal → Ações): trabalho `{"acao":"carga_antiga","de","ate","maxItens"}`, mesma busca dia a dia,
  gatilho `carga_antiga` (o gerador atende depois dos novos). "Cancelar pendentes" no mesmo cartão cancela de uma vez
  os itens da carga que ainda esperam no gerador e as buscas de carga que não começaram (a busca em andamento termina);
- **Gerar miniatura de um item** (0.1.5; Portal → Ações → Reprocessar um item → "Miniatura (gerar de novo)"): trabalho
  `{"acao":"gerar","nome":"prd-..."}`; acha a última revisão pelo nome (PLM_ExternalID), sem filtro de origem, e manda
  para o gerador com gatilho `manual` mesmo que já tenha miniatura (para refazer uma errada) e sem olhar as tentativas
  das últimas 24 h;
- Simulação: registra o que enfileiraria; gerador Desligado: não enfileira.

**thumbnail-builder** (agente Java no Windows, `triel-thumbnail-agent/`):
- o 3DSpace nunca pega esses trabalhos (a fila do núcleo só entrega trabalhos dos plugins carregados no nó);
- pega `loteTamanho` itens (`READPAST`), monta o XML a partir do modelo do PLMThumbnailBuilder do ambiente (o mesmo da
  SKA: só troca `PLM1SelectObjID` por um `PLM1SelectObj` por item, o `CachePath` e o `targetDir`; conferido idêntico ao
  XML que a SKA gera) e roda `CATBatchStarter -input <xml> -output <saida> -allow_visu`;
- resultado por item pelo relatório `<titulo><revisao>.htm` do lote; tempo esgotado ou erro: volta para a fila (3
  tentativas); nunca roda junto com outro CATBatch (ex.: o app da SKA);
- heartbeat, autoteste (CATBatchStarter, modelo XML com os trechos esperados, pasta de trabalho), notas de versão e
  eventos nas mesmas tabelas dos plugins (`core_versao = "agente"`);
- Simulação: monta o XML e registra (execução "ignorada"), sem CATBatch;
- Visão geral do Portal: ritmo das últimas 24 h (lote = trabalhos do mesmo nó com o mesmo `iniciado_em`; itens/h pela
  soma da duração dos lotes + `pausaEntreLotesSeg`) e a previsão de quando a fila atual acaba.

**Compilar e instalar o agente:** `sh triel-thumbnail-agent/build-agente.sh <mssql-jdbc-12.8.1.jre11.jar>` num Windows com
JDK 21 (gera `out/TrielThumbnailAgent/` com runtime próprio via `jlink`) e seguir `dist/LEIA-ME.txt` (pasta por ambiente,
`agente.properties` com a senha do banco só no servidor, modelo XML + `Parameters.dtd` da SKA, tarefa agendada no logon do
usuário do app 3DEXPERIENCE). Testes: `tool/LoteTest.java` (14).

Migração `db/schema/0182_plugins_3dx_miniaturas.sql` (os dois plugins; gatilhos `descoberta` e `carga_antiga`; TESTE em
Simulação, PRODUCAO em Desligado).

## Visualização 3D: linkable-refresh

O 3D na web das peças SOLIDWORKS abre o **linkable** (saída derivada ExactGeometry): um stream do 3DShape com label
`CATIAV5INV6`. A regra da Dassault `SOLIDWORKS|onXCADSave|SLDPRT|ExactGeometry` já cria um job a cada salvamento, mas
muitos falham ou ninguém pega (no dev, ago/2026: 157 falhas sem executor e 55 em Submitted). O plugin acha os buracos e
pede de novo, sem afogar o conversor.

**Regra (sem abrir arquivo):** pelo atributo `StreamDescriptors` do 3DShape
(`SDv2(n,'label',tipo,'{MD5}próprio','{MD5}origem','ext','nome')`), só na última versão:
- sem stream `CATIAV5INV6` = **sem linkable**;
- md5 de origem do linkable diferente do md5 do stream `CATXCAD3DDocument` (o SLDPRT) = **desatualizado**;
- sem `CATXCAD3DDocument` = ignorado (não há de onde gerar). Comparação em maiúsculas.

**Geração (`Geracao.java`):** o mesmo caminho do botão "Gerar" das Saídas derivadas
(`expandAndCreateJobs` → `ENODOWebServiceExpdCreateJobs.createJobFromInfo`, lido no bytecode da R2026x):
`ENODOJobCompletionServices.getRepresentation`/`getSourceFormat`, regra `ondemand` com alvo ExactGeometry
(`PLMDerivedFormatJobServices.getApplicableRules`), família CAD como objeto do job (`GetModelIdentifier`) com as
configurações em `addMapFamilyObjects` (`GetFamilyIds`), e `createPLMDOJobKeyAttributes` + `createDerivedFormatJobs`.
**Um job por família CAD** (`DOJob_<xcadmodel>_<rev>_<n>`), como o botão. Nada é gravado à mão. A `createApplicableJobs`
da Dassault não serve (recusa SOLIDWORKS: "Family data not supported").

**Ciclo** (no primeiro nó, por nome, entre os que deram sinal nos últimos 3 min):
- **busca** a cada `intervaloMin` (30): 3DShapes alterados desde a busca anterior (30 min de folga; na subida do nó, as
  últimas 24 h) → lista `portal_3dx_linkable_pendencias` (uma linha por ambiente e família); famílias em dia saem;
- **envio**: tira da lista até `maxPorRodada` (20) famílias paradas há `esperaMin` (60, tempo para o job do próprio
  salvamento) e, se a fila do conversor tiver menos de `limiteFila` (50) jobs de linkable não concluídos, enfileira um
  trabalho por família (gatilho `descoberta`, dedup `lk:<physicalid da família>:<md5>`; a mesma versão não é tentada de
  novo em 24 h);
- **trabalho** (`{"acao":"familia"}`): confere de novo; já em dia = ignorada; já tem job da família no conversor =
  `ja_na_fila`; fila cheia = nova tentativa em 15 min; Simulação = item `seria_gerado`; Ativo = item `job_criado`;
- **conferência** a cada 5 min das famílias com job: concluído e linkable em dia = `linkable_confirmado` (sai da lista);
  falha do conversor, concluído sem linkable ou parado além de `prazoConversorHoras` (6) = `linkable_falhou` (execução
  com falha → aviso "Falha do plugin"). Família com falha só é pedida de novo se a peça for salva de novo ou pelo botão
  Gerar;
- **varredura completa** todo dia na `horaVarredura` (2 h): a base inteira, lista refeita e totais em
  `portal_3dx_linkable_censo` (os números da tela, inclusive em Simulação). No dev, ~71 mil 3DShapes em menos de 1 min.

**Ações manuais (Portal):** "Reprocessar um item" → "Visualização 3D (gerar linkable)" (`{"acao":"gerar","nome"}`;
aceita prd-, xcadmodel-, 3sh- ou o título; gera mesmo em dia) e o cartão "Visualização 3D: varredura do linkable"
(`{"acao":"varredura"}` = base inteira, ou com `de`/`ate` = só as peças alteradas no período, dia a dia; não cria job).

**Portal:** aba **Visualização 3D** (resumo por ambiente, última varredura, pendências com busca/filtro e botão Gerar
por linha), linha de situação no cartão do plugin na Visão geral, parâmetros na Configuração e `job_criado` contado
como alteração no relatório diário. Rota `GET /api/admin/plugins-3dx/linkable`.

**Classpath extra do build:** `ENODerivedOutputJobServices.jar`, `ENODONavServices.jar`,
`ENODerivedFormatWebservices.jar`, `ENODerivedFormatCommon.jar` (todos do `WEB-INF/lib`). O autoteste confere
`createDerivedFormatJobs`, `getApplicableRules`, `GetFamilyIds` e `getRepresentation`.

**Modos:** Desligado = nada; Simulação = busca, varredura e lista funcionam, nenhum job é criado; Ativo = cria os jobs.
Quem converte é o conversor do SOLIDWORKS (SLDSRV02 em produção; no dev, a SLDSRV03 quando ligada).

Migração `db/schema/0190_plugins_3dx_linkable.sql` (as duas tabelas, GRANTs para `triel_3dx_plugins`, o plugin no
catálogo; TESTE em Simulação, PRODUCAO em Desligado).
