package br.com.trielht.plm.lifecycle;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Job;
import br.com.trielht.plm.core.JobQueue;
import br.com.trielht.plm.core.Mx;
import br.com.trielht.plm.core.PluginConfig;
import br.com.trielht.plm.core.PluginModule;
import br.com.trielht.plm.core.Release;
import br.com.trielht.plm.core.Report;

import com.dassault_systemes.lifecycle.itf.CompletionData;
import com.dassault_systemes.lifecycle.itf.CompletionObject;
import com.dassault_systemes.platform.model.Oxid;
import com.dassault_systemes.platform.model.itf.IConnectionAuthoringServices;
import com.dassault_systemes.platform.model.itf.nav.INavBusConnection;
import com.dassault_systemes.platform.model.itf.nav.INavBusObject;
import com.dassault_systemes.platform.model.itf.nav.INavBusProvider;
import com.dassault_systemes.platform.model.itf.nav.NavBusConnectionReplaceWrapperInfo;
import com.dassault_systemes.platform.model.services.AuthoringServicesProvider;
import com.dassault_systemes.platform.model.services.IdentificationServicesProvider;
import com.dassault_systemes.platform.model.services.NavigationServicesProvider;
import com.matrixone.apps.domain.util.ContextUtil;

import jakarta.json.Json;

import matrix.db.Context;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Hashtable;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;

/**
 * Atualizacao automatica de revisao nos conjuntos LIBERADOS (plugin "replace-revision").
 *
 * Na liberacao (Change Status -> RELEASED) da ultima revisao de um Physical Product, um trabalho entra na fila e a
 * liberacao do usuario termina na hora. Na fila:
 *  1. espera a liberacao ser gravada (RELEASED); se nao for, o trabalho e ignorado;
 *  2. acha as instancias (VPMInstance) de revisoes ANTERIORES dentro de pais RELEASED (um expand por revisao);
 *  3. por pai, troca todas as instancias de uma vez (replace em lote da Dassault, transacao propria); se o lote
 *     falhar, tenta uma a uma; grava no historico do pai "Update Revisions";
 *  4. revisoes anteriores RELEASED viram OBSOLETE (servico de maturidade da propria tela, com os objetos de CAD).
 * Pais em outros estados nao sao tocados (aparecem no registro como "pai_nao_liberado").
 * O conjunto pai NAO ganha revisao. Repetivel: rodar de novo so trata o que faltou.
 *
 * Conjunto RESERVADO (7.3.0): nao e trocado na hora. A troca cria uma instancia nova (o servico da Dassault apaga a
 * antiga e cria outra, com outro physicalid) e o SOLIDWORKS de quem reservou, com a sessao aberta antes da troca,
 * ainda conhece a instancia antiga: ao salvar, o conector nao a acha e cria outra -- o componente fica duplicado no
 * 3DX (casos 311033 e 220444, 04/12/2026). O conjunto reservado fica para um trabalho "reagendado" (a cada
 * reservaEsperaMin) ate a reserva sair; passado reservaPrazoHoras, vira falha (aviso por e-mail) e fica como esta.
 *
 * Vigia de duplicidade (7.3.0): a cada vigiaIntervaloMin, confere os conjuntos que o plugin atualizou nos ultimos
 * vigiaDias e avisa quando o componente trocado aparece mais de uma vez na mesma posicao (a assinatura do salvamento
 * com sessao antiga). So leitura; cada duplicidade e avisada uma vez. Acao manual no Portal: {"acao":"vigia","dias":N}.
 *
 * Parametros (Portal): maxInstancias, esperaLiberacaoSeg, obsoletarAnteriores, papel (so para acao manual),
 * reservaEsperaMin, reservaPrazoHoras, vigiaAtivo, vigiaIntervaloMin, vigiaDias.
 * Acao manual no Portal: parametros {"nome": "<nome da peca>"} -- usa a ultima revisao, que deve estar RELEASED.
 */
public class ReplaceRevisionModule implements PluginModule {

    public static final String KEY = "replace-revision";
    public static final String VERSION = "7.3.2";

    private static final String CHANGE_STATUS = "Change Status";
    private static final String RELEASED = "RELEASED";
    private static final String OBSOLETE = "OBSOLETE";
    private static final String INSTANCE_REL = "VPMInstance";
    private static final String HISTORY_EVENT = "Update Revisions";
    private static final String MATURITY_CLASS = "com.dassault_systemes.rest.service.lifecycle.MaturityResource";
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    /** Uma instancia a substituir. */
    private static final class Target {
        String instancePid;
        String oldRev;
    }

