package br.com.trielht.plm.miniatura.agente;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/** Log do agente: um arquivo por dia em logs\agente-AAAAMMDD.log (e o console, quando houver). */
final class Log {

    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static Path dir;

    private Log() {
    }

    static void init(Path folder) {
        dir = folder;
        try {
            Files.createDirectories(dir);
        } catch (IOException e) {
            System.err.println("Sem pasta de log " + dir + ": " + e);
        }
    }

    static void info(String msg) {
        write("INFO ", msg);
    }

    static void warn(String msg) {
        write("AVISO", msg);
    }

    static void error(String msg, Throwable e) {
        write("ERRO ", msg + (e == null ? "" : ": " + e));
    }

    private static synchronized void write(String level, String msg) {
        String line = TS.format(LocalDateTime.now()) + " [" + level + "] " + msg;
        System.out.println(line);
        if (dir == null) return;
        try {
            Files.writeString(dir.resolve("agente-" + LocalDate.now().toString().replace("-", "") + ".log"),
                    line + System.lineSeparator(), StandardCharsets.UTF_8, StandardOpenOption.CREATE,
                    StandardOpenOption.APPEND);
        } catch (IOException e) {
            System.err.println("Log: " + e);
        }
    }
}
