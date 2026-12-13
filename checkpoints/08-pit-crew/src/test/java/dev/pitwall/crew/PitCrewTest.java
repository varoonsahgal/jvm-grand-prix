package dev.pitwall.crew;

import dev.pitwall.util.Args;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

/** The pit crew's two concurrency fixes from Lap 8, kept honest by tests. */
class PitCrewTest {

    @Test
    void bothCrewsFinishTheirPitStops() {
        WheelGunDeadlock.stops = 0;
        assertTimeoutPreemptively(Duration.ofSeconds(20),
                () -> WheelGunDeadlock.run(Args.parse(new String[0], 0)));
        assertEquals(2_000_000, WheelGunDeadlock.stops);
    }

    @Test
    void theCounterCountsEveryCrossing() throws Exception {
        var counter = new Contention.SectorCounter();
        var threads = new Thread[8];
        for (int i = 0; i < threads.length; i++) {
            threads[i] = Thread.ofPlatform().start(() -> {
                for (int n = 0; n < 100_000; n++) counter.cross();
            });
        }
        for (Thread t : threads) t.join();
        assertEquals(800_000, counter.total());
    }
}