    /** Um conjunto pai NAO liberado: fica como esta (uma linha no registro, com quantas instancias). */
    private static final class Kept {
        String pid;
        String type;
        String name;
        String revision;
        String title;
        String state;
        String owner;
        int instances;
        final TreeSet<String> oldRevs = new TreeSet<>();
    }

    /** Um conjunto pai e as instancias dele a trocar. */
    private static final class Parent {
        String id;
        String pid;
        String type;
        String name;
        String revision;
        String title;
        String owner;
        final List<Target> targets = new ArrayList<>();
        final TreeSet<String> oldRevs = new TreeSet<>();
        /** quem reservou (null = livre), conferido logo antes da troca */
        String reservedBy;
        String reservedStart;

        String label() {
            return name + " " + revision + " '" + title + "'";
        }
    }

    @Override
    public String key() {
        return KEY;
    }

    @Override
    public String version() {
        return VERSION;
    }

    private java.util.concurrent.ScheduledExecutorService watch;

    /** Vigia de duplicidade: confere a cada 5 min se chegou a hora (intervalo do Portal muda sem reiniciar). */
    @Override
    public void start() {
        watch = DuplicateWatch.schedule();
    }

    @Override
    public void stop() {
        if (watch != null) watch.shutdownNow();
    }

    /** Partes internas da Dassault que este plugin usa (autoteste na subida; ver PluginModule.requires). */
    @Override
    public List<String> requires() {
        return List.of(
                MATURITY_CLASS + "#maturityChange_internal",
                "com.dassault_systemes.lifecycle.itf.CompletionData",
                "com.dassault_systemes.platform.model.services.AuthoringServicesProvider#getConnectionAuthoringServices",
                "com.dassault_systemes.platform.model.itf.IConnectionAuthoringServices#replace",
                "com.dassault_systemes.platform.model.services.NavigationServicesProvider#getNavBusProvider",
                "com.dassault_systemes.platform.model.itf.nav.INavBusProvider#createNavBusConnection",
                "com.dassault_systemes.platform.model.itf.nav.INavBusProvider#createNavBusObject",
                "com.dassault_systemes.platform.model.itf.nav.NavBusConnectionReplaceWrapperInfo",
                "com.dassault_systemes.platform.model.services.IdentificationServicesProvider#getOxidService");
    }

    /** O mais novo primeiro. Toda mudanca neste jar sobe VERSION e ganha uma linha aqui. */
    @Override
    public List<Release> releases() {
        return List.of(
                Release.of("7.3.2", "2026-12-04", "Nova tentativa de conjunto reservado: quando o conjunto já foi "
                        + "atualizado por alguém nesse meio tempo (por exemplo no SOLIDWORKS), a execução registra "
                        + "\"Conjunto já atualizado\" em vez de só \"0 trocadas\"."),
                Release.of("7.3.1", "2026-12-04", "Só a revisão mais nova da peça dispara a troca. A conferência "
                        + "antiga não funcionava no 3DX (toda revisão se apresentava como a última), então as revisões "
                        + "que o próprio plugin obsoletava entravam na fila e terminavam como \"barradas\"; e liberar uma "
                        + "revisão antiga depois de criada uma mais nova trocaria a mais nova pela antiga nos conjuntos."),
                Release.of("7.3.0", "2026-12-04", "Conjunto reservado não é trocado na hora: a troca da Dassault cria "
                        + "uma instância nova e o SOLIDWORKS de quem reservou, com a sessão aberta antes, duplicava o "
                        + "componente ao salvar. O conjunto fica para uma nova tentativa a cada 30 min até a reserva sair "
                        + "(prazo padrão de 24 h; depois vira aviso de falha). Vigia de duplicidade: a cada hora confere "
                        + "os conjuntos atualizados nos últimos 30 dias e avisa por e-mail quando o componente trocado "
                        + "aparece mais de uma vez na mesma posição; também pela ação manual no Portal."),
                Release.of("7.2.1", "2026-11-25", "Conjunto não liberado aparece uma vez só na execução, com quantas "
                        + "instâncias continuam na revisão anterior, o estado e o responsável (antes era uma linha por "
                        + "instância); o resumo conta também os conjuntos. Reprocessar pelo nome (Portal) usa a revisão "
                        + "LIBERADA mais recente: quando mais de uma revisão se apresentava como a última, podia pegar "
                        + "uma obsoleta."),
                Release.of("7.2.0", "2026-11-24", "Espera da liberação sem prender a fila (núcleo 1.4.0) e prazo padrão de "
                        + "30 s; liberação que não se concretiza fica registrada como barrada por regra do 3DX ou cancelada."),
                Release.of("7.1.0", "2026-11-23", "Autoteste: declara as partes internas da Dassault que usa, conferidas na subida (aviso no Portal se um hotfix tirar alguma)."),
                Release.of("7.0.2", "2026-11-23", "Notas de versão gravadas no Portal."),
                Release.of("7.0.1", "2026-11-23", "Textos gravados no Portal com acentuação."),
                Release.of("7.0.0", "2026-11-22", "Passa a ser módulo do núcleo comum: fila persistente (retoma após "
                        + "reinício, sem trabalho repetido), grava quem liberou, um expand por revisão em vez de uma "
                        + "consulta por instância, cada conjunto atualizado e cada revisão obsoletada registrados no "
                        + "Portal (base dos avisos por e-mail); sem o código de diagnóstico."),
                Release.of("6", "2026-11-15", "Revisões anteriores liberadas viram OBSOLETAS pelo serviço de maturidade "
                        + "da própria tela (inclui os objetos de CAD)."),
                Release.of("5", "2026-11-15", "Troca em lote por conjunto, com alternativa uma a uma se o lote falhar."),
                Release.of("1", "2026-11-15", "Ao liberar a revisão nova de uma peça, os conjuntos LIBERADOS passam a usar "
                        + "a revisão nova, em segundo plano, com comentário no histórico do conjunto."));
    }

