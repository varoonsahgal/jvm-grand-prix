package dev.pitwall.strategy;

import java.util.Arrays;
import java.util.SplittableRandom;

/**
 * Monte Carlo race strategy: for each car, simulate the race many times with a random number of stops and
 * compounds, then report the strategy with the best median race time.
 *
 * Tuned for the long run: plain double arrays instead of List&lt;Double&gt;, a strategy is a small int instead of a
 * String key, and the scratch arrays are allocated once per call instead of once per simulated race.
 */
public final class StrategyEngine {

    public record Recommendation(int car, String strategy, double medianSeconds) {
    }

    static final double PIT_LOSS_SECONDS = 21.5;
    static final int MAX_STINTS = 4;
    static final Compound[] COMPOUNDS = Compound.values();

    private final int laps;
    private final int sims;

    public StrategyEngine(int laps, int sims) {
        this.laps = laps;
        this.sims = sims;
    }

    public Recommendation recommend(int car, double basePaceSeconds, long seed) {
        var rnd = new SplittableRandom(seed);
        // some drivers are hard on their tyres, some are gentle
        double wearFactor = 0.6 + (car % 5) * 0.2;

        // a strategy id packs the stop count and up to four compounds into one int (see describe)
        int ids = 4 * 81;
        double[][] timesByStrategy = new double[ids][];
        int[] counts = new int[ids];
        int[] plan = new int[MAX_STINTS];
        boolean[] pitLap = new boolean[laps + 1];
        double[] lapTimes = new double[laps];

        for (int sim = 0; sim < sims; sim++) {
            int stops = 1 + rnd.nextInt(3);
            for (int s = 0; s <= stops; s++) plan[s] = rnd.nextInt(3);
            int id = encode(stops, plan);
            Arrays.fill(pitLap, false);
            for (int s = 1; s <= stops; s++) pitLap[s * laps / (stops + 1)] = true;

            int stint = 0;
            int tyreAge = 0;
            for (int lap = 1; lap <= laps; lap++) {
                boolean pit = pitLap[lap];
                if (pit) {
                    stint++;
                    tyreAge = 0;
                }
                Compound c = COMPOUNDS[plan[stint]];
                double fuel = (laps - lap) * 0.035;
                double lapTime = basePaceSeconds + c.paceOffsetSeconds + c.wearPerLapSeconds * wearFactor * tyreAge
                        + fuel + rnd.nextDouble() * 0.3 + (pit ? PIT_LOSS_SECONDS : 0);
                lapTimes[lap - 1] = lapTime;
                tyreAge++;
            }
            // DoubleStream.sum() uses compensated summation: a plain += loop gives a (very slightly) different answer
            double raceTime = Arrays.stream(lapTimes).sum();

            double[] times = timesByStrategy[id];
            if (times == null) times = timesByStrategy[id] = new double[16];
            if (counts[id] == times.length) times = timesByStrategy[id] = Arrays.copyOf(times, times.length * 2);
            times[counts[id]++] = raceTime;
        }

        String best = null;
        double bestMedian = Double.MAX_VALUE;
        for (int id = 0; id < ids; id++) {
            if (counts[id] == 0) continue;
            double[] times = timesByStrategy[id];
            Arrays.sort(times, 0, counts[id]);
            double median = times[counts[id] / 2];
            String name = describe(id);
            if (median < bestMedian || (median == bestMedian && name.compareTo(best) < 0)) {
                bestMedian = median;
                best = name;
            }
        }
        return new Recommendation(car, best, bestMedian);
    }

    /** stops (1..3) and the compound of each stint, packed into one small int. */
    static int encode(int stops, int[] plan) {
        int id = 0;
        for (int s = 0; s <= stops; s++) id = id * 3 + plan[s];
        return stops * 81 + id;
    }

    /** The same name the old code used as its map key, e.g. "2-stop SMH". */
    static String describe(int id) {
        int stops = id / 81;
        int rest = id % 81;
        var sb = new StringBuilder();
        for (int s = stops; s >= 0; s--) {
            sb.insert(0, COMPOUNDS[rest % 3].name().charAt(0));
            rest /= 3;
        }
        return stops + "-stop " + sb;
    }
}
