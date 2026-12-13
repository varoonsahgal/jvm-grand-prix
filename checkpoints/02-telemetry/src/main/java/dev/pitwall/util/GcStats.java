package dev.pitwall.util;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;

/**
 * A snapshot of how many collections ran and how long they took, from the GC MXBeans.
 * The difference of two snapshots tells you what one stint cost.
 */
public record GcStats(long count, long millis) {

    public static GcStats now() {
        long count = 0;
        long millis = 0;
        for (GarbageCollectorMXBean b : ManagementFactory.getGarbageCollectorMXBeans()) {
            // ZGC and Shenandoah also report "Cycles" beans whose time is concurrent work, not pauses.
            if (b.getName().endsWith("Cycles")) continue;
            count += Math.max(0, b.getCollectionCount());
            millis += Math.max(0, b.getCollectionTime());
        }
        return new GcStats(count, millis);
    }

    public GcStats since(GcStats before) {
        return new GcStats(count - before.count, millis - before.millis);
    }

    /**
     * How much heap was still in use right after the most recent collection, young or old. This is the number that
     * tells you about leaks: garbage comes and goes, but whatever survives every GC is what you're really keeping.
     */
    public static long heapAfterLastGcMb() {
        var heapPools = new java.util.HashSet<String>();
        for (var pool : ManagementFactory.getMemoryPoolMXBeans()) {
            if (pool.getType() == java.lang.management.MemoryType.HEAP) heapPools.add(pool.getName());
        }
        com.sun.management.GcInfo latest = null;
        for (GarbageCollectorMXBean b : ManagementFactory.getGarbageCollectorMXBeans()) {
            if (b instanceof com.sun.management.GarbageCollectorMXBean sun) {
                var info = sun.getLastGcInfo();
                if (info != null && (latest == null || info.getEndTime() > latest.getEndTime())) latest = info;
            }
        }
        if (latest == null) return 0;
        long used = 0;
        for (var e : latest.getMemoryUsageAfterGc().entrySet()) {
            if (heapPools.contains(e.getKey())) used += e.getValue().getUsed();
        }
        return used / (1024 * 1024);
    }

    public static long usedHeapMb() {
        var rt = Runtime.getRuntime();
        return (rt.totalMemory() - rt.freeMemory()) / (1024 * 1024);
    }
}
