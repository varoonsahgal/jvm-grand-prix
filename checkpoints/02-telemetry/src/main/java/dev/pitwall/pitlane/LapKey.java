package dev.pitwall.pitlane;

/** Identifies one lap of one car, used as a cache key. */
public final class LapKey {
    final int car;
    final int lap;

    public LapKey(int car, int lap) {
        this.car = car;
        this.lap = lap;
    }

    @Override
    public String toString() {
        return "#" + car + " L" + lap;
    }
}
