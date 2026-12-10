package br.com.trielht.plm.miniatura;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Db;
import br.com.trielht.plm.core.Job;
import br.com.trielht.plm.core.JobQueue;
import br.com.trielht.plm.core.Mx;
import br.com.trielht.plm.core.PluginConfig;
import br.com.trielht.plm.core.Report;

import jakarta.json.Json;
import matrix.db.Context;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Busca de itens sem miniatura (regra do servico de miniatura da Dassault, CompareWebService#fetchThumbnailUrl):
 * um item PLM tem miniatura quando existe um PLMDerivedObjRepresentation com o physicalid dele ou do 3DShape ligado
 * a ele. Candidatos: VPMReference na ultima revisao, alterado no periodo, ligado a um item CAD externo (XCADItem --
 * os itens que vem do SOLIDWORKS). As pecas, que ja tem miniatura, saem pela propria conferencia.
 */
final class Discovery {

    static final String BUILDER = "thumbnail-builder";
    private static final DateTimeFormatter MQL_DATE = DateTimeFormatter.ofPattern("MM/dd/yyyy hh:mm:ss a", Locale.US);
    private static final int CHUNK = 50;

    /** Um item candidato (foto da hora). */
    record Item(String id, String pid, String name, String revision, String major, String minor, String title,
                String modified, List<String> shapePids) {

        String dedupKey() {
            return "thumb:" + pid + ":" + modified;
        }
    }

    /** Resultado de uma busca. */
    static final class Result {
        int encontrados;
        int comMiniatura;
        int revisoesAntigas;
        final List<Item> semMiniatura = new ArrayList<>();
        final List<Item> jaTentados = new ArrayList<>();
        final List<Item> naoConfirmados = new ArrayList<>();
        final List<Item> novos = new ArrayList<>();
        final List<String> amostra = new ArrayList<>();
        long ms;
    }

    private Discovery() {
    }

    /** Busca no periodo [de, ate) e separa: com miniatura, sem miniatura ja tentados hoje, novos. */
    static Result find(Context ctx, LocalDateTime de, LocalDateTime ate, int limit, boolean xcadOnly) throws Exception {
        long t0 = System.nanoTime();
        Result r = new Result();
        String where = "modified >= '" + MQL_DATE.format(de) + "' && modified < '" + MQL_DATE.format(ate)
                + "' && revision == last" + (xcadOnly ? " && to[XCADItem] == True" : "");
        List<Item> all = lastRevisions(query(ctx, "*", where, limit), r);
        r.encontrados = all.size();
        Set<String> withThumb = withThumbnail(ctx, all);
        for (Item it : all) {
            boolean has = withThumb.contains(it.pid()) || it.shapePids().stream().anyMatch(withThumb::contains);
            if (has) r.comMiniatura++;
            else r.semMiniatura.add(it);
        }
        // o que o gerador ja tentou nas ultimas 24 h (mesmo item e mesma modificacao) nao volta para a fila. Se ele
        // concluiu e a miniatura nao apareceu, quem registra e a Verificacao (na execucao do gerador, sem falha);
        // aqui conta so como ja tentado (0.1.6: antes virava "nao confirmada" e deixava a busca 'parcial').
        Map<String, String> tried = triedRecently(r.semMiniatura);
        for (Item it : r.semMiniatura) {
            String st = tried.get(it.dedupKey());
            if (st == null) r.novos.add(it);
            else r.jaTentados.add(it);
        }
        r.ms = (System.nanoTime() - t0) / 1_000_000;
        return r;
    }

    /**
     * Acao manual "gerar": a ultima revisao do item com este nome (PLM_ExternalID, ex.: prd-52114233-00029922), com
     * ou sem miniatura e sem o filtro de origem (quem pede sabe o que quer). null = nao achou nenhum VPMReference.
     */
    static Item findByName(Context ctx, String name) throws Exception {
        List<Item> all = lastRevisions(query(ctx, name.trim(), null, 50), new Result());
        return all.isEmpty() ? null : all.get(0);
    }

    /** O item tem miniatura? (mesma regra da busca) */
    static boolean hasThumbnail(Context ctx, Item it) throws Exception {
        Set<String> found = withThumbnail(ctx, List.of(it));
        return found.contains(it.pid()) || it.shapePids().stream().anyMatch(found::contains);
    }

    /** temp query dos VPMReference (nome e where opcionais) com os campos que o Item precisa. */
    private static String query(Context ctx, String name, String where, int limit) throws Exception {
        // fixos: id | physicalid | name | revision | majorrevision | minorrevision | titulo | modified | last ; depois
        // as listas (multivaloradas) dos representantes: physicalid... e type...
        String[] sel = {"id", "physicalid", "name", "revision", "majorrevision", "minorrevision",
                "attribute[PLMEntity.V_Name]", "modified", "last", "from[VPMRepInstance].to.physicalid",
                "from[VPMRepInstance].to.type", Core.SEP};
        if (where == null) {
            return Mx.mql(ctx, "temp query bus $1 $2 $3 limit $4 select $5 $6 $7 $8 $9 $10 $11 $12 $13 $14 $15 dump $16",
                    concat(new String[] {"VPMReference", name, "*", String.valueOf(Math.max(1, limit))}, sel));
        }
        return Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 limit $5 select $6 $7 $8 $9 $10 $11 $12 $13 $14 $15 $16 dump $17",
                concat(new String[] {"VPMReference", name, "*", where, String.valueOf(Math.max(1, limit))}, sel));
    }

    private static String[] concat(String[] a, String[] b) {
        String[] r = java.util.Arrays.copyOf(a, a.length + b.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }

    /** Uma linha por item (a ultima revisao); conta as revisoes antigas descartadas e guarda a amostra. */
    private static List<Item> lastRevisions(String out, Result r) {
        // uma revisao por item: a ultima (o "revision == last" da consulta nao basta -- no dev-plm o 305841 veio
        // nas revisoes A e B); se o 'last' nao vier, fica a maior revisao vista nesta busca
        Map<String, Item> byName = new LinkedHashMap<>();
        for (String line : Core.lines(out)) {
            if (r.amostra.size() < 3) r.amostra.add(Core.cut(line, 400));
            String[] f = line.split(java.util.regex.Pattern.quote(Core.SEP), -1);
            if (f.length < 12) continue; // tipo|nome|rev + 9 fixos
            String last = f[11];
            if (!last.isEmpty() && !last.equals(f[6])) {
                r.revisoesAntigas++;
                continue;
            }
            List<String> shapes = new ArrayList<>();
            int rest = f.length - 12;
            if (rest > 0 && rest % 2 == 0) {
                int n = rest / 2;
                for (int i = 0; i < n; i++) {
                    if ("3DShape".equals(f[12 + n + i]) && !f[12 + i].isEmpty()) shapes.add(f[12 + i]);
                }
            }
            Item it = new Item(f[3], f[4], f[5], f[6], f[7], f[8], f[9], f[10], shapes);
            Item other = byName.get(it.name());
            if (other == null || newer(it.revision(), other.revision())) {
                if (other != null) r.revisoesAntigas++;
                byName.put(it.name(), it);
            } else {
                r.revisoesAntigas++;
            }
        }
        return new ArrayList<>(byName.values());
    }

    /** Revisao a e mais nova que b? (letras: B depois de A; AA depois de Z; numeros pela mesma regra). */
    static boolean newer(String a, String b) {
        if (a == null || b == null) return b == null;
        return a.length() != b.length() ? a.length() > b.length() : a.compareTo(b) > 0;
    }

    /** physicalids (dos itens e dos 3DShape) que ja tem PLMDerivedObjRepresentation (usado tambem na conferencia). */
    static Set<String> withThumbnailOf(Context ctx, List<Item> items) throws Exception {
        return withThumbnail(ctx, items);
    }

    /** physicalids (dos itens e dos 3DShape) que ja tem PLMDerivedObjRepresentation. */
    private static Set<String> withThumbnail(Context ctx, List<Item> items) throws Exception {
        List<String> pids = new ArrayList<>();
        for (Item it : items) {
            pids.add(it.pid());
            pids.addAll(it.shapePids());
        }
        Set<String> found = new HashSet<>();
        for (int i = 0; i < pids.size(); i += CHUNK) {
            String names = String.join(",", pids.subList(i, Math.min(pids.size(), i + CHUNK)));
            String out = Mx.mql(ctx, "temp query bus $1 $2 $3 select $4 dump $5", "PLMDerivedObjRepresentation", names,
                    "*", "name", Core.SEP);
            for (String line : Core.lines(out)) {
                String[] f = line.split(java.util.regex.Pattern.quote(Core.SEP), -1);
                if (f.length >= 2) found.add(f[1]); // tipo|nome|rev|name
            }
        }
        return found;
    }

    /**
     * chave_dedup -> status das execucoes do gerador nas ultimas 24 h (a mais recente de cada chave). As 'ignorada'
     * (gerador em Simulacao, so montou o XML) nao contam: ao passar para Ativo o item volta para a fila.
     */
    private static Map<String, String> triedRecently(List<Item> items) {
        if (items.isEmpty() || !Db.configured()) return Collections.emptyMap();
        Map<String, String> res = new HashMap<>();
        String env = Core.ambiente();
        for (int i = 0; i < items.size(); i += 200) {
            List<Item> part = items.subList(i, Math.min(items.size(), i + 200));
            String in = String.join(",", Collections.nCopies(part.size(), "?"));
            try {
                Db.with(c -> {
                    try (PreparedStatement st = c.prepareStatement("SELECT [chave_dedup], [status] FROM "
                            + "dbo.portal_3dx_plugins_execucoes WHERE [plugin_chave] = ? AND [ambiente] = ? "
                            + "AND [enfileirado_em] > DATEADD(HOUR, -24, SYSDATETIME()) AND [status] <> 'ignorada' "
                            + "AND [chave_dedup] IN (" + in + ") "
                            + "ORDER BY [enfileirado_em]")) {
                        int k = 1;
                        st.setString(k++, BUILDER);
                        st.setString(k++, env);
                        for (Item it : part) st.setString(k++, it.dedupKey());
                        try (ResultSet rs = st.executeQuery()) {
                            while (rs.next()) res.put(rs.getString(1), rs.getString(2));
                        }
                    }
                    return null;
                });
            } catch (Exception e) {
                // sem banco: nao enfileira (o Writer tambem nao gravaria); a proxima rodada tenta de novo
                throw new IllegalStateException("banco do Portal indisponivel: " + Core.rootMessage(e), e);
            }
        }
        return res;
    }

    /** Coloca os novos na fila do gerador (so em Ativo e com o gerador ligado) e registra no relatorio. */
    static int enqueue(Result r, String trigger, PluginConfig.Settings cfg, Report rep) {
        PluginConfig.Settings builder = PluginConfig.of(BUILDER);
        boolean apply = !cfg.simulate() && !builder.off();
        int n = 0;
        for (Item it : r.novos) {
            if (apply) {
                Job job = Job.of(BUILDER, trigger, builder.mode).object(it.pid(), it.id(), "VPMReference", it.name(),
                        it.revision(), it.title());
                job.dedupKey = it.dedupKey();
                job.params = Json.createObjectBuilder().add("major", nz(it.major())).add("minor", nz(it.minor()))
                        .add("modified", nz(it.modified())).build();
                JobQueue.submit(job);
                n++;
            }
            rep.item(apply ? "enfileirado" : "seria_enfileirado", true)
                    .target(it.pid(), "VPMReference", it.name(), it.revision(), it.title())
                    .message(apply ? "Na fila do gerador (" + builder.mode + ")"
                            : cfg.simulate() ? "Simulação: ficaria na fila do gerador"
                            : "Gerador desligado: não enfileirado")
                    .add();
        }
        for (Item it : r.naoConfirmados) {
            rep.item("nao_confirmada", false).target(it.pid(), "VPMReference", it.name(), it.revision(), it.title())
                    .message("O gerador concluiu nas últimas 24 h, mas a miniatura não apareceu").add();
        }
        return n;
    }

    /** Resumo de uma busca, para o relatorio e o evento. */
    static String summary(Result r, String periodo) {
        Map<String, Integer> m = new LinkedHashMap<>();
        m.put("encontrados", r.encontrados);
        m.put("com miniatura", r.comMiniatura);
        m.put("novos", r.novos.size());
        m.put("já tentados hoje", r.jaTentados.size());
        m.put("revisões antigas ignoradas", r.revisoesAntigas);
        m.put("não confirmados", r.naoConfirmados.size());
        StringBuilder sb = new StringBuilder(periodo).append(": ");
        m.forEach((k, v) -> sb.append(v).append(' ').append(k).append("; "));
        return sb.append(r.ms).append(" ms").toString();
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
