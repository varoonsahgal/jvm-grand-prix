import java.time.Duration;
import java.util.concurrent.Executors;

/**
 * Lap 8 · Pinning, then and now. A single-file program, so you can run it on any JDK 21+ without building:
 *
 *   java extras/PinningCheck.java
 *
 * 1,000 virtual threads each write one radio message to their own car's log. The log is guarded by
 * synchronized, and the write waits 10 ms for the disk while holding the lock. The locks never contend.
 */
public class PinningCheck {

    static final class CarLog {
        private int lines;

        synchronized void write(String msg) throws InterruptedException {
            Thread.sleep(Duration.ofMillis(10)); // waiting for the disk, inside synchronized
            lines++;
        }
    }

    public static void main(String[] args) throws Exception {
        int messages = args.length > 0 ? Integer.parseInt(args[0]) : 1_000;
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
        System.out.printf("JDK %s: %,d messages logged by virtual threads in %,d ms (%d carrier threads)%n",
                Runtime.version().feature(), messages, ms, Runtime.getRuntime().availableProcessors());
    }
}
