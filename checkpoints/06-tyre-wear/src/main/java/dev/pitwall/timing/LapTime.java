package dev.pitwall.timing;

/** One completed lap. */
public record LapTime(int car, int lap, long nanos, double vmax) {

    public static String format(long nanos) {
        long ms = Math.round(nanos / 1_000_000.0);
        long h = ms / 3_600_000;
        long m = ms / 60_000 % 60;
        long s = ms / 1_000 % 60;
        long frac = ms % 1_000;
        return h > 0 ? String.format("%d:%02d:%02d.%03d", h, m, s, frac) : String.format("%d:%02d.%03d", m, s, frac);
    }
}
