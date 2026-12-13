package dev.grandprix;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Stage 2: eight timing loops share out the samples and keep every car's lap count and top speed up to date. */
final class LiveTiming {

    record Standing(int car, long laps, double vmax, long lastT) {
    }

    static final class CarTiming {
        long samples;
        long laps;
        double vmax;
        long lastT;
    }

    static List<Standing> lastStandings;

    static void update(Map<Integer, CarTiming> board, TelemetrySample s) {
        CarTiming c = board.computeIfAbsent(s.car(), k -> new CarTiming());
        c.samples++;
        if (s.sector() == 1 && s.lap() > c.laps) c.laps = s.lap();
        c.vmax = Math.max(c.vmax, s.speed());
        c.lastT = Math.max(c.lastT, s.t());
    }

    /** Each timing loop keeps its own board: no shared lock. The boards are merged once at the end. */
    static long run(List<TelemetrySample> samples) throws InterruptedException {
        int loops = 8;
        @SuppressWarnings("unchecked")
        Map<Integer, CarTiming>[] boards = new Map[loops];
        var threads = new ArrayList<Thread>();
        for (int i = 0; i < loops; i++) {
            final int from = i;
            var mine = boards[i] = new HashMap<>();
            threads.add(Thread.ofPlatform().start(() -> {
                for (int round = 0; round < 10; round++) {        // the timing loops re-check every sample 10 times
                    for (int n = from; n < samples.size(); n += loops) update(mine, samples.get(n));
                }
            }));
        }
        for (Thread t : threads) t.join();
        Map<Integer, CarTiming> board = new HashMap<>();
        for (var mine : boards) {
            mine.forEach((car, c) -> {
                CarTiming all = board.computeIfAbsent(car, k -> new CarTiming());
                all.samples += c.samples;
                all.laps = Math.max(all.laps, c.laps);
                all.vmax = Math.max(all.vmax, c.vmax);
                all.lastT = Math.max(all.lastT, c.lastT);
            });
        }
        var standings = new ArrayList<Standing>();
        board.forEach((car, c) -> standings.add(new Standing(car, c.laps, c.vmax, c.lastT)));
        standings.sort(Comparator.comparingLong(Standing::lastT).thenComparingInt(Standing::car));
        lastStandings = standings;
        long h = 0;
        for (Standing s : standings) h = h * 31 + s.car() * 1_000L + s.laps() + Double.hashCode(s.vmax());
        return h;
    }
}
