package dev.grandprix;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/**
 * The Grand Prix. One race weekend, six stages, one stopwatch:
 *
 * <pre>
 *   java @race.jvmopts -jar target/grandprix.jar
 * </pre>
 *
 * Make it fast without changing the result. If the checksum changes, you're disqualified.
 */
public final class RaceWeekend {

    /** The race result of the original code. Your optimised car must produce exactly this. */
    static final long EXPECTED_CHECKSUM = 0x0e716c33c7408deeL;

    public static void main(String[] args) throws Exception {
        var rt = Runtime.getRuntime();
        var flags = ManagementFactory.getRuntimeMXBean().getInputArguments();
        System.out.printf("🏁 THE GRAND PRIX · JDK %s · max heap %,d MB · %d CPUs%n", Runtime.version(), rt.maxMemory() >> 20, rt.availableProcessors());
        System.out.printf("   flags: %s%n%n", flags.isEmpty() ? "(none)" : String.join(" ", flags));

        long t0 = System.nanoTime();
        var feed = new TelemetryFeed(20, 40, 400, 2026);
        List<String> radio = feed.lines();

        long checksum = 17;
        checksum = stage("1 Ingest", checksum, () -> Ingest.run(radio));
        checksum = stage("2 Live timing", checksum, () -> LiveTiming.run(Ingest.lastSamples));
        checksum = stage("3 Strategy", checksum, () -> Strategy.run(20, 20_000));
        checksum = stage("4 Archive", checksum, () -> Archive.run(Ingest.lastSamples));
        checksum = stage("5 Team radio", checksum, () -> TeamRadio.run(4_000));
        checksum = stage("6 Race report", checksum, () -> RaceReport.run(LiveTiming.lastStandings));
        double seconds = (System.nanoTime() - t0) / 1e9;

        System.out.println();
        if (EXPECTED_CHECKSUM != 0 && checksum != EXPECTED_CHECKSUM) {
            System.out.printf("🚩 DISQUALIFIED: the race result changed (checksum %016x, expected %016x)%n", checksum, EXPECTED_CHECKSUM);
            System.out.println("   An optimisation that changes the answer is a bug. Run ./mvnw test to find the stage.");
            System.exit(1);
        }
        System.out.printf("🏆 RACE TIME %.3f s · checksum %016x ✔%n", seconds, checksum);
        standings(seconds);
    }

    interface Stage {
        long run() throws Exception;
    }

    static long stage(String name, long checksum, Stage stage) throws Exception {
        long t0 = System.nanoTime();
        long result = stage.run();
        System.out.printf("   %-15s %8.0f ms%n", name, (System.nanoTime() - t0) / 1e6);
        return checksum * 31 + result;
    }

    /** Your laps, kept in laps.csv next to race.jvmopts, so you can see how far you've come. */
    static void standings(double seconds) throws IOException {
        Path file = Path.of("laps.csv");
        var time = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss"));
        Files.writeString(file, String.format(Locale.ROOT, "%s,%.3f%n", time, seconds), StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        var laps = Files.readAllLines(file).stream().filter(l -> l.contains(",")).toList();
        double first = Double.parseDouble(laps.getFirst().split(",")[1]);
        double best = laps.stream().mapToDouble(l -> Double.parseDouble(l.split(",")[1])).min().orElse(seconds);
        System.out.printf("   lap %d · first lap %.3f s · personal best %.3f s · %.1f× faster than your first lap%s%n",
                laps.size(), first, best, first / seconds, seconds <= best ? " 🟣 PURPLE!" : "");
    }
}