    // ------------------------------------------------------------------ liberacao (thread do usuario)

    @Override
    public void onPostprocess(Context context, String command, CompletionObject completion, PluginConfig.Settings cfg)
            throws Exception {
        if (!CHANGE_STATUS.equals(command)) return;
        Hashtable<String, CompletionData> table = completion.getCompletionTable();
        if (table == null || table.isEmpty()) return;
        String role = context.getRole(); // o segundo plano usa o contexto de seguranca de quem liberou
        String user = context.getUser();
        for (Map.Entry<String, CompletionData> entry : table.entrySet()) {
            String pid = entry.getKey();
            CompletionData d = entry.getValue();
            if (d == null || !d.getValidForCommand()) continue;
            String toState = d.getObjectValue("tostate");
            if (toState != null && !RELEASED.equals(toState)) continue;
            // ordem: isProduct | type | name | revision | id | titulo | majorids.lastmajorid (multivalorado: fica no
            // fim e vale o primeiro). No 3DX cada revisao e uma "major": last.id == id e islast == TRUE em TODAS,
            // por isso a conferencia antiga (id == last.id) nunca barrava nada -- a obsolescencia feita pelo proprio
            // plugin (A e B viram OBSOLETE) entrava como "liberacao" e terminava "barrada" (dev, 04/12/2026), e liberar
            // uma revisao antiga com outra mais nova ja criada trocaria as instancias da mais nova pela antiga.
            String[] o = Core.split(Mx.mql(context, "print bus $1 select $2 $3 $4 $5 $6 $7 $8 dump $9", pid,
                    "type.kindof[VPMReference]", "type", "name", "revision", "id", "attribute[PLMEntity.V_Name]",
                    "majorids.lastmajorid", Core.SEP), -1);
            if (o.length < 6 || !"TRUE".equalsIgnoreCase(o[0])) continue;
            String lastMajor = o.length > 6 ? o[6].trim() : "";
            if (!lastMajor.isEmpty() && !lastMajor.equalsIgnoreCase(pid)) continue; // nao e a revisao mais nova
            if (Core.lines(Mx.mql(context, "temp query bus $1 $2 $3 select $4 dump $5", o[1], o[2], "*", "id",
                    Core.SEP)).length <= 1) continue; // primeira revisao: nada a trocar
            Job job = Job.of(KEY, "liberacao", cfg.mode).object(pid, o[4], o[1], o[2], o[3], o[5]);
            job.actorLogin = user;
            job.dedupKey = "rev:" + o[4];
            job.delaySeconds = 5;
            job.params = Json.createObjectBuilder().add("papel", role == null ? "" : role).build();
            JobQueue.submit(job);
        }
    }

    // ------------------------------------------------------------------ trabalho (fila)

    @Override
    public void run(Job job, Report rep, PluginConfig.Settings cfg) throws Exception {
        String role = job.param("papel", "");
        if (role.isBlank()) role = cfg.text("papel", "ctx::VPLMAdmin.Company Name.Default");
        if (ACAO_VIGIA.equals(job.param("acao", ""))) {
            DuplicateWatch.run(job, rep, cfg, role);
            return;
        }
        Mx.asSystem(role, ctx -> process(ctx, job, rep, cfg));
    }

