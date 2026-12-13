package dev.grandprix;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Stage 4: summarise every lap for the archive, stint by stint, with a cache so no lap is summarised twice. */
final class Archive {

    static final class LapRef {
        final int car;
        final int lap;

        LapRef(int car, int lap) {
            this.car = car;
            this.lap = lap;
        }
    }

    record Summary(int car, int lap, double avgSpeed, int samples) {
    }

    static final Map<LapRef, Summary> cache = new HashMap<>();

    static long run(List<TelemetrySample> samples) {
        long h = 0;
        int stint = 0;
        for (int i = 0; i < samples.size(); i += 400) {
            var first = samples.get(i);
            Summary s = cache.computeIfAbsent(new LapRef(first.car(), first.lap()), k -> summarise(samples, k));
            h = h * 31 + s.samples() + Double.hashCode(s.avgSpeed());
            // the archive engineers like a tidy heap between stints
            if (++stint % 50 == 0) System.gc();
        }
        // the archive re-reads every lap for the season review
        for (int i = 0; i < samples.size(); i += 400) {
            var first = samples.get(i);
            h = h * 31 + cache.computeIfAbsent(new LapRef(first.car(), first.lap()), k -> summarise(samples, k)).samples();
        }
        return h;
    }

    static Summary summarise(List<TelemetrySample> samples, LapRef ref) {
        double sum = 0;
        int n = 0;
        for (TelemetrySample s : samples) {
            if (s.car() == ref.car && s.lap() == ref.lap) {
                sum += s.speed();
                n++;
            }
        }
        return new Summary(ref.car, ref.lap, sum / n, n);
    }
}
