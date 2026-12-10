package br.com.trielht.plm.miniatura.agente;

import java.io.IOException;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Conferencia do ambiente desta maquina, no autoteste (a cada sinal de vida) e antes de cada lote.
 *
 * Bloqueia o lote e reprova o autoteste (o agente espera e avisa):
 * - app da SKA ativo NESTA maquina (C:\App\SKA\*\execution.lock desta maquina com o processo vivo): o worker dela
 *   se encerra se vir outro CATBatch (aconteceu em 28/11/2026, 23:13), e os dois gerariam em dobro;
 * - sem sessao grafica (o PLMThumbnailBuilder desenha a miniatura; em servico/sessao 0 ele cai);
 * - CATBatchStarter, modelo XML ou pasta de trabalho faltando; menos de 500 MB livres.
 * So espera, sem reprovar o autoteste (situacao normal, passa sozinha): outro CATBatch rodando (licenca e placa de
 * video sao uma so; ex.: o agente do outro ambiente na mesma maquina).
 * So avisa: tarefa agendada da SKA habilitada nesta maquina (ela sobe sozinha no proximo logon); sessao RDP;
 * menos de 2 GB livres.
 */
final class Ambiente {

    /**
     * Resultado: o que impede o lote e e problema (bloqueios), o que so faz o lote esperar (esperas) e o que so merece
     * aviso. Pode rodar = sem bloqueios e sem esperas.
     */
    record Estado(List<String> bloqueios, List<String> esperas, List<String> avisos, String sessao) {
        boolean ok() {
            return bloqueios.isEmpty() && esperas.isEmpty();
        }

        String resumo() {
            List<String> all = new ArrayList<>(bloqueios);
            all.addAll(esperas);
            all.addAll(avisos);
            return all.isEmpty() ? null : String.join("; ", all);
        }
    }

    private static final Pattern PID = Pattern.compile("\"ProcessId\"\\s*:\\s*(\\d+)");
    private static final Pattern MACHINE = Pattern.compile("\"MachineName\"\\s*:\\s*\"([^\"]*)\"");

    private final Config cfg;
    private volatile List<String> skaTasks = List.of();
    private volatile long skaTasksAt;

    Ambiente(Config cfg) {
        this.cfg = cfg;
    }

    Estado check() {
        return check(false);
    }

    /** ownBatch = o proprio agente esta com um lote rodando (o CATBatch dele nao conta como "outro"). */
    Estado check(boolean ownBatch) {
        List<String> block = new ArrayList<>();
        List<String> wait = new ArrayList<>();
        List<String> warn = new ArrayList<>();

        if (!Files.isRegularFile(cfg.catBatch())) block.add("CATBatchStarter não encontrado: " + cfg.catBatch());
        Path t = cfg.template();
        if (!Files.isRegularFile(t)) {
            block.add("Modelo XML não encontrado: " + t);
        } else {
            try {
                String s = Files.readString(t);
                for (String m : Lote.TEMPLATE_MARKERS) if (!s.contains(m)) block.add("Modelo XML sem " + m);
            } catch (IOException e) {
                block.add("Modelo XML ilegível: " + e.getMessage());
            }
        }
        try {
            Files.createDirectories(cfg.work());
            Path probe = Files.createTempFile(cfg.work(), "teste", ".tmp");
            Files.delete(probe);
            long free = Files.getFileStore(cfg.work()).getUsableSpace() / (1024 * 1024);
            if (free < 500) block.add("Pouco espaço livre na pasta de trabalho: " + free + " MB");
            else if (free < 2048) warn.add("Espaço livre baixo na pasta de trabalho: " + free + " MB");
        } catch (IOException e) {
            block.add("Pasta de trabalho sem escrita: " + cfg.work());
        }

        String other = ownBatch ? null : otherCatBatch();
        if (other != null) wait.add("Aguardando outro CATBatch terminar (" + other + ")");

        String ska = skaActiveHere();
        if (ska != null) block.add("App da SKA ativo nesta máquina (" + ska + "): ele se encerra se vir outro lote");
        List<String> tasks = skaTasksEnabled();
        if (!tasks.isEmpty()) warn.add("Tarefa agendada da SKA habilitada nesta máquina: " + String.join(", ", tasks));

        String[] s = session();
        String sessao = s == null ? "desconhecida" : s[0] + " (" + s[1] + ")";
        if (s != null && "0".equals(s[1])) {
            block.add("Sem sessão gráfica (sessão 0, como serviço): o PLMThumbnailBuilder precisa de um usuário conectado");
        } else if (s != null && s[0].toUpperCase().startsWith("RDP")) {
            warn.add("Rodando numa sessão de área de trabalho remota (" + s[0] + "): se desconectar, o lote pode cair");
        }
        return new Estado(block, wait, warn, sessao);
    }

    private volatile String[] session;

