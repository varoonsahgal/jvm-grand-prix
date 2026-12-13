package dev.grandprix;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.SplittableRandom;

/** Stage 3: Monte Carlo pit strategy for every car. */
final class Strategy {

    static long run(int cars, int sims) {
        long h = 0;
        for (int car = 0; car < cars; car++) {
            var rnd = new SplittableRandom(car);
            Map<String, List<Double>> byPlan = new HashMap<>();
            for (int sim = 0; sim < sims; sim++) {
                int stops = 1 + rnd.nextInt(3);
                List<Double> laps = new ArrayList<>();
                for (int lap = 0; lap < 50; lap++) {
                    int age = lap % (50 / (stops + 1));
                    Double t = 90.0 + age * 0.06 + rnd.nextDouble() * 0.3 + (age == 0 && lap > 0 ? 21.5 : 0);
                    laps.add(t);
                }
                double total = 0;
                for (Double t : laps) total += t;
                byPlan.computeIfAbsent(stops + "-stop", k -> new ArrayList<>()).add(total);
            }
            String best = null;
            double bestMedian = Double.MAX_VALUE;
            for (var e : byPlan.entrySet()) {
                var times = new ArrayList<>(e.getValue());
                Collections.sort(times);
                double median = times.get(times.size() / 2);
                if (median < bestMedian) {
                    bestMedian = median;
                    best = e.getKey();
                }
            }
            h = h * 31 + best.hashCode() + Double.hashCode(bestMedian);
        }
        return h;
    }
}
