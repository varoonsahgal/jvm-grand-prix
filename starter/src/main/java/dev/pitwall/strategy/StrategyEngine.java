package dev.pitwall.strategy;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.SplittableRandom;

/**
 * Monte Carlo race strategy: for each car, simulate the race many times with a random number of stops and
 * compounds, then report the strategy with the best median race time.
 */
public final class StrategyEngine {

    public record Recommendation(int car, String strategy, double medianSeconds) {
    }

    static final double PIT_LOSS_SECONDS = 21.5;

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
        Map<String, List<Double>> raceTimesByStrategy = new HashMap<>();

        for (int sim = 0; sim < sims; sim++) {
            int stops = 1 + rnd.nextInt(3);
            List<Compound> plan = new ArrayList<>();
            for (int s = 0; s <= stops; s++) plan.add(Compound.values()[rnd.nextInt(3)]);
            List<Integer> pitLaps = new ArrayList<>();
            for (int s = 1; s <= stops; s++) pitLaps.add(s * laps / (stops + 1));

            List<Double> lapTimes = new ArrayList<>();
            int stint = 0;
            int tyreAge = 0;
            for (int lap = 1; lap <= laps; lap++) {
                Optional<Integer> pitThisLap = pitLaps.contains(lap) ? Optional.of(lap) : Optional.empty();
                if (pitThisLap.isPresent()) {
                    stint++;
                    tyreAge = 0;
                }
                Compound c = plan.get(stint);
                double fuel = (laps - lap) * 0.035;
                Double lapTime = basePaceSeconds + c.paceOffsetSeconds + c.wearPerLapSeconds * wearFactor * tyreAge
                        + fuel + rnd.nextDouble() * 0.3 + (pitThisLap.isPresent() ? PIT_LOSS_SECONDS : 0);
                lapTimes.add(lapTime);
                tyreAge++;
            }
            double raceTime = lapTimes.stream().mapToDouble(Double::doubleValue).sum();

            String key = stops + "-stop " + plan.stream().map(c -> c.name().substring(0, 1)).reduce("", String::concat);
            raceTimesByStrategy.computeIfAbsent(key, k -> new ArrayList<>()).add(raceTime);
        }

        String best = null;
        double bestMedian = Double.MAX_VALUE;
        for (var e : raceTimesByStrategy.entrySet()) {
            List<Double> times = new ArrayList<>(e.getValue());
            Collections.sort(times);
            double median = times.get(times.size() / 2);
            if (median < bestMedian || (median == bestMedian && e.getKey().compareTo(best) < 0)) {
                bestMedian = median;
                best = e.getKey();
            }
        }
        return new Recommendation(car, best, bestMedian);
    }
}
