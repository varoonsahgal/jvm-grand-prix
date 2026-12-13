package dev.pitwall.crew;

import dev.pitwall.util.Args;

import java.util.ArrayList;
import java.util.concurrent.locks.LockSupport;

/**
 * A pit wall with eight helper threads. Seven of them mostly wait. One of them is burning a CPU core flat out.
 * Your job: find out which one, and which line of code, without reading the source first.
 */
final class CpuSpike {

    static volatile boolean running = true;
    static volatile double blanketTemp = 20;

    static void run(Args args) throws Exception {
        var threads = new ArrayList<Thread>();
        String[] names = {"radio-relay", "weather-feed", "timing-sync", "fuel-calc", "tyre-blanket-heater",
                          "camera-uplink", "steward-inbox", "garage-door"};
        for (String name : names) {
            Runnable work = name.equals("tyre-blanket-heater") ? CpuSpike::heatBlankets : CpuSpike::idle;
            var t = Thread.ofPlatform().name(name).daemon().start(work);
            threads.add(t);
        }
        System.out.printf("🔥 One of the crew is burning a CPU core. Find them: jcmd %d Thread.print%n", ProcessHandle.current().pid());
        System.out.println("   Running for 2 minutes (Ctrl+C to stop sooner).");
        Thread.sleep(args.longOpt("seconds", 120) * 1000);
        running = false;
    }

    static void idle() {
        while (running) LockSupport.parkNanos(50_000_000);
    }

    /** Keeps the tyre blankets at 80 °C. Blankets warm up over minutes, so checking 20 times a second is plenty. */
    static void heatBlankets() {
        while (running) {
            double target = 80;
            blanketTemp += (target - blanketTemp) * 0.05;
            LockSupport.parkNanos(50_000_000);
        }
    }
}
