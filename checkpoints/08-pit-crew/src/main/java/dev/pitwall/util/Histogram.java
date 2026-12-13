package dev.pitwall.util;

import java.util.Arrays;

/** Records latencies in nanoseconds and reports percentiles. Preallocated, so recording never allocates. */
public final class Histogram {
    private final long[] values;
    private int size;

    public Histogram(int capacity) {
        this.values = new long[capacity];
    }

    public void record(long nanos) {
        if (size < values.length) values[size++] = nanos;
    }

    public int count() {
        return size;
    }

    public double percentileMs(double p) {
        if (size == 0) return 0;
        var sorted = Arrays.copyOf(values, size);
        Arrays.sort(sorted);
        int idx = (int) Math.ceil(p / 100.0 * size) - 1;
        return sorted[Math.max(0, Math.min(size - 1, idx))] / 1_000_000.0;
    }

    public double maxMs() {
        long max = 0;
        for (int i = 0; i < size; i++) max = Math.max(max, values[i]);
        return max / 1_000_000.0;
    }
}
