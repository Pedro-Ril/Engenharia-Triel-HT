package br.com.trielht.plm.miniatura.agente;

import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Um lote do PLMThumbnailBuilder (Dassault), no mesmo formato do 3DXThumbnailGenerator da SKA:
 * - o XML e o modelo do ambiente (conexao e licencas gravadas pelo app 3DEXPERIENCE, intactas), trocando so a
 *   linha PLM1SelectObjID por um PLM1SelectObj por item (consulta por PLM_ExternalID + revisao), o CachePath e a
 *   pasta de saida (targetDir) para a pasta do lote;
 * - CATBatchStarter.exe -input &lt;xml&gt; -output &lt;saida&gt; [-allow_visu];
 * - o resultado de cada item vem do relatorio &lt;titulo&gt;&lt;revisao&gt;.htm que o lote grava na saida.
 */
final class Lote {

    private static final DateTimeFormatter ID = DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss");

    /** Consulta de um item (copiada do XML que a SKA gera e que funciona em producao). */
    private static final String SELECT_OBJ = "(?xml version=\"1.0\" encoding=\"UTF-8\"?)(FILTER CASESENSITIVE=\"TRUE\" "
            + "DEPTH=\"-1\" RESULTSPERPAGE=\"-1\" COMMAND=\"QUERY\" )(SELECT)(OBJECT TYPENAME=\"VPMReference\")"
            + "(ATTRIBUTE NAME=\"V_Name\"/)(ATTRIBUTE NAME=\"PLM_ExternalID\"/)(ATTRIBUTE NAME=\"revision\"/)"
            + "(ATTRIBUTE NAME=\"V_versionComment\"/)(ATTRIBUTE NAME=\"V_description\"/)(ATTRIBUTE NAME=\"originated\"/)"
            + "(ATTRIBUTE NAME=\"V_fromExternalID\"/)(ATTRIBUTE NAME=\"V_Scale\"/)(ATTRIBUTE NAME=\"policy\"/)"
            + "(ATTRIBUTE NAME=\"modified\"/)(ATTRIBUTE NAME=\"current\"/)(ATTRIBUTE NAME=\"reservedby\"/)"
            + "(ATTRIBUTE NAME=\"owner\"/)(ATTRIBUTE NAME=\"organization\"/)(ATTRIBUTE NAME=\"project\"/)"
            + "(ATTRIBUTE NAME=\"V_IsManufacturable\"/)(/OBJECT)(/SELECT)(WHERE)(CONDITION OPERATOR=\"AND\")"
            + "(EXPRESSION TYPENAME=\"VPMReference\" ATTRIBUTE=\"PLM_ExternalID\" OP=\"EQ\" TYPE=\"STRING\")(VALUE)%s(/VALUE)(/EXPRESSION)"
            + "(EXPRESSION TYPENAME=\"VPMReference\" ATTRIBUTE=\"majorrevision\" OP=\"EQ\" TYPE=\"STRING\")(VALUE)%s(/VALUE)(/EXPRESSION)"
            + "(EXPRESSION TYPENAME=\"VPMReference\" ATTRIBUTE=\"minorrevision\" OP=\"EQ\" TYPE=\"STRING\")(VALUE)%s(/VALUE)(/EXPRESSION)"
            + "(/CONDITION)(/WHERE)(/FILTER)";

    /** Trechos do modelo que precisam existir (o autoteste confere). */
    static final String[] TEMPLATE_MARKERS = {"<PLM1SelectObjID>", "<CachePath>", "id = \"targetDir\"",
            "<Connected_PLM1>", "<ServerLicence_PLM1>", "PLMThumbnailBuilder", "<Compute2DThumbnail>Yes"};

    final Path dir;
    final Path xml;
    final Path output;
    final List<Banco.Trabalho> jobs;
    int exitCode = Integer.MIN_VALUE;
    boolean timedOut;
    String console = "";

    Lote(Path work, List<Banco.Trabalho> jobs) {
        this.dir = work.resolve("lotes").resolve("lote_" + ID.format(LocalDateTime.now()) + "_"
                + jobs.get(0).id().substring(0, 8));
        this.xml = dir.resolve("PLMThumbnailbuilder_lote.xml");
        this.output = dir.resolve("output");
        this.jobs = jobs;
    }

