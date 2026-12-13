package dev.pitwall.timing;

import dev.pitwall.telemetry.TelemetrySample;

import java.util.HashMap;
import java.util.Map;

/** Works out every lap time from the raw samples: a lap runs from its first sample to the next lap's first sample. */
public final class LapTimer {

    /** First and last timestamp seen for one car on one lap, plus its top speed. */
    static final class LapWindow {
        final int car;
        final int lap;
        long first = Long.MAX_VALUE;
        long last = Long.MIN_VALUE;
        double vmax;

        LapWindow(int car, int lap) {
            this.car = car;
            this.lap = lap;
        }
    }

    private final Map<Integer, LapWindow> windows = new HashMap<>();
    /** Samples arrive lap by lap, so the window we need is almost always the one we used last. */
    private LapWindow current;

    static int key(int car, int lap) {
        return car * 100_000 + lap;
    }

    public void record(TelemetrySample s) {
        LapWindow w = current;
        if (w == null || w.car != s.car() || w.lap != s.lap()) {
            w = windows.computeIfAbsent(key(s.car(), s.lap()), k -> new LapWindow(s.car(), s.lap()));
            current = w;
        }
        w.first = Math.min(w.first, s.t());
        w.last = Math.max(w.last, s.t());
        w.vmax = Math.max(w.vmax, s.speed());
    }

    public Leaderboard leaderboard() {
        var board = new Leaderboard();
        for (LapWindow w : windows.values()) {
            // the lap ends where the next one starts; the final lap ends at its last sample
            LapWindow next = windows.get(key(w.car, w.lap + 1));
            long end = next != null ? next.first : w.last;
            board.add(new LapTime(w.car, w.lap, end - w.first, w.vmax));
        }
        return board;
    }

    public int laps() {
        return windows.size();
    }
}
