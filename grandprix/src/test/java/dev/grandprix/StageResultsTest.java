package dev.grandprix;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Parc fermé for every stage. These are the results of the original, slow code: if a test fails after your
 * change, that stage now gives a different answer, and you're disqualified.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class StageResultsTest {

    static List<String> radio;

    @BeforeAll
    static void feed() {
        radio = new TelemetryFeed(20, 40, 400, 2026).lines();
    }

    @Test @Order(1)
    void ingest() {
        assertEquals(3690366242L, Ingest.run(radio));
    }

    @Test @Order(2)
    void liveTiming() throws Exception {
        assertEquals(8577400103965184008L, LiveTiming.run(Ingest.lastSamples));
    }

    @Test @Order(3)
    void strategy() {
        assertEquals(-5882255799205365726L, Strategy.run(20, 20_000));
    }

    @Test @Order(4)
    void archive() {
        assertEquals(-3737565804575729599L, Archive.run(Ingest.lastSamples));
    }

    @Test @Order(5)
    void teamRadio() throws Exception {
        assertEquals(3692L, TeamRadio.run(4_000));
    }

    @Test @Order(6)
    void raceReport() {
        assertEquals(-46060860L, RaceReport.run(LiveTiming.lastStandings));
    }
}