    private void process(Context ctx, Job job, Report rep, PluginConfig.Settings cfg) throws Exception {
        boolean sim = cfg.simulate();
        if (job.objectId == null && !resolveByName(ctx, job, rep)) return;

        // nova tentativa dos conjuntos que estavam reservados: so eles, sem esperar liberacao nem obsoletar de novo
        int attempt = (int) job.paramLong(RESERVA_TENTATIVA, 0);
        boolean followUp = attempt > 0;
        String cur = followUp ? Mx.state(ctx, job.objectId)
                : Mx.awaitState(ctx, rep, job.objectId, RELEASED, cfg.integer("esperaLiberacaoSeg", 30));
        if (cur == null) return; // ainda nao gravou: volta para a fila e confere de novo
        if (!RELEASED.equals(cur)) {
            rep.ignore(followUp
                    ? job.label() + " não está mais liberada (estado " + cur + "): os conjuntos que estavam reservados "
                            + "ficam para a próxima liberação da peça"
                    : job.label() + " não ficou RELEASED em " + Mx.waitedSeconds(job) + " s (estado " + cur
                            + "): liberação barrada por regra do 3DX ou cancelada");
            return;
        }
        Map<String, Parent> parents = new LinkedHashMap<>();
        Map<String, Kept> kept = new LinkedHashMap<>();
        findTargets(ctx, job, parents, kept);
        int alreadyUpdated = 0;
        if (followUp) {
            List<String> only = List.of(job.param(RESERVA_PAIS, "").split(","));
            parents.keySet().retainAll(only);
            kept.keySet().retainAll(only);
            // pai que nao usa mais revisao anterior: alguem ja trocou (ex.: atualizou no SOLIDWORKS e salvou)
            for (String id : only) {
                if (id.isBlank() || parents.containsKey(id) || kept.containsKey(id)) continue;
                alreadyUpdated++;
                reportAlreadyUpdated(ctx, job, rep, id.trim());
            }
        }
        int notReleased = kept.values().stream().mapToInt(k -> k.instances).sum();
        for (Kept k : kept.values()) {
            String revs = "rev " + String.join(", ", k.oldRevs);
            rep.item("pai_nao_liberado", true).target(k.pid, k.type, k.name, k.revision, k.title).state(k.state, k.owner)
                    .change(revs + " (" + k.instances + " instância(s))", null)
                    .message("Conjunto não liberado: " + k.instances + " instância(s) continuam usando a " + revs).add();
        }
        int total = parents.values().stream().mapToInt(p -> p.targets.size()).sum();
        int max = cfg.integer("maxInstancias", 5000);
        if (total > max) {
            rep.fail(total + " instâncias, acima do limite de " + max + ". Nada foi substituído nem obsoletado.");
            return;
        }
        String when = LocalDateTime.now().format(WHEN);
        int replaced = 0, parentsOk = 0;
        List<Parent> reserved = new ArrayList<>();
        if (!parents.isEmpty()) {
            if (sim) {
                for (Parent p : parents.values()) {
                    if (checkReservation(ctx, p)) {
                        reserved.add(p);
                        rep.item("seria_adiado_reservado", true).target(p.pid, p.type, p.name, p.revision, p.title)
                                .state(RELEASED, p.owner).change(revs(p) + " (" + p.targets.size() + " instância(s))",
                                        "adiado")
                                .message("Reservado por " + p.reservedBy + reservedSince(p)
                                        + ": a troca ficaria para depois da reserva").add();
                        continue;
                    }
                    rep.item("seria_instancia_substituida", true).target(p.pid, p.type, p.name, p.revision, p.title)
                            .state(RELEASED, p.owner).change(revs(p) + " (" + p.targets.size() + " instância(s))",
                                    job.objectRevision).add();
                }
            } else {
                IConnectionAuthoringServices authoring = AuthoringServicesProvider.getConnectionAuthoringServices();
                INavBusProvider nav = NavigationServicesProvider.getNavBusProvider();
                INavBusObject newRef = nav.createNavBusObject(ctx, oxid(ctx, job.objectPid));
                for (Parent p : parents.values()) {
                    // reservado = alguem pode estar com o conjunto aberto no SOLIDWORKS: trocar agora duplicaria
                    // o componente quando ele salvar (ver o comentario da classe)
                    if (checkReservation(ctx, p)) {
                        reserved.add(p);
                        continue;
                    }
                    int done;
                    String note = null;
                    try {
                        done = replaceBatch(ctx, authoring, nav, newRef, p.targets);
                    } catch (Exception batchError) {
                        note = "Lote falhou (" + Core.rootMessage(batchError) + "); trocadas uma a uma";
                        done = replaceOneByOne(ctx, authoring, nav, newRef, p.targets, rep, p);
                    }
                    replaced += done;
                    if (done > 0) {
                        parentsOk++;
                        Mx.addHistory(ctx, p.id, HISTORY_EVENT, "Revisao atualizada automaticamente: " + job.objectName
                                + " " + String.join(", ", p.oldRevs) + " -> " + job.objectRevision + " (" + done
                                + " instancia" + (done > 1 ? "s" : "") + ") na liberacao de " + when + ".");
                    }
                    boolean all = done == p.targets.size();
                    rep.item("instancia_substituida", all).target(p.pid, p.type, p.name, p.revision, p.title)
                            .state(RELEASED, p.owner).change(revs(p) + " (" + p.targets.size() + " instância(s))",
                                    job.objectRevision + " (" + done + " trocada(s))")
                            .message(all ? note : (p.targets.size() - done) + " instância(s) não trocada(s)"
                                    + (note == null ? "" : "; " + note)).add();
                }
            }
        }
        String pending = sim ? "" : deferReserved(job, rep, cfg, reserved, attempt);
        int obsoleted = !followUp && cfg.flag("obsoletarAnteriores", true) ? obsoletePrevious(ctx, job, rep, sim, when) : 0;
        String prefix = followUp ? "Nova tentativa " + attempt + " (conjuntos que estavam reservados): "
                + (alreadyUpdated > 0 ? alreadyUpdated + " conjunto(s) já atualizado(s) antes dela; " : "") : "";
        rep.summary(prefix + (sim
                ? "Simulação: " + (parents.size() - reserved.size()) + " conjunto(s) liberado(s) seriam atualizados ("
                        + total + " instância(s)); " + reserved.size() + " reservado(s) ficariam para depois; "
                        + obsoleted + " revisão(ões) seriam obsoletadas; " + notReleased + " instância(s) em "
                        + kept.size() + " conjunto(s) não liberado(s) ficam como estão"
                : replaced + " instância(s) trocada(s) em " + parentsOk + " conjunto(s); " + pending
                        + (followUp ? "" : obsoleted + " revisão(ões) obsoleta(s); ") + notReleased
                        + " instância(s) em " + kept.size() + " conjunto(s) não liberado(s) mantidas"));
    }

