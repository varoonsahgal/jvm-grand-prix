package dev.pitwall.timing;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Race positions by total time, with each car's best lap and top speed. */
public final class Leaderboard {

    public record Entry(int car, int laps, long totalNanos, long bestLapNanos, double vmax) {
    }

    private final Map<Integer, List<LapTime>> byCar = new TreeMap<>();

    public void add(LapTime lap) {
        byCar.computeIfAbsent(lap.car(), c -> new ArrayList<>()).add(lap);
    }

    public List<Entry> standings() {
        var entries = new ArrayList<Entry>();
        byCar.forEach((car, laps) -> {
            long total = 0;
            long best = Long.MAX_VALUE;
            double vmax = 0;
            for (LapTime l : laps) {
                total += l.nanos();
                best = Math.min(best, l.nanos());
                vmax = Math.max(vmax, l.vmax());
            }
            entries.add(new Entry(car, laps.size(), total, best, vmax));
        });
        entries.sort(Comparator.comparingLong(Entry::totalNanos));
        return entries;
    }

    /** A fingerprint of the result: if an optimisation changes it, the optimisation is wrong. */
    public long checksum() {
        long h = 17;
        for (Entry e : standings()) {
            h = h * 31 + e.car();
            h = h * 31 + e.totalNanos();
            h = h * 31 + e.bestLapNanos();
        }
        return h;
    }
}
