package dev.grandprix;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Stage 4: summarise every lap for the archive. One pass over the samples builds every summary; the key is a
 * record, so the season review finds them; and nobody calls System.gc().
 */
final class Archive {

    record LapRef(int car, int lap) {
    }

    record Summary(int car, int lap, double avgSpeed, int samples) {
    }

    static long run(List<TelemetrySample> samples) {
        Map<LapRef, double[]> sums = new HashMap<>();   // [sum of speeds, count]
        for (TelemetrySample s : samples) {
            double[] acc = sums.computeIfAbsent(new LapRef(s.car(), s.lap()), k -> new double[2]);
            acc[0] += s.speed();
            acc[1]++;
        }
        Map<LapRef, Summary> cache = new HashMap<>();
        sums.forEach((k, acc) -> cache.put(k, new Summary(k.car(), k.lap(), acc[0] / acc[1], (int) acc[1])));

        long h = 0;
        for (int i = 0; i < samples.size(); i += 400) {
            var first = samples.get(i);
            Summary s = cache.get(new LapRef(first.car(), first.lap()));
            h = h * 31 + s.samples() + Double.hashCode(s.avgSpeed());
        }
        for (int i = 0; i < samples.size(); i += 400) {
            var first = samples.get(i);
            h = h * 31 + cache.get(new LapRef(first.car(), first.lap())).samples();
        }
        return h;
    }
}