    // ------------------------------------------------------------------ conjunto reservado

    /** Parametros do trabalho reagendado por reserva. */
    static final String RESERVA_TENTATIVA = "reservaTentativa";
    static final String RESERVA_DESDE = "reservaDesde";
    static final String RESERVA_PAIS = "pais";
    static final String ACAO_VIGIA = "vigia";
    private static final DateTimeFormatter HOUR = DateTimeFormatter.ofPattern("dd/MM HH:mm");

    /** Confere a reserva do conjunto agora (true = reservado; quem e desde quando ficam no Parent). */
    private static boolean checkReservation(Context ctx, Parent p) throws Exception {
        // ordem: reserved | reservedby | reservedstart
        String[] r = Core.split(Mx.mql(ctx, "print bus $1 select $2 $3 $4 dump $5", p.id, "reserved", "reservedby",
                "reservedstart", Core.SEP), 3);
        if (r.length < 1 || !"TRUE".equalsIgnoreCase(r[0].trim())) {
            p.reservedBy = null;
            p.reservedStart = null;
            return false;
        }
        p.reservedBy = r.length > 1 && !r[1].isBlank() ? r[1].trim() : "?";
        p.reservedStart = r.length > 2 ? r[2].trim() : null;
        return true;
    }

    private static String reservedSince(Parent p) {
        LocalDateTime start = p.reservedStart == null ? null : parseMqlDate(p.reservedStart);
        return start == null ? "" : " desde " + start.format(HOUR);
    }

