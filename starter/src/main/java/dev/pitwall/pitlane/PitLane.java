package dev.pitwall.pitlane;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;
import dev.pitwall.util.GcStats;

import java.time.Duration;
import java.util.SplittableRandom;

/**
 * Lap 5 · Slow Puncture. The pit-lane service: engineers open a session on a car, watch a few laps, and close it.
 * It runs until you stop it (Ctrl+C) and reports every two seconds. Something in here is losing air.
 */
public final class PitLane {

    public static void run(Args args) throws InterruptedException {
        Banner.session("pitlane");
        int rate = args.intOpt("rate", 50);           // sessions per second
        long seconds = args.longOpt("seconds", 0);    // 0 = run until stopped
        var cache = new LapCache();
        var rnd = new SplittableRandom(5);
        long start = System.nanoTime();
        long nextReport = start + Duration.ofSeconds(2).toNanos();
        long sessions = 0;
        double sink = 0;
        int lap = 1;

        System.out.println("🛠  Pit lane open. Reports every 2 s; Ctrl+C to stop.");
        while (seconds == 0 || System.nanoTime() - start < Duration.ofSeconds(seconds).toNanos()) {
            for (int i = 0; i < rate / 10; i++) {
                int car = TelemetryFeed.CAR_NUMBERS[rnd.nextInt(TelemetryFeed.CAR_NUMBERS.length)];
                try (var session = new PitWallSession(car, cache)) {
                    sink += session.watch(lap, 20, rnd);
                }
                sessions++;
            }
            if (sessions % 500 == 0) {
                lap++;
                RaceControl.get().show(lap % 25 == 0 ? Flag.YELLOW : Flag.GREEN);
            }
            Thread.sleep(100);
            long now = System.nanoTime();
            if (now >= nextReport) {
                nextReport += Duration.ofSeconds(2).toNanos();
                long secs = (now - start) / 1_000_000_000L;
                System.out.printf("⏱  %02d:%02d  sessions %,7d · heap used %,4d MB · heap after last GC %,4d MB · GCs %,d%n",
                        secs / 60, secs % 60, sessions, GcStats.usedHeapMb(), GcStats.heapAfterLastGcMb(), GcStats.now().count());
            }
        }
        System.out.printf("🏁 Pit lane closed after %,d sessions (%.0f)%n", sessions, sink % 10);
    }
}
