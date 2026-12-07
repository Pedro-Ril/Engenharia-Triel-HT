package br.com.trielht.plm.linkable;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Mx;

import matrix.db.Context;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * Busca das pecas SOLIDWORKS sem linkable ou com linkable defasado.
 *
 * O linkable (ExactGeometry, o que o 3D na web abre) e um stream do 3DShape no formato 'CATIAV5INV6'. O atributo
 * StreamDescriptors do 3DShape descreve cada stream: SDv2(n,'label',tipo,'md5 proprio','md5 da origem','ext','nome').
 * - sem stream com label CATIAV5INV6 = falta;
 * - md5 de origem do linkable diferente do md5 do stream CATXCAD3DDocument (o SOLIDWORKS) = defasado (a peca foi
 *   salva de novo e o linkable nao acompanhou).
 * Conferido no dev-plm em 07/12/2026 (84368: linkable com origem = md5 do SLDPRT; 151011: sem linkable).
 *
 * O job da Dassault e por familia CAD (XCADModelRepReference): todas as configuracoes vao juntas. Por isso as pecas
 * pendentes sao agrupadas pela familia (3DShape -> VPMReference -> XCADItem -> familia).
 */
final class Busca {

    static final DateTimeFormatter MQL_DATE = DateTimeFormatter.ofPattern("MM/dd/yyyy hh:mm:ss a", Locale.US);
    /** formato em que o MQL devolve as datas (ex.: 12/7/2026 1:02:39 PM) */
    static final DateTimeFormatter MQL_DATE_IN = DateTimeFormatter.ofPattern("M/d/yyyy h:mm:ss a", Locale.US);
    static final String SOLIDWORKS_LAST = "attribute[XCADRepExtension.V_CADFileOrigin] == SOLIDWORKS "
            + "&& attribute[PLMReference.V_isLastVersion] == TRUE";
    private static final Pattern SD = Pattern.compile("SDv2\\(([^)]*)\\)");

    /** Situacao do linkable de um 3DShape. */
    enum Situacao { OK, SEM, DEFASADO, SEM_ORIGEM }

    /** Um 3DShape (foto da hora). */
    record Shape(String name, String revision, String id, String pid, String state, String title, String modified,
                 String productPid, String familyPid, String familyName, String familyRev, String familyTitle,
                 Situacao situacao, String md5Origem) {
    }

    /** Uma familia CAD com ao menos um 3DShape pendente. */
    static final class Familia {
        String pid;
        String name;
        String revision;
        String title;
        String productPid;
        final List<Shape> shapes = new ArrayList<>();

        /** "sem" se alguma configuracao nao tem linkable; senao "defasado". */
        String situacao() {
            return shapes.stream().anyMatch(s -> s.situacao() == Situacao.SEM) ? "sem" : "defasado";
        }

        /** Marca da versao atual (md5 do SOLIDWORKS de cada configuracao): muda quando a peca e salva de novo. */
        String md5() {
            TreeSet<String> all = new TreeSet<>();
            for (Shape s : shapes) all.add(s.md5Origem());
            String joined = String.join(",", all);
            return all.size() == 1 ? joined : Integer.toHexString(joined.hashCode());
        }

        List<String> shapeNames() {
            List<String> r = new ArrayList<>();
            for (Shape s : shapes) r.add(s.name());
            return r;
        }
    }

    /** Resultado de uma busca. */
    static final class Result {
        int total;
        int ok;
        int sem;
        int defasados;
        int ignorados;
        final Map<String, Familia> familias = new LinkedHashMap<>();
        /** familias vistas sem nada pendente (para tirar da lista de pendencias) */
        final List<String> familiasOk = new ArrayList<>();
        long ms;
    }

    private Busca() {
    }

    /** 3DShapes SOLIDWORKS na ultima versao alterados em [de, ate). */
    static Result period(Context ctx, LocalDateTime de, LocalDateTime ate, int limit) throws Exception {
        return run(ctx, "*", SOLIDWORKS_LAST + " && modified >= '" + MQL_DATE.format(de) + "' && modified < '"
                + MQL_DATE.format(ate) + "'", limit);
    }

    /** A base inteira (varredura completa). */
    static Result all(Context ctx) throws Exception {
        return run(ctx, "*", SOLIDWORKS_LAST, 0);
    }

    /** 3DShapes por nome (conferencia de uma familia ja conhecida). */
    static Result shapes(Context ctx, List<String> names) throws Exception {
        Result r = new Result();
        for (int i = 0; i < names.size(); i += 50) {
            Result part = run(ctx, String.join(",", names.subList(i, Math.min(names.size(), i + 50))),
                    "attribute[PLMReference.V_isLastVersion] == TRUE", 0);
            merge(r, part);
        }
        return r;
    }

    private static void merge(Result into, Result from) {
        into.total += from.total;
        into.ok += from.ok;
        into.sem += from.sem;
        into.defasados += from.defasados;
        into.ignorados += from.ignorados;
        from.familias.forEach((k, f) -> {
            Familia cur = into.familias.get(k);
            if (cur == null) into.familias.put(k, f);
            else cur.shapes.addAll(f.shapes);
        });
        into.familiasOk.addAll(from.familiasOk);
    }