    /**
     * Conjuntos reservados: um trabalho "reagendado" volta a conferir em reservaEsperaMin, ate reservaPrazoHoras
     * contadas da primeira tentativa. Esgotado o prazo, cada um vira falha (aviso por e-mail) e fica como esta.
     * Devolve o trecho do resumo.
     */
    private static String deferReserved(Job job, Report rep, PluginConfig.Settings cfg, List<Parent> reserved,
                                         int attempt) {
        if (reserved.isEmpty()) return "";
        long now = System.currentTimeMillis();
        long since = attempt > 0 ? job.paramLong(RESERVA_DESDE, now) : now;
        int waitMin = Math.max(5, cfg.integer("reservaEsperaMin", 30));
        int limitHours = Math.max(1, cfg.integer("reservaPrazoHoras", 24));
        LocalDateTime deadline = LocalDateTime.now().plusSeconds((since + limitHours * 3_600_000L - now) / 1000);
        boolean expired = now - since >= limitHours * 3_600_000L;
        for (Parent p : reserved) {
            String before = revs(p) + " (" + p.targets.size() + " instância(s))";
            if (expired) {
                rep.item("pai_reservado_pendente", false).target(p.pid, p.type, p.name, p.revision, p.title)
                        .state(RELEASED, p.owner).change(before, null)
                        .message("Continua reservado por " + p.reservedBy + reservedSince(p) + "; prazo de " + limitHours
                                + " h esgotado e a revisão NÃO foi trocada. Depois que a reserva sair, use Reprocessar "
                                + "no Portal (nome da peça) ou troque a revisão no 3DEXPERIENCE.").add();
            } else {
                rep.item("pai_reservado", true).target(p.pid, p.type, p.name, p.revision, p.title)
                        .state(RELEASED, p.owner).change(before, "adiado")
                        .message("Reservado por " + p.reservedBy + reservedSince(p) + ": a troca fica para depois da "
                                + "reserva (nova tentativa em " + waitMin + " min; prazo até "
                                + deadline.format(HOUR) + ")").add();
            }
        }
        if (expired) return reserved.size() + " conjunto(s) ainda reservado(s) após " + limitHours + " h (não trocados); ";

        StringBuilder ids = new StringBuilder();
        for (Parent p : reserved) {
            if (ids.length() > 0) ids.append(',');
            ids.append(p.id);
        }
        Job next = Job.of(KEY, "reagendado", job.mode).object(job.objectPid, job.objectId, job.objectType,
                job.objectName, job.objectRevision, job.objectTitle);
        next.actorLogin = job.actorLogin;
        next.correlationId = job.correlationId;
        next.dedupKey = "rev:" + job.objectId + ":reserva:" + (attempt + 1);
        next.delaySeconds = waitMin * 60;
        next.params = Json.createObjectBuilder().add("papel", job.param("papel", "")).add(RESERVA_TENTATIVA, attempt + 1)
                .add(RESERVA_DESDE, since).add(RESERVA_PAIS, ids.toString()).build();
        JobQueue.submit(next);
        return reserved.size() + " conjunto(s) reservado(s) adiado(s) (nova tentativa em " + waitMin + " min); ";
    }

    /** Nova tentativa: o pai que estava reservado ja nao usa nenhuma revisao anterior da peca (nada a trocar). */
    private static void reportAlreadyUpdated(Context ctx, Job job, Report rep, String id) {
        String[] o;
        try {
            o = Core.split(Mx.mql(ctx, "print bus $1 select $2 $3 $4 $5 $6 $7 $8 dump $9", id, "physicalid", "type",
                    "name", "revision", "attribute[PLMEntity.V_Name]", "current", "owner", Core.SEP), -1);
        } catch (Exception e) {
            o = new String[0]; // conjunto apagado: registra so com o id
        }
        boolean found = o.length >= 7;
        rep.item("pai_ja_atualizado", true)
                .target(found ? o[0] : id, found ? o[1] : null, found ? o[2] : id, found ? o[3] : null,
                        found ? o[4] : null)
                .state(found ? o[5] : null, found ? o[6] : null)
                .change("nenhuma revisão anterior", job.objectRevision)
                .message(found
                        ? "O conjunto já não usa revisão anterior de " + job.objectName + " (atualizado por alguém "
                                + "antes da nova tentativa, por exemplo no SOLIDWORKS): nada a trocar"
                        : "Conjunto não encontrado (apagado?): nada a trocar").add();
    }

    private static final DateTimeFormatter MQL_DATE =DateTimeFormatter.ofPattern("M/d/yyyy h:mm:ss a", Locale.US);

