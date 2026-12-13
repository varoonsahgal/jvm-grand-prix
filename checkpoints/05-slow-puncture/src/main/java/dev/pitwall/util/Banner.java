package dev.pitwall.util;

import java.lang.management.ManagementFactory;
import java.util.stream.Collectors;

/** The first line every session prints: which JVM is really on track. */
public final class Banner {

    public static void logo() {
        System.out.println("""
             ___ _ _ __      __    _ _
            | _ (_) |\\ \\    / /_ _| | |   Team HotSpot
            |  _/ |  _\\ \\/\\/ / _` | | |   race telemetry
            |_| |_|\\__|\\_/\\_/\\__,_|_|_|   ▚▚▚▚▚▚▚▚▚▚▚▚
            """);
    }

    public static void session(String name) {
        var rt = Runtime.getRuntime();
        var gcs = ManagementFactory.getGarbageCollectorMXBeans().stream()
                .map(b -> b.getName())
                .collect(Collectors.joining(" + "));
        System.out.printf("🏁 PitWall · %s · JDK %s · %s · max heap %,d MB · %d CPUs · pid %d%n",
                name, Runtime.version(), gcName(gcs), rt.maxMemory() / (1024 * 1024),
                rt.availableProcessors(), ProcessHandle.current().pid());
    }

    /** Turn the collector MXBean names into the name of the GC you'd pass on the command line. */
    static String gcName(String beans) {
        if (beans.contains("G1")) return "G1 GC";
        if (beans.contains("ZGC")) return "ZGC";
        if (beans.contains("Shenandoah")) return "Shenandoah GC";
        if (beans.contains("PS ") || beans.contains("Parallel")) return "Parallel GC";
        if (beans.contains("Copy") || beans.contains("MarkSweepCompact")) return "Serial GC";
        if (beans.contains("Epsilon") || beans.isEmpty()) return "Epsilon (no GC)";
        return beans;
    }
}
