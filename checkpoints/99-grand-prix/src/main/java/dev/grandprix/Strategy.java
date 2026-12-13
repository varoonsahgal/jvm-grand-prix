package dev.grandprix;

import java.util.Arrays;
import java.util.SplittableRandom;

/** Stage 3: Monte Carlo pit strategy for every car. Primitive arrays, no boxing, no String keys. */
final class Strategy {

    static long run(int cars, int sims) {
        long h = 0;
        for (int car = 0; car < cars; car++) {
            var rnd = new SplittableRandom(car);
            double[][] byStops = new double[4][sims];
            int[] counts = new int[4];
            for (int sim = 0; sim < sims; sim++) {
                int stops = 1 + rnd.nextInt(3);
                double total = 0;
                for (int lap = 0; lap < 50; lap++) {
                    int age = lap % (50 / (stops + 1));
                    total += 90.0 + age * 0.06 + rnd.nextDouble() * 0.3 + (age == 0 && lap > 0 ? 21.5 : 0);
                }
                byStops[stops][counts[stops]++] = total;
            }
            String best = null;
            double bestMedian = Double.MAX_VALUE;
            // the original walked a HashMap of "1-stop".."3-stop"; with distinct medians the order doesn't matter
            for (int stops = 1; stops <= 3; stops++) {
                if (counts[stops] == 0) continue;
                double[] times = Arrays.copyOf(byStops[stops], counts[stops]);
                Arrays.sort(times);
                double median = times[times.length / 2];
                if (median < bestMedian) {
                    bestMedian = median;
                    best = stops + "-stop";
                }
            }
            h = h * 31 + best.hashCode() + Double.hashCode(bestMedian);
        }
        return h;
    }
}
