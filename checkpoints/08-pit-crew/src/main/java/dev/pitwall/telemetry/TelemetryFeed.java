package dev.pitwall.telemetry;

import java.util.ArrayList;
import java.util.List;
import java.util.SplittableRandom;

/**
 * A deterministic, made-up telemetry feed: the same seed always produces the same race.
 * Each car has its own pace; every lap is {@code samplesPerLap} readings spread over three sectors.
 */
public final class TelemetryFeed {

    public static final int[] CAR_NUMBERS = {
        1, 4, 5, 7, 10, 11, 12, 14, 16, 18, 22, 23, 27, 30, 31, 41, 44, 55, 63, 81,
    };

    private final int cars;
    private final int laps;
    private final int samplesPerLap;
    private final long seed;

    public TelemetryFeed(int cars, int laps, int samplesPerLap, long seed) {
        if (cars > CAR_NUMBERS.length) throw new IllegalArgumentException("The grid has " + CAR_NUMBERS.length + " cars");
        this.cars = cars;
        this.laps = laps;
        this.samplesPerLap = samplesPerLap;
        this.seed = seed;
    }

    /** Base lap time for a car, in nanoseconds: between 90.0 s and 92.0 s. */
    public static long basePaceNanos(int carIndex) {
        return 90_000_000_000L + (carIndex * 7_919L % 20) * 100_000_000L;
    }

    /** Every sample of the race as a CSV-ish line, the way the cars send it over the radio. */
    public List<String> lines() {
        var out = new ArrayList<String>(cars * laps * samplesPerLap);
        var sb = new StringBuilder(160);
        forEachSample(s -> out.add(format(s, sb)));
        return out;
    }

    /** One sample as the line the car sends over the radio. */
    public static String format(TelemetrySample s, StringBuilder sb) {
        sb.setLength(0);
        sb.append("car=").append(s.car())
          .append(";lap=").append(s.lap())
          .append(";sector=").append(s.sector())
          .append(";t=").append(s.t())
          .append(";speed=").append(round1(s.speed()))
          .append(";rpm=").append(s.rpm())
          .append(";throttle=").append(round2(s.throttle()))
          .append(";brake=").append(round2(s.brake()))
          .append(";tyres=").append(round1(s.tyreFL())).append('/').append(round1(s.tyreFR()))
          .append('/').append(round1(s.tyreRL())).append('/').append(round1(s.tyreRR()));
        return sb.toString();
    }

    public interface SampleSink {
        void accept(TelemetrySample sample);
    }

    /** Streams every sample of the race, car by car, lap by lap, without keeping any of them. */
    public void forEachSample(SampleSink sink) {
        for (int c = 0; c < cars; c++) {
            var rnd = new SplittableRandom(seed * 31 + c);
            int car = CAR_NUMBERS[c];
            long t = 0;
            long pace = basePaceNanos(c);
            for (int lap = 1; lap <= laps; lap++) {
                // tyres wear: each lap is a little slower, plus some noise
                long lapNanos = pace + lap * 25_000_000L + rnd.nextLong(400_000_000L);
                long step = lapNanos / samplesPerLap;
                for (int i = 0; i < samplesPerLap; i++) {
                    int sector = 1 + (i * 3) / samplesPerLap;
                    double speed = 120 + (200 + c % 7 * 2) * Math.abs(Math.sin((i + c) * 0.07)) + rnd.nextDouble(4);
                    int rpm = 9_000 + (int) (speed * 10);
                    double throttle = Math.min(1, speed / 320);
                    double brake = speed < 160 ? 0.8 : 0.0;
                    double tyre = 85 + lap * 0.3 + rnd.nextDouble(6);
                    sink.accept(new TelemetrySample(car, lap, sector, t, speed, rpm, throttle, brake,
                            tyre, tyre + 0.7, tyre + 2.1, tyre + 1.4));
                    t += step;
                }
                // the last sample of a lap is stamped at the finish line
                t += lapNanos - step * samplesPerLap;
            }
        }
    }

    public int size() {
        return cars * laps * samplesPerLap;
    }

    static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    static double round2(double v) {
        return Math.round(v * 100) / 100.0;
    }
}
