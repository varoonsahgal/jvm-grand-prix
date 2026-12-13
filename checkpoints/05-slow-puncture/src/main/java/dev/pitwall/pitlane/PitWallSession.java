package dev.pitwall.pitlane;

import java.util.SplittableRandom;
import java.util.function.Consumer;

/**
 * One engineer's screen on the pit wall: it watches a car for a few laps, buffering its telemetry,
 * and reacts when race control changes the flag.
 */
public final class PitWallSession implements AutoCloseable {

    private final int car;
    private final double[] telemetry = new double[8_192]; // 64 KB of recent readings
    private final LapCache cache;
    private Flag lastFlag = Flag.GREEN;
    /** Kept so we can unsubscribe the same object later: every {@code this::onFlag} is a new one. */
    private final Consumer<Flag> flagListener = this::onFlag;

    public PitWallSession(int car, LapCache cache) {
        this.car = car;
        this.cache = cache;
        RaceControl.get().subscribe(flagListener);
    }

    void onFlag(Flag flag) {
        lastFlag = flag;
    }

    /** Watch a few laps and look up their stats. */
    public double watch(int fromLap, int laps, SplittableRandom rnd) {
        for (int i = 0; i < telemetry.length; i++) telemetry[i] = 250 + rnd.nextDouble(80);
        double sum = 0;
        for (int lap = fromLap; lap < fromLap + laps; lap++) {
            final int l = lap;
            LapStats stats = cache.get(new LapKey(car, lap), k -> compute(l));
            sum += stats.avgSpeed();
        }
        return lastFlag == Flag.RED ? 0 : sum;
    }

    private LapStats compute(int lap) {
        double s = 0;
        for (double v : telemetry) s += v;
        return new LapStats(car, lap, s / telemetry.length, 95 + lap * 0.3);
    }

    @Override
    public void close() {
        RaceControl.get().unsubscribe(flagListener);
    }
}
