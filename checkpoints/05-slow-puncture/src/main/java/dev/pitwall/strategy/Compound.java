package dev.pitwall.strategy;

/** Tyre compounds: softer is faster on a fresh set and wears out sooner. */
public enum Compound {
    SOFT(0.0, 0.12), MEDIUM(0.5, 0.07), HARD(0.9, 0.04);

    final double paceOffsetSeconds;
    final double wearPerLapSeconds;

    Compound(double paceOffsetSeconds, double wearPerLapSeconds) {
        this.paceOffsetSeconds = paceOffsetSeconds;
        this.wearPerLapSeconds = wearPerLapSeconds;
    }
}
