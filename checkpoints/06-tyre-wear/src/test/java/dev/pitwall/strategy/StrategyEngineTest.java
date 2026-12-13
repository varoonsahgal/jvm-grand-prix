package dev.pitwall.strategy;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The strategists trust these answers. A faster engine must give exactly the same ones. */
class StrategyEngineTest {

    @Test
    void recommendsTheSameStrategyAsAlways() {
        var rec = new StrategyEngine(60, 2_000).recommend(44, 90.5, 1_044);
        assertEquals(44, rec.car());
        assertEquals(EXPECTED_STRATEGY, rec.strategy());
        assertEquals(EXPECTED_MEDIAN, rec.medianSeconds());
    }

    static final String EXPECTED_STRATEGY = "1-stop HH";
    static final double EXPECTED_MEDIAN = 5625.2238075694895;
}
