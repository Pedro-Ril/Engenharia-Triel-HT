package br.com.trielht.plm.miniatura.agente;

import java.io.IOException;
import java.io.Reader;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Configuracao do agente.
 *
 * Local (agente.properties, ao lado do jar; so neste servidor): ambiente (TESTE|PRODUCAO), db.url, db.usuario,
 * db.senha, catbatch (CATBatchStarter.exe), modeloXml (o PLMThumbnailBuilder do ambiente, gerado pelo app
 * 3DEXPERIENCE), pastaTrabalho (lotes; padrao .\trabalho), no (nome no Portal; padrao maquina:pasta).
 *
 * Portal (portal_3dx_plugins_ambientes, chave thumbnail-builder): modo e parametros loteTamanho, timeoutMin,
 * pausaEntreLotesSeg, usarPlacaVideo, diasGuardarLotes.
 */
final class Config {

    static final String KEY = "thumbnail-builder";

    final Path home;
    final Properties local = new Properties();

    /** DESLIGADO | SIMULACAO | ATIVO (o que veio do Portal; sem banco, fica o ultimo lido). */
    volatile String mode = "DESLIGADO";
    volatile Map<String, Object> params = Map.of();
    volatile long refreshedAt;

    Config(Path home) throws IOException {
        this.home = home;
        Path f = home.resolve("agente.properties");
        try (Reader r = Files.newBufferedReader(f, StandardCharsets.UTF_8)) {
            local.load(r);
        }
    }

    String ambiente() {
        String a = local.getProperty("ambiente", "").trim().toUpperCase();
        return "TESTE".equals(a) || "PRODUCAO".equals(a) ? a : null;
    }

    String node() {
        String n = local.getProperty("no", "").trim();
        if (!n.isEmpty()) return n;
        String host;
        try {
            host = InetAddress.getLocalHost().getHostName();
        } catch (IOException e) {
            host = "windows";
        }
        return host + ":" + home.toAbsolutePath();
    }

    Path catBatch() {
        return Path.of(local.getProperty("catbatch",
                "C:\\Program Files\\Dassault Systemes\\B428\\win_b64\\code\\bin\\CATBatchStarter.exe").trim());
    }

    Path template() {
        return home.resolve(local.getProperty("modeloXml", "PLMThumbnailbuilder.xml").trim());
    }

    Path work() {
        return home.resolve(local.getProperty("pastaTrabalho", "trabalho").trim());
    }

    int integer(String name, int def) {
        Object v = params.get(name);
        return v instanceof Number n ? n.intValue() : def;
    }

    boolean flag(String name, boolean def) {
        Object v = params.get(name);
        return v instanceof Boolean b ? b : def;
    }

    boolean off() {
        return "DESLIGADO".equals(mode);
    }

    boolean simulate() {
        return "SIMULACAO".equals(mode);
    }

    // ------------------------------------------------------------------ JSON plano (parametros do Portal)

    private static final Pattern PAIR = Pattern.compile(
            "\"([^\"\\\\]+)\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|true|false|null|-?\\d+(?:\\.\\d+)?)");

    /** Objeto JSON de um nivel (numeros, booleanos e textos); o resto e ignorado. */
    static Map<String, Object> parseFlat(String json) {
        Map<String, Object> m = new HashMap<>();
        if (json == null) return m;
        Matcher x = PAIR.matcher(json);
        while (x.find()) {
            String k = x.group(1);
            String v = x.group(2);
            if (x.group(3) != null) m.put(k, x.group(3).replace("\\\"", "\"").replace("\\\\", "\\"));
            else if ("true".equals(v) || "false".equals(v)) m.put(k, Boolean.valueOf(v));
            else if (!"null".equals(v)) m.put(k, v.contains(".") ? (Number) Double.valueOf(v) : (Number) Long.valueOf(v));
        }
        return m;
    }
}