    /**
     * Acao manual: {"nome": ...} -> a revisao LIBERADA mais recente entre as que se dizem a ultima (last.id == id).
     * Pode haver mais de uma: antes valia a primeira da consulta, que podia ser uma revisao obsoleta (25/11/2026,
     * prd-52114233-00025998 no dev: pegou a A obsoleta em vez da I).
     */
    private static boolean resolveByName(Context ctx, Job job, Report rep) throws Exception {
        String name = job.param("nome", job.objectName);
        if (name == null || name.isBlank()) {
            rep.fail("Informe o nome da peça");
            return false;
        }
        // ordem: type | name | revision | id | last.id | isProduct | current | originated
        // (o MQL do 3DX exige todo argumento parametrizado; physicalid e titulo vem depois, so da escolhida)
        String[] best = null;
        LocalDateTime bestWhen = null;
        boolean found = false;
        for (String line : Core.lines(Mx.mql(ctx, "temp query bus $1 $2 $3 select $4 $5 $6 $7 $8 dump $9", "*",
                name.trim(), "*", "id", "last.id", "type.kindof[VPMReference]", "current", "originated", Core.SEP))) {
            String[] f = Core.split(line, 8);
            if (f.length < 8 || !"TRUE".equalsIgnoreCase(f[5])) continue;
            found = true;
            if (!f[3].equals(f[4]) || !RELEASED.equals(f[6])) continue;
            LocalDateTime when = parseMqlDate(f[7]);
            // a mais recente; sem data legivel, vale a ordem da consulta (a ultima)
            if (best == null || when == null || bestWhen == null || !when.isBefore(bestWhen)) {
                best = f;
                bestWhen = when;
            }
        }
        if (best == null) {
            rep.fail(found ? "Peça " + name + ": nenhuma revisão LIBERADA que seja a última"
                    : "Peça " + name + " não encontrada (Physical Product)");
            return false;
        }
        // ordem: physicalid | titulo
        String[] o = Core.split(Mx.mql(ctx, "print bus $1 select $2 $3 dump $4", best[3], "physicalid",
                "attribute[PLMEntity.V_Name]", Core.SEP), 2);
        job.objectType = best[0];
        job.objectName = best[1];
        job.objectRevision = best[2];
        job.objectId = best[3];
        job.objectPid = o.length > 0 ? o[0].trim() : null;
        job.objectTitle = o.length > 1 ? o[1].trim() : null;
        return true;
    }