    private static Result run(Context ctx, String names, String where, int limit) throws Exception {
        long t0 = System.nanoTime();
        Result r = new Result();
        String rel = "to[VPMRepInstance].from";
        String fam = rel + ".to[XCADItem].from";
        String[] sel = {"id", "physicalid", "current", "attribute[PLMEntity.V_Name]", "modified", rel + ".physicalid",
                fam + ".physicalid", fam + ".name", fam + ".revision", fam + ".attribute[PLMEntity.V_Name]",
                "attribute[StreamDescriptors]"};
        String out = limit > 0
                ? Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 limit $5 select $6 $7 $8 $9 $10 $11 $12 $13 $14 $15 $16 dump $17",
                        "3DShape", names, "*", where, String.valueOf(limit), sel[0], sel[1], sel[2], sel[3], sel[4], sel[5],
                        sel[6], sel[7], sel[8], sel[9], sel[10], Core.SEP)
                : Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 select $5 $6 $7 $8 $9 $10 $11 $12 $13 $14 $15 dump $16",
                        "3DShape", names, "*", where, sel[0], sel[1], sel[2], sel[3], sel[4], sel[5], sel[6], sel[7],
                        sel[8], sel[9], sel[10], Core.SEP);
        java.util.Set<String> familiasPendentes = new java.util.HashSet<>();
        java.util.Set<String> familiasVistas = new java.util.LinkedHashSet<>();
        for (String line : Core.lines(out)) {
            String[] f = line.split(Pattern.quote(Core.SEP), -1);
            // tipo|nome|rev + 11 selecionados; mais campos = algum select multivalorado (ex.: 3DShape em 2 produtos)
            if (f.length != 14) {
                r.ignorados++;
                continue;
            }
            r.total++;
            String[] st = situacao(f[13]);
            Situacao s = Situacao.valueOf(st[0]);
            Shape shape = new Shape(f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8], f[9], f[10], f[11], f[12], s, st[1]);
            if (!shape.familyPid().isEmpty()) familiasVistas.add(shape.familyPid());
            if (s == Situacao.OK || s == Situacao.SEM_ORIGEM) {
                r.ok++;
                continue;
            }
            if (s == Situacao.SEM) r.sem++;
            else r.defasados++;
            if (shape.familyPid().isEmpty()) {
                r.ignorados++; // sem familia CAD nao ha como pedir o job (nao e peca do conector)
                continue;
            }
            familiasPendentes.add(shape.familyPid());
            Familia fa = r.familias.computeIfAbsent(shape.familyPid(), k -> {
                Familia n = new Familia();
                n.pid = shape.familyPid();
                n.name = shape.familyName();
                n.revision = shape.familyRev();
                n.title = shape.familyTitle();
                n.productPid = shape.productPid();
                return n;
            });
            fa.shapes.add(shape);
        }
        for (String pid : familiasVistas) if (!familiasPendentes.contains(pid)) r.familiasOk.add(pid);
        r.ms = (System.nanoTime() - t0) / 1_000_000;
        return r;
    }

    /**
     * [situacao, md5 do SOLIDWORKS] a partir do StreamDescriptors. SEM_ORIGEM = sem o stream CATXCAD3DDocument (nao
     * ha de onde gerar; nao conta como pendente).
     */
    static String[] situacao(String sd) {
        String source = null;
        String linkOrigin = null;
        boolean hasLink = false;
        java.util.regex.Matcher m = SD.matcher(sd == null ? "" : sd);
        while (m.find()) {
            String[] p = m.group(1).split(",", -1);
            if (p.length < 5) continue;
            String label = unquote(p[1]);
            String type = p[2].trim();
            if ("CATXCAD3DDocument".equals(type)) source = md5(p[3]);
            if ("CATIAV5INV6".equals(label)) {
                hasLink = true;
                linkOrigin = md5(p[4]);
            }
        }
        if (source == null || source.isEmpty()) return new String[] {Situacao.SEM_ORIGEM.name(), ""};
        if (!hasLink) return new String[] {Situacao.SEM.name(), source};
        return new String[] {source.equals(linkOrigin) ? Situacao.OK.name() : Situacao.DEFASADO.name(), source};
    }

    private static String unquote(String s) {
        String t = s.trim();
        return t.length() >= 2 && t.startsWith("'") && t.endsWith("'") ? t.substring(1, t.length() - 1) : t;
    }

    /** '{MD5}abc...' -> ABC... (maiusculas: o 3DSpace grava ora maiusculo, ora minusculo) */
    private static String md5(String s) {
        String t = unquote(s);
        if (t.startsWith("{MD5}")) t = t.substring(5);
        return t.toUpperCase(Locale.ROOT);
    }

    /** Resumo de uma busca, para o relatorio e o evento. */
    static String summary(Result r, String periodo) {
        return periodo + ": " + r.total + " peça(s) conferida(s); " + r.ok + " com linkable em dia; " + r.sem
                + " sem linkable; " + r.defasados + " defasada(s); " + r.familias.size() + " família(s) pendente(s)"
                + (r.ignorados > 0 ? "; " + r.ignorados + " ignorada(s) (sem família CAD ou dados ambíguos)" : "")
                + "; " + r.ms + " ms";
    }
}
