package dev.pitwall.crew;

import dev.pitwall.util.Args;

import java.time.Duration;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Before the race, the pit wall radio-checks every sensor on every car: 10,000 checks, each one waiting
 * 20 ms for a reply. The waiting is the whole job; the CPU is idle.
 */
final class TeamRadio {

    static void run(Args args) throws Exception {
        int checks = args.intOpt("checks", 10_000);
        int pool = args.intOpt("pool", 100);
        boolean virtual = !args.flag("platform"); // virtual threads by default since Lap 8

        long t0 = System.nanoTime();
        try (ExecutorService radio = virtual
                ? Executors.newVirtualThreadPerTaskExecutor()
                : Executors.newFixedThreadPool(pool)) {
            var replies = new ArrayList<Future<Integer>>(checks);
            for (int i = 0; i < checks; i++) {
                final int sensor = i;
                replies.add(radio.submit(() -> radioCheck(sensor)));
            }
            long ok = 0;
            for (var r : replies) ok += r.get();
            long ms = (System.nanoTime() - t0) / 1_000_000;
            System.out.printf("📻 %,d radio checks answered (%,d OK) in %,d ms using %s%n",
                    checks, ok, ms, virtual ? "virtual threads" : "a pool of " + pool + " platform threads");
        }
    }

    /** Pretend network call: send, then wait 20 ms for the sensor to answer. */
    static int radioCheck(int sensor) throws InterruptedException {
        Thread.sleep(Duration.ofMillis(20));
        return sensor % 97 == 0 ? 0 : 1;
    }
}
