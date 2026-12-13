package dev.pitwall.pitlane;

import org.junit.jupiter.api.Test;

import java.util.SplittableRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The two slow punctures from Lap 5, each pinned down by a test so they can't come back. */
class PitLaneLeakTest {

    @Test
    void aClosedSessionStopsListeningToRaceControl() {
        int before = RaceControl.get().listeners();
        try (var session = new PitWallSession(44, new LapCache())) {
            assertEquals(before + 1, RaceControl.get().listeners());
        }
        assertEquals(before, RaceControl.get().listeners());
    }

    @Test
    void theSameLapIsOnlyCachedOnce() {
        var cache = new LapCache();
        var rnd = new SplittableRandom(1);
        for (int i = 0; i < 10; i++) {
            try (var session = new PitWallSession(44, cache)) {
                session.watch(1, 20, rnd);
            }
        }
        assertEquals(20, cache.size());
    }

    @Test
    void equalKeysAreEqual() {
        assertEquals(new LapKey(44, 7), new LapKey(44, 7));
        assertEquals(new LapKey(44, 7).hashCode(), new LapKey(44, 7).hashCode());
    }
}
