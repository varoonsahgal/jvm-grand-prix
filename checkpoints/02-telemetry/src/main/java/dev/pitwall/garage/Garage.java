package dev.pitwall.garage;

import dev.pitwall.telemetry.TelemetryFeed;
import dev.pitwall.telemetry.TelemetrySample;
import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;
import dev.pitwall.util.GcStats;

import java.io.IOException;
import java.lang.foreign.Arena;
import java.lang.foreign.MemorySegment;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;

/**
 * Lap 1 · The Engine Bay. Fills the heap with telemetry, sends a pit crew of threads to stand by, then idles
 * so you can look inside the running JVM with jcmd. Press Enter (or Ctrl+C) to stop.
 */
public final class Garage {

    /** Kept reachable on purpose, so the GC can't throw them away while you look. */
    static List<TelemetrySample> samples;
    static SectorSplit[] splits;
    static final List<MemorySegment> RING_BUFFERS = new ArrayList<>();

    public static void run(Args args) throws Exception {
        Banner.session("garage");
        int sampleCount = args.intOpt("samples", 1_000_000);
        int splitCount = args.intOpt("splits", 4_000_000);
        int crew = args.intOpt("crew", 200);
        boolean virtual = args.flag("virtual");
        int offHeapMb = args.intOpt("offheap", 0);
        long seconds = args.longOpt("seconds", 0); // 0 = idle until Enter

        // 1. the heap: big objects and small objects
        samples = new ArrayList<>(sampleCount);
        int perLap = 250;
        int laps = Math.max(1, sampleCount / (20 * perLap));
        new TelemetryFeed(20, laps, perLap, 7).forEachSample(s -> {
            if (samples.size() < sampleCount) samples.add(s);
        });
        splits = new SectorSplit[splitCount];
        for (int i = 0; i < splitCount; i++) splits[i] = new SectorSplit(TelemetryFeed.CAR_NUMBERS[i % 20], 28_000 + i % 4_000);
        System.gc(); // only so the numbers below are steady; never do this in production code
        System.out.printf("🧰 Heap: %,d telemetry samples + %,d sector splits loaded · %,d MB used after GC%n",
                samples.size(), splits.length, GcStats.usedHeapMb());

        // 2. the pit crew: threads that wait for the car to come in
        var release = new CountDownLatch(1);
        Runnable standBy = () -> {
            try {
                release.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        };
        var builder = virtual ? Thread.ofVirtual().name("crew-v-", 0) : Thread.ofPlatform().daemon().name("crew-", 0);
        var threads = new ArrayList<Thread>(crew);
        for (int i = 0; i < crew; i++) threads.add(builder.start(standBy));
        System.out.printf("🧑‍🔧 Pit crew: %,d %s threads standing by%n", crew, virtual ? "virtual" : "platform");

        // 3. off-heap: the radio ring buffers live outside the Java heap, so -Xmx doesn't limit them
        if (offHeapMb > 0) {
            for (int i = 0; i < offHeapMb; i++) {
                MemorySegment ring = Arena.global().allocate(1024 * 1024);
                ring.fill((byte) 1); // touch every page, so it really counts
                RING_BUFFERS.add(ring);
            }
            System.out.printf("📻 Off-heap: %,d MB of radio ring buffers (FFM memory segments)%n", offHeapMb);
        }

        long rssMb = rssMb();
        long xmxMb = Runtime.getRuntime().maxMemory() / (1024 * 1024);
        if (rssMb > 0) {
            System.out.printf("📏 Process RSS: %,d MB   (max heap is %,d MB)%n", rssMb, xmxMb);
        }
        System.out.printf("%n🔧 Engine idling. Look inside from another terminal:%n");
        System.out.printf("     jcmd %d VM.native_memory summary%n", ProcessHandle.current().pid());
        System.out.printf("     jcmd %d GC.class_histogram | head -8%n", ProcessHandle.current().pid());
        if (seconds > 0) {
            System.out.printf("   Stopping by itself in %d s.%n", seconds);
            Thread.sleep(seconds * 1000);
        } else {
            System.out.println("   Press Enter here to stop.");
            waitForEnter();
        }
        release.countDown();
        for (Thread t : threads) t.join();
        System.out.println("🏁 Garage closed.");
    }

    /** Resident set size from {@code ps}, which works on macOS and Linux. Returns -1 where it doesn't. */
    static long rssMb() {
        try {
            var p = new ProcessBuilder("ps", "-o", "rss=", "-p", Long.toString(ProcessHandle.current().pid()))
                    .redirectErrorStream(true).start();
            var out = new String(p.getInputStream().readAllBytes()).trim();
            p.waitFor();
            return Long.parseLong(out) / 1024;
        } catch (IOException | NumberFormatException | InterruptedException e) {
            return -1;
        }
    }

    static void waitForEnter() throws InterruptedException {
        try {
            if (System.in.read() >= 0) return;
        } catch (IOException ignored) {
            // no console: fall through and idle until killed
        }
        Thread.sleep(Long.MAX_VALUE);
    }
}
