package dev.pitwall.pitlane;

/** What the engineers want to know about a lap. Expensive to work out, so it's cached. */
public record LapStats(int car, int lap, double avgSpeed, double maxTyreTemp) {
}
