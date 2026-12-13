package dev.pitwall.timing;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.telemetry.TelemetryParser;
import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;

import java.util.List;

/**
 * Lap 2 · Telemetry. Parses every radio line of a race weekend and builds the leaderboard, once per session
 * (FP1, FP2, FP3, Quali, Race), timing each one.
 */
public final class RaceRun {

    private static final String[] SESSIONS = {"FP1", "FP2", "FP3", "Quali", "Race"};

    public static void run(Args args) {
        Banner.session("race");
        int cars = args.intOpt("cars", 20);
        int laps = args.intOpt("laps", 60);
        int samples = args.intOpt("samples", 500);
        int rounds = args.intOpt("rounds", SESSIONS.length);

        long g0 = System.nanoTime();
        List<String> lines = new TelemetryFeed(cars, laps, samples, 2026).lines();
        System.out.printf("📡 Received %,d radio lines (%d cars × %d laps) in %,d ms%n",
                lines.size(), cars, laps, (System.nanoTime() - g0) / 1_000_000);

        var parser = new TelemetryParser();
        Leaderboard board = null;
        long totalNanos = 0;
        for (int r = 0; r < rounds; r++) {
            long t0 = System.nanoTime();
            var timer = new LapTimer();
            for (String line : lines) {
                timer.record(parser.parse(line));
            }
            board = timer.leaderboard();
            long took = System.nanoTime() - t0;
            totalNanos += took;
            System.out.printf("⏱  %-5s parsed %,d lines in %,6d ms  →  %,10.0f lines/s%n",
                    SESSIONS[r % SESSIONS.length], lines.size(), took / 1_000_000, lines.size() / (took / 1e9));
        }

        System.out.println();
        System.out.println("🏆 Race result");
        int pos = 1;
        for (var e : board.standings()) {
            if (pos > 5) break;
            System.out.printf("   P%-2d  #%-2d  %s   best %s   vmax %.1f km/h%n",
                    pos++, e.car(), LapTime.format(e.totalNanos()), LapTime.format(e.bestLapNanos()), e.vmax());
        }
        System.out.printf("%n🏁 %d sessions in %,d ms · checksum %016x%n", rounds, totalNanos / 1_000_000, board.checksum());
    }
}
