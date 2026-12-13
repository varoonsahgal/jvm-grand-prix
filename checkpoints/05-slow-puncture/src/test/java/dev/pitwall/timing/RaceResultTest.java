package dev.pitwall.timing;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.telemetry.TelemetryParser;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Parc fermé: whatever you change to make PitWall faster, the race result must not change.
 * These numbers come from the original, slow-but-correct code.
 */
class RaceResultTest {

    static Leaderboard race() {
        var parser = new TelemetryParser();
        var timer = new LapTimer();
        for (String line : new TelemetryFeed(4, 5, 60, 2026).lines()) timer.record(parser.parse(line));
        return timer.leaderboard();
    }

    @Test
    void everyLapIsTimed() {
        var standings = race().standings();
        assertEquals(4, standings.size());
        standings.forEach(e -> assertEquals(5, e.laps()));
    }

    @Test
    void theResultIsUnchanged() {
        assertEquals(EXPECTED_CHECKSUM, race().checksum());
    }

    static final long EXPECTED_CHECKSUM = 0xd67140fddb21292eL;
}
