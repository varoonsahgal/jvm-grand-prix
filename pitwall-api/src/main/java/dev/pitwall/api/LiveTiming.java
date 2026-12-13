package dev.pitwall.api;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.telemetry.TelemetryParser;
import dev.pitwall.timing.LapTimer;
import dev.pitwall.timing.Leaderboard;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/** Replays a race through PitWall's parser and lap timer. Each lap count is worked out once, then cached. */
@Service
public class LiveTiming {

    private final ConcurrentMap<Integer, List<Leaderboard.Entry>> byLaps = new ConcurrentHashMap<>();

    public List<Leaderboard.Entry> standingsAfter(int laps) {
        return byLaps.computeIfAbsent(laps, n -> {
            var parser = new TelemetryParser();
            var timer = new LapTimer();
            for (String line : new TelemetryFeed(20, n, 200, 2026).lines()) timer.record(parser.parse(line));
            return timer.leaderboard().standings();
        });
    }
}