    /** [nome, numero] da sessao do Windows deste processo (tasklist; a variavel SESSIONNAME nem sempre existe). */
    private String[] session() {
        if (session != null) return session;
        try {
            Process p = new ProcessBuilder("tasklist.exe", "/FO", "CSV", "/NH", "/FI",
                    "PID eq " + ProcessHandle.current().pid()).redirectErrorStream(true).start();
            p.getOutputStream().close();
            String out = new String(p.getInputStream().readAllBytes(), java.nio.charset.Charset.defaultCharset());
            p.waitFor(30, TimeUnit.SECONDS);
            // "java.exe","1234","Console","1","123.456 K"
            String[] f = out.trim().split("\",\"");
            if (f.length >= 4) session = new String[] {f[2], f[3].replace("\"", "").trim()};
        } catch (IOException | InterruptedException e) {
            Log.warn("Sessão do Windows: " + e.getMessage());
        }
        return session;
    }

    // ------------------------------------------------------------------ app da SKA

    private Path skaRoot() {
        return Path.of(cfg.local.getProperty("skaPasta", "C:\\App\\SKA").trim());
    }

    /** execution.lock de alguma pasta da SKA, desta maquina, com o processo vivo. */
    String skaActiveHere() {
        Path root = skaRoot();
        if (!Files.isDirectory(root)) return null;
        String host = hostName();
        try (Stream<Path> dirs = Files.list(root)) {
            for (Path d : dirs.filter(Files::isDirectory).toList()) {
                Path lock = d.resolve("execution.lock");
                if (!Files.isRegularFile(lock)) continue;
                String s;
                try {
                    s = Files.readString(lock, StandardCharsets.UTF_8);
                } catch (IOException e) {
                    return "pasta " + d.getFileName() + ", trava em uso";
                }
                Matcher m = MACHINE.matcher(s);
                Matcher p = PID.matcher(s);
                if (m.find() && !m.group(1).equalsIgnoreCase(host)) continue; // trava de outra maquina (copia)
                if (p.find() && ProcessHandle.of(Long.parseLong(p.group(1))).map(ProcessHandle::isAlive).orElse(false)) {
                    return "pasta " + d.getFileName() + ", PID " + p.group(1);
                }
            }
        } catch (IOException | RuntimeException e) {
            Log.warn("Conferência do app da SKA: " + e.getMessage());
        }
        return null;
    }

    /** Tarefas agendadas habilitadas que rodam algo da pasta da SKA (consulta a cada 10 min). */
    List<String> skaTasksEnabled() {
        if (System.currentTimeMillis() - skaTasksAt < 600_000L) return skaTasks;
        skaTasksAt = System.currentTimeMillis();
        List<String> found = new ArrayList<>();
        try {
            // Sem aspas duplas no script e via -EncodedCommand: o Java nao escapa aspas internas ao montar a linha de
            // comando do Windows, e a versao 0.2.0 mandava um script quebrado (erro de sintaxe, lista sempre vazia).
            String root = skaRoot().toString().replace("'", "''");
            String ps = "$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; "
                    + "Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' -and (($_.Actions | ForEach-Object "
                    + "{ [string]$_.Execute + ' ' + [string]$_.Arguments + ' ' + [string]$_.WorkingDirectory }) -join ' ') "
                    + "-like '*" + root + "*' } | ForEach-Object { $_.TaskPath + $_.TaskName }";
            String enc = Base64.getEncoder().encodeToString(ps.getBytes(StandardCharsets.UTF_16LE));
            Process p = new ProcessBuilder("powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", enc)
                    .redirectError(ProcessBuilder.Redirect.DISCARD).start();
            p.getOutputStream().close();
            String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            if (p.waitFor(60, TimeUnit.SECONDS) && p.exitValue() == 0) {
                for (String line : out.split("\\R")) if (!line.isBlank()) found.add(line.trim());
            } else {
                p.destroyForcibly();
                Log.warn("Consulta das tarefas agendadas da SKA falhou (PowerShell): " + out.trim());
            }
        } catch (IOException | InterruptedException e) {
            Log.warn("Consulta das tarefas agendadas: " + e.getMessage());
        }
        skaTasks = found;
        return found;
    }

    // ------------------------------------------------------------------ utilitarios

    static String hostName() {
        String n = System.getenv("COMPUTERNAME");
        if (n != null && !n.isBlank()) return n;
        try {
            return InetAddress.getLocalHost().getHostName();
        } catch (IOException e) {
            return "";
        }
    }

    /** Outro CATBatch rodando (ex.: o app da SKA)? A licenca e a placa de video sao uma so. */
    static String otherCatBatch() {
        return ProcessHandle.allProcesses()
                .filter(p -> p.info().command().map(c -> {
                    String n = Path.of(c).getFileName().toString().toLowerCase();
                    return n.startsWith("catbatch");
                }).orElse(false))
                .map(p -> "PID " + p.pid())
                .findFirst().orElse(null);
    }
}
