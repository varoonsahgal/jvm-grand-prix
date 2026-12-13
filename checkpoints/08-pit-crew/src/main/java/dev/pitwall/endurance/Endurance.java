package dev.pitwall.endurance;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.telemetry.TelemetrySample;
import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;
import dev.pitwall.util.GcStats;
import dev.pitwall.util.Histogram;

import java.util.ArrayDeque;

/**
 * Lap 4 · Pit Stop Strategy. A long stint with a big, steady live set (the last five million samples, kept for
 * the strategists) and lots of short-lived garbage (every sample is also formatted as a radio line for the
 * archive feed). Samples live long enough to be promoted, then die: exactly the kind of work that separates
 * one garbage collector from another. Every batch of 10,000 samples is timed.
 */
public final class Endurance {

    static final int BATCH = 10_000;
    static final int WARMUP_BATCHES = 50;

    public static void run(Args args) {
        Banner.session("endurance");
        long total = args.longOpt("samples", 40_000_000);
        int window = args.intOpt("window", 5_000_000);

        int cars = TelemetryFeed.CAR_NUMBERS.length;
        @SuppressWarnings("unchecked")
        ArrayDeque<TelemetrySample>[] recent = new ArrayDeque[100];
        for (int car : TelemetryFeed.CAR_NUMBERS) recent[car] = new ArrayDeque<>();
        int perCar = window / cars;

        var latencies = new Histogram((int) (total / BATCH) + 1);
        var gc0 = GcStats.now();
        long t0 = System.nanoTime();
        long[] done = {0};
        long[] batchStart = {System.nanoTime()};
        long[] archived = {0};
        var sb = new StringBuilder(160);

        int laps = (int) Math.max(1, total / (cars * 250L));
        new TelemetryFeed(cars, laps, 250, 42).forEachSample(s -> {
            if (done[0] >= total) return;
            // the strategists keep a rolling window of recent samples per car: this is the live set
            var q = recent[s.car()];
            q.addLast(s);
            if (q.size() > perCar) q.removeFirst();
            // the archive feed wants every sample as a radio line: short-lived garbage
            String line = TelemetryFeed.format(s, sb);
            archived[0] += line.length();

            if (++done[0] % BATCH == 0) {
                long now = System.nanoTime();
                // the first 50 batches are the formation lap: class loading and JIT warm-up, not GC
                if (done[0] > WARMUP_BATCHES * BATCH) latencies.record(now - batchStart[0]);
                batchStart[0] = now;
            }
        });

        long wall = System.nanoTime() - t0;
        var gc = GcStats.now().since(gc0);
        double wallMs = wall / 1e6;
        double gcShare = 100.0 * gc.millis() / wallMs;
        System.out.printf("🏎️  %,d samples · live window %,d · archived %,d MB of radio lines%n",
                done[0], window, archived[0] / (1024 * 1024));
        System.out.printf("⏱  wall %,.0f ms · %,.0f samples/s%n", wallMs, done[0] / (wall / 1e9));
        System.out.printf("🛞 GC pauses %,d · total pause %,d ms · GC throughput %.1f%%%n", gc.count(), gc.millis(), 100 - gcShare);
        System.out.printf("📊 batch latency after the formation lap (10,000 samples): p50 %.2f ms · p99 %.2f ms · p99.9 %.2f ms · max %.2f ms%n",
                latencies.percentileMs(50), latencies.percentileMs(99), latencies.percentileMs(99.9), latencies.maxMs());
    }
}
