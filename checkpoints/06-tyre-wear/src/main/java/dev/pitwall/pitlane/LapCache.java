package dev.pitwall.pitlane;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

/** Remembers lap stats so nobody has to work them out twice. */
public final class LapCache {

    private final Map<LapKey, LapStats> cache = new HashMap<>();

    public synchronized LapStats get(LapKey key, Function<LapKey, LapStats> compute) {
        return cache.computeIfAbsent(key, compute);
    }

    public synchronized int size() {
        return cache.size();
    }
}
