package dev.pitwall.strategy;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.timing.LapTime;
import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;
import dev.pitwall.util.GcStats;

import java.lang.management.ManagementFactory;

/** Lap 6 · Tyre Wear. Runs the strategy simulator for the whole grid and reports what it cost in time and memory. */
public final class StrategyRun {

    public static void run(Args args) {
        Banner.session("strategy");
        int laps = args.intOpt("laps", 60);
        int sims = args.intOpt("sims", 40_000);
        int rounds = args.intOpt("rounds", 3);
        var engine = new StrategyEngine(laps, sims);
        var threadBean = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
        long me = Thread.currentThread().threadId();

        StrategyEngine.Recommendation[] recs = new StrategyEngine.Recommendation[TelemetryFeed.CAR_NUMBERS.length];
        for (int r = 1; r <= rounds; r++) {
            var gc0 = GcStats.now();
            long bytes0 = threadBean.getThreadAllocatedBytes(me);
            long t0 = System.nanoTime();
            for (int i = 0; i < recs.length; i++) {
                double pace = TelemetryFeed.basePaceNanos(i) / 1e9;
                recs[i] = engine.recommend(TelemetryFeed.CAR_NUMBERS[i], pace, 1_000 + i);
            }
            long ms = (System.nanoTime() - t0) / 1_000_000;
            long mb = (threadBean.getThreadAllocatedBytes(me) - bytes0) / (1024 * 1024);
            var gc = GcStats.now().since(gc0);
            System.out.printf("🧮 Round %d: %,d races simulated in %,5d ms · allocated %,6d MB · %,d GCs%n",
                    r, (long) sims * recs.length, ms, mb, gc.count());
        }

        System.out.println();
        System.out.println("🛞 Recommended strategies");
        long checksum = 17;
        for (int i = 0; i < recs.length; i++) {
            var rec = recs[i];
            checksum = checksum * 31 + rec.strategy().hashCode();
            checksum = checksum * 31 + Double.hashCode(rec.medianSeconds());
            if (i < 5) {
                System.out.printf("   #%-2d  %-12s  median race %s%n", rec.car(), rec.strategy(),
                        LapTime.format((long) (rec.medianSeconds() * 1e9)));
            }
        }
        System.out.printf("   … and %d more · checksum %016x%n", recs.length - 5, checksum);
    }
}