    /** Monta o XML do lote a partir do modelo. */
    void prepare(Path template) throws IOException {
        Files.createDirectories(output);
        Files.createDirectories(dir.resolve("cache"));
        String t = Files.readString(template, StandardCharsets.UTF_8);
        for (String m : TEMPLATE_MARKERS) {
            if (!t.contains(m)) throw new IOException("modelo XML sem o trecho esperado: " + m);
        }
        StringBuilder sel = new StringBuilder();
        for (Banco.Trabalho j : jobs) {
            Map<String, Object> p = Config.parseFlat(j.params());
            String major = String.valueOf(p.getOrDefault("major", j.revision()));
            String minor = String.valueOf(p.getOrDefault("minor", ""));
            if (sel.length() > 0) sel.append("\n");
            sel.append("     <PLM1SelectObj>").append(String.format(SELECT_OBJ, xmlText(j.name()), xmlText(major),
                    xmlText(minor))).append("</PLM1SelectObj>");
        }
        t = t.replaceFirst("[ \\t]*<PLM1SelectObjID>[^<]*</PLM1SelectObjID>", Matcher.quoteReplacement(sel.toString()));
        t = t.replaceFirst("<CachePath>[^<]*</CachePath>",
                Matcher.quoteReplacement("<CachePath>" + dir.resolve("cache").toAbsolutePath() + "\\</CachePath>"));
        String out = output.toAbsolutePath() + "\\";
        t = t.replaceFirst("destination = \"[^\"]*\"", Matcher.quoteReplacement("destination = \"" + out + "\""));
        t = t.replaceFirst("folderPath = \"[^\"]*\"", Matcher.quoteReplacement("folderPath = \"" + out + "\""));
        Files.writeString(xml, t, StandardCharsets.UTF_8);
        Path dtd = template.resolveSibling("Parameters.dtd"); // o modelo referencia o DTD pelo nome
        if (Files.exists(dtd)) Files.copy(dtd, dir.resolve("Parameters.dtd"), StandardCopyOption.REPLACE_EXISTING);
    }

    /** Roda o CATBatchStarter e espera ate timeoutMin; chama heartbeat a cada minuto enquanto roda. */
    void run(Path catBatch, boolean gpu, int timeoutMin, Runnable everyMinute) throws IOException, InterruptedException {
        List<String> cmd = new ArrayList<>(List.of(catBatch.toString(), "-input", xml.toAbsolutePath().toString(),
                "-output", output.toAbsolutePath().toString()));
        if (gpu) cmd.add("-allow_visu");
        Path log = dir.resolve("console.log");
        Process p = new ProcessBuilder(cmd).directory(dir.toFile()).redirectErrorStream(true)
                .redirectOutput(log.toFile()).start();
        long deadline = System.currentTimeMillis() + Math.max(1, timeoutMin) * 60_000L;
        while (!p.waitFor(60, TimeUnit.SECONDS)) {
            everyMinute.run();
            if (System.currentTimeMillis() > deadline) {
                timedOut = true;
                p.descendants().forEach(ProcessHandle::destroyForcibly); // so os processos deste lote
                p.destroyForcibly();
                p.waitFor(30, TimeUnit.SECONDS);
                break;
            }
        }
        if (!timedOut) exitCode = p.exitValue();
        console = read(log, 20000);
    }

    /** Falha do lote como um todo (nao de um item): o agente pausa e devolve os itens para a fila. */
    enum Falha {
        NENHUMA(null), QUEDA_APP("o app 3DEXPERIENCE caiu durante o lote"), LICENCA("licença do app 3DEXPERIENCE"),
        CONEXAO("conexão com o 3DEXPERIENCE");

        final String descricao;

        Falha(String descricao) {
            this.descricao = descricao;
        }
    }

    private static final Pattern LICENCA = Pattern.compile(
            "(?i)(dsls|licen[cs]e?)[^\\n]{0,80}(not granted|denied|unavailable|no (more )?licen|failed|expired|refused|not found)"
                    + "|no licen[cs]e");
    private static final Pattern CONEXAO = Pattern.compile(
            "(?i)server_disconnected|login failed|unable to connect|connection refused|could not connect|authentication failed");

    /**
     * Classifica a saida do lote. Queda do app: excecao nao tratada (ex.: 0xc0000096 "instrucao privilegiada" ao
     * iniciar o desenho, visto no TUMBSERVER01 em 29/11/2026, codigo 139). Licenca e conexao: pelas mensagens.
     */
    Falha falha() {
        if (timedOut) return Falha.NENHUMA; // tratado a parte (tempo esgotado)
        String c = console + " " + summaryLog();
        boolean crash = c.toLowerCase().contains("unhandled exception") || c.toLowerCase().contains("system exception")
                || exitCode == 139 || exitCode == 0xC0000096 || exitCode == 0xC0000005;
        if (crash) return Falha.QUEDA_APP;
        if (LICENCA.matcher(c).find()) return Falha.LICENCA;
        if (exitCode != 0 && CONEXAO.matcher(c).find()) return Falha.CONEXAO;
        return Falha.NENHUMA;
    }