    static LocalDateTime parseMqlDate(String text) {
        try {
            return LocalDateTime.parse(text.trim(), MQL_DATE);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static String revs(Parent p) {
        return "rev " + String.join(", ", p.oldRevs);
    }

    /** Instancias de revisoes anteriores, agrupadas por pai: RELEASED (a trocar) e nao liberado (fica como esta). */
    private static void findTargets(Context ctx, Job job, Map<String, Parent> parents, Map<String, Kept> kept)
            throws Exception {
        for (String line : Core.lines(Mx.mql(ctx, "temp query bus $1 $2 $3 select $4 dump $5", job.objectType,
                job.objectName, "*", "id", Core.SEP))) {
            String[] f = Core.split(line, 4); // type | name | revision | id
            if (f.length < 4 || f[3].equals(job.objectId)) continue;
            String oldId = f[3], oldRev = f[2];
            // pais: nivel|rel|dir|type|name|rev| id | physicalid | current | owner | titulo | (rel) physicalid
            String exp = Mx.mql(ctx, "expand bus $1 to relationship $2 select bus $3 $4 $5 $6 $7 select rel $8 dump $9",
                    oldId, INSTANCE_REL, "id", "physicalid", "current", "owner", "attribute[PLMEntity.V_Name]",
                    "physicalid", Core.SEP);
            for (String l : Core.lines(exp)) {
                String[] p = Core.split(l, 12);
                if (p.length < 12 || p[11].isEmpty()) continue;
                if (!RELEASED.equals(p[8])) {
                    Kept k = kept.computeIfAbsent(p[6], key -> {
                        Kept n = new Kept();
                        n.pid = p[7];
                        n.type = p[3];
                        n.name = p[4];
                        n.revision = p[5];
                        n.title = p[10];
                        n.state = p[8];
                        n.owner = p[9];
                        return n;
                    });
                    k.instances++;
                    k.oldRevs.add(oldRev);
                    continue;
                }
                Parent parent = parents.computeIfAbsent(p[6], k -> {
                    Parent n = new Parent();
                    n.id = p[6];
                    n.pid = p[7];
                    n.type = p[3];
                    n.name = p[4];
                    n.revision = p[5];
                    n.owner = p[9];
                    n.title = p[10];
                    return n;
                });
                Target t = new Target();
                t.instancePid = p[11];
                t.oldRev = oldRev;
                parent.targets.add(t);
                parent.oldRevs.add(oldRev);
            }
        }
    }

    /** Troca todas as instancias de um pai numa unica chamada e numa unica transacao. */
    private static int replaceBatch(Context ctx, IConnectionAuthoringServices authoring, INavBusProvider nav,
                                    INavBusObject newRef, List<Target> list) throws Exception {
        boolean ownTx = false;
        try {
            if (!ctx.isTransactionActive()) {
                ContextUtil.startTransaction(ctx, true);
                ownTx = true;
            }
            List<NavBusConnectionReplaceWrapperInfo> ops = new ArrayList<>();
            for (Target t : list) {
                INavBusConnection oldInst = nav.createNavBusConnection(ctx, oxid(ctx, t.instancePid));
                ops.add(new NavBusConnectionReplaceWrapperInfo(newRef, oldInst, null, null, null, null));
            }
            List<INavBusConnection> res = authoring.replace(ctx, ops, null);
            if (ownTx) ContextUtil.commitTransaction(ctx);
            return res == null ? list.size() : res.size();
        } catch (Exception e) {
            if (ownTx) ContextUtil.abortTransaction(ctx);
            throw e;
        }
    }

    /** Alternativa ao lote: uma instancia por vez, cada uma na sua transacao. */
    private static int replaceOneByOne(Context ctx, IConnectionAuthoringServices authoring, INavBusProvider nav,
                                       INavBusObject newRef, List<Target> list, Report rep, Parent p) {
        int ok = 0;
        for (Target t : list) {
            boolean ownTx = false;
            try {
                if (!ctx.isTransactionActive()) {
                    ContextUtil.startTransaction(ctx, true);
                    ownTx = true;
                }
                INavBusConnection oldInst = nav.createNavBusConnection(ctx, oxid(ctx, t.instancePid));
                authoring.replace(ctx, newRef, null, oldInst, null, null, null);
                if (ownTx) ContextUtil.commitTransaction(ctx);
                ok++;
            } catch (Exception e) {
                if (ownTx) {
                    try {
                        ContextUtil.abortTransaction(ctx);
                    } catch (Exception ignore) {
                        // nada
                    }
                }
                rep.warn("Instância " + t.instancePid + " (rev " + t.oldRev + ") no conjunto " + p.label() + " não trocada: "
                        + Core.rootMessage(e));
            }
        }
        return ok;
    }

    // ------------------------------------------------------------------ obsolescencia

    /**
     * Revisoes anteriores da familia que estao RELEASED viram OBSOLETE, pelo mesmo servico de maturidade da tela
     * (inclui os objetos de CAD associados). Cada revisao e tratada isoladamente.
     */
    private static int obsoletePrevious(Context ctx, Job job, Report rep, boolean sim, String when) throws Exception {
        int count = 0;
        // ordem: type | name | revision | id | physicalid | current | titulo
        for (String line : Core.lines(Mx.mql(ctx, "temp query bus $1 $2 $3 select $4 $5 $6 $7 dump $8", job.objectType,
                job.objectName, "*", "id", "physicalid", "current", "attribute[PLMEntity.V_Name]", Core.SEP))) {
            String[] f = Core.split(line, 7);
            if (f.length < 7 || f[3].equals(job.objectId) || !RELEASED.equals(f[5])) continue;
            if (sim) {
                count++;
                rep.item("seria_revisao_obsoleta", true).target(f[4], f[0], f[1], f[2], f[6]).state(RELEASED, null)
                        .change(RELEASED, OBSOLETE).add();
                continue;
            }
            String state;
            String error = null;
            try {
                state = changeMaturity(ctx, f[3], f[4], OBSOLETE);
            } catch (Exception e) {
                state = null;
                error = Core.rootMessage(e);
            }
            boolean ok = OBSOLETE.equals(state);
            if (ok) {
                count++;
                Mx.addHistory(ctx, f[3], HISTORY_EVENT, "Obsoleta automaticamente pela liberacao de " + job.objectName
                        + " " + job.objectRevision + " em " + when + ".");
            }
            rep.item("revisao_obsoleta", ok).target(f[4], f[0], f[1], f[2], f[6]).state(ok ? OBSOLETE : state, null)
                    .change(RELEASED, OBSOLETE).message(ok ? null : error != null ? error : "Ficou no estado " + state).add();
        }
        return count;
    }

    /**
     * Ponto mais sensivel a atualizacoes da Dassault: chama o servico interno de maturidade da tela
     * (MaturityResource.maturityChange_internal) por reflexao. Devolve o estado do objeto depois da chamada.
     */
    static String changeMaturity(Context ctx, String id, String pid, String toState) throws Exception {
        Object maturity = Class.forName(MATURITY_CLASS).getDeclaredConstructor().newInstance();
        java.lang.reflect.Method change = maturity.getClass().getMethod("maturityChange_internal", Context.class,
                String.class);
        String json = "{\"data\":[{\"physicalid\":\"" + pid + "\",\"tostate\":\"" + toState + "\"}]}";
        boolean hadTx = ctx.isTransactionActive();
        try {
            change.invoke(maturity, ctx, json);
            if (!hadTx && ctx.isTransactionActive()) ContextUtil.commitTransaction(ctx);
        } catch (java.lang.reflect.InvocationTargetException ite) {
            if (ctx.isTransactionActive()) ContextUtil.abortTransaction(ctx);
            throw ite.getCause() instanceof Exception e ? e : ite;
        }
        return Mx.mql(ctx, "print bus $1 select $2 dump", id, "current").trim();
    }

    private static Oxid oxid(Context ctx, String pid) throws Exception {
        return IdentificationServicesProvider.getOxidService().getOxidFromPid(ctx, pid);
    }
}
