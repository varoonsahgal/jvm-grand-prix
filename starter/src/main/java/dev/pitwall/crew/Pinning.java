package dev.pitwall.crew;

import dev.pitwall.util.Args;

import java.time.Duration;
import java.util.concurrent.Executors;

/**
 * 1,000 virtual threads each log a radio message. The logger guards its file with {@code synchronized} and
 * waits 10 ms for the disk while holding the lock... once per car, so the locks don't contend.
 * On some JDKs that blocks the carrier thread; on others it doesn't. Which one are you on?
 */
final class Pinning {

    static final class CarLog {
        private int lines;

        synchronized void write(String msg) throws InterruptedException {
            Thread.sleep(Duration.ofMillis(10)); // waiting for the disk, while holding this car's lock
            lines++;
        }
    }

    static void run(Args args) throws Exception {
        int messages = args.intOpt("messages", 1_000);
        var logs = new CarLog[messages];
        for (int i = 0; i < logs.length; i++) logs[i] = new CarLog();
        long t0 = System.nanoTime();
        try (var exec = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < messages; i++) {
                final var log = logs[i];
                exec.submit(() -> {
                    log.write("box box");
                    return null;
                });
            }
        }
        long ms = (System.nanoTime() - t0) / 1_000_000;
        System.out.printf("📝 %,d messages logged by virtual threads in %,d ms (%d carrier threads available)%n",
                messages, ms, Runtime.getRuntime().availableProcessors());
    }
}
