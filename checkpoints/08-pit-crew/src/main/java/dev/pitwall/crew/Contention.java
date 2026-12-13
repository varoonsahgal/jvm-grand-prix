package dev.pitwall.crew;

import dev.pitwall.util.Args;

import java.util.ArrayList;
import java.util.concurrent.atomic.LongAdder;

/**
 * Eight timing loops all count sector crossings into one shared counter. The counter is correct,
 * and now it's fast too.
 */
final class Contention {

    /** Each thread adds to its own cell; only total() adds the cells up. No lock, no fight over one cache line. */
    static final class SectorCounter {
        private final LongAdder crossings = new LongAdder();

        void cross() {
            crossings.increment();
        }

        long total() {
            return crossings.sum();
        }
    }

    static void run(Args args) throws Exception {
        int threads = args.intOpt("threads", 8);
        int perThread = args.intOpt("crossings", 5_000_000);
        var counter = new SectorCounter();
        var workers = new ArrayList<Thread>();
        long t0 = System.nanoTime();
        for (int i = 0; i < threads; i++) {
            workers.add(Thread.ofPlatform().name("timing-loop-" + i).start(() -> {
                for (int n = 0; n < perThread; n++) counter.cross();
            }));
        }
        for (Thread t : workers) t.join();
        long ms = (System.nanoTime() - t0) / 1_000_000;
        System.out.printf("⏱  %,d sector crossings counted by %d threads in %,d ms%n", counter.total(), threads, ms);
    }
}
