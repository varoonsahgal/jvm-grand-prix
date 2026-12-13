package dev.pitwall.pitlane;

/**
 * Identifies one lap of one car, used as a cache key. A record gets equals() and hashCode() from its
 * components, so two keys for the same lap are the same key, and the cache finds what it already has.
 */
public record LapKey(int car, int lap) {

    @Override
    public String toString() {
        return "#" + car + " L" + lap;
    }
}
