package dev.pitwall.strategy;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The int strategy ids from Lap 6 must name strategies exactly the way the old String keys did. */
class StrategyIdTest {

    @Test
    void anIdDescribesItselfTheOldWay() {
        // 2 stops: SOFT, MEDIUM, HARD
        assertEquals("2-stop SMH", StrategyEngine.describe(StrategyEngine.encode(2, new int[] {0, 1, 2, 0})));
        // 1 stop: HARD, HARD
        assertEquals("1-stop HH", StrategyEngine.describe(StrategyEngine.encode(1, new int[] {2, 2, 0, 0})));
    }

    @Test
    void everyPlanHasItsOwnId() {
        var seen = new java.util.HashSet<Integer>();
        int[] plan = new int[4];
        for (int stops = 1; stops <= 3; stops++) {
            int plans = (int) Math.pow(3, stops + 1);
            for (int p = 0; p < plans; p++) {
                int x = p;
                for (int s = stops; s >= 0; s--) { plan[s] = x % 3; x /= 3; }
                seen.add(StrategyEngine.encode(stops, plan));
            }
        }
        assertEquals(9 + 27 + 81, seen.size());
    }
}