    /** Resultado de cada item, pelos relatorios do lote. */
    Map<String, Banco.Resultado> results() {
        Map<String, Banco.Resultado> res = new LinkedHashMap<>();
        String global = summaryLog();
        boolean allOk = global.contains("successfully processed") && global.contains("ReturnCode= 0");
        for (Banco.Trabalho j : jobs) {
            Optional<String> report = itemReport(j);
            if (report.isPresent()) {
                String txt = report.get();
                boolean ok = txt.contains("successfully processed") && txt.matches("(?s).*Return Code\\s*=\\s*0\\b.*");
                res.put(j.id(), new Banco.Resultado(ok, ok ? "miniatura_gerada" : "falha_lote", firstSentence(txt),
                        ok ? "Miniatura gerada pelo PLMThumbnailBuilder" : "O lote não processou o item"));
            } else if (allOk) {
                res.put(j.id(), new Banco.Resultado(true, "miniatura_gerada",
                        "Sem relatório do item; o relatório geral diz que todos foram processados",
                        "Miniatura gerada (pelo relatório geral do lote)"));
            } else {
                res.put(j.id(), new Banco.Resultado(false, "falha_lote", "Sem relatório do item. " + firstSentence(global),
                        "O lote não deixou relatório deste item"));
            }
        }
        return res;
    }

    /** Relatorio &lt;titulo&gt;&lt;revisao&gt;.htm do item (ou o .htm que cita o codigo/titulo do item). */
    private Optional<String> itemReport(Banco.Trabalho j) {
        List<Path> htm = list(output, ".htm");
        String title = j.title() == null || j.title().isBlank() ? j.name() : j.title();
        for (Path f : htm) {
            String n = f.getFileName().toString();
            if (n.equalsIgnoreCase(safe(title) + j.revision() + ".htm")) return Optional.of(text(f));
        }
        for (Path f : htm) {
            if (f.getFileName().toString().equalsIgnoreCase("GlobalResults.htm")) continue;
            String t = text(f);
            if (t.contains(j.name()) || (title != null && t.contains(" " + title + j.revision() + " "))) return Optional.of(t);
        }
        return Optional.empty();
    }

    /** Texto do relatorio geral (o *LOG.txt da raiz da saida). */
    String summaryLog() {
        for (Path f : list(output, "LOG.txt")) return text(f);
        return "";
    }

    String detail() {
        return "Lote " + dir.getFileName() + "; código de retorno " + (timedOut ? "(tempo esgotado)" : exitCode) + "\n"
                + Banco.cut(summaryLog(), 1500) + (console.isBlank() ? "" : "\nConsole: " + Banco.cut(console, 1500));
    }

    // ------------------------------------------------------------------ utilitarios

    private static String xmlText(String s) {
        return s == null ? "" : s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private static String safe(String s) {
        return s.replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    private static List<Path> list(Path d, String suffix) {
        if (!Files.isDirectory(d)) return List.of();
        try (Stream<Path> s = Files.list(d)) {
            return s.filter(f -> f.getFileName().toString().endsWith(suffix)).sorted().toList();
        } catch (IOException e) {
            return List.of();
        }
    }

    private static final Pattern TAG = Pattern.compile("<[^>]+>");

    /** Conteudo do arquivo sem as tags (os relatorios sao HTML; o Windows grava em cp1252). */
    static String text(Path f) {
        try {
            byte[] b = Files.readAllBytes(f);
            String s = new String(b, StandardCharsets.UTF_8);
            if (s.contains("\uFFFD")) s = new String(b, Charset.forName("windows-1252"));
            return TAG.matcher(s).replaceAll(" ").replace("&nbsp", " ").replaceAll("\\s+", " ").trim();
        } catch (IOException e) {
            return "";
        }
    }

    private static String read(Path f, int max) {
        return Banco.cut(text(f), max);
    }

    private static String firstSentence(String s) {
        int i = s.indexOf("Source Location");
        String t = i >= 0 ? s.substring(i) : s;
        return Banco.cut(t, 600);
    }
}
