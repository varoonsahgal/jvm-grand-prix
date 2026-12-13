---
title: The Pit Board
eyebrow: Keep it open
summary: Every command, flag and JFR view from the course on one page, grouped by the question you're asking, with the lap where you used it.
---

A pit board tells the driver only what they need, in the fewest words. This one lists every command and flag the course used, grouped by the question you're asking. `<pid>` is the process id from `jcmd` with no arguments, or from PitWall's banner.

## Which JVM is this, and what did it decide?

| Command | What it tells you | Lap |
|---|---|---|
| `jcmd` | Every JVM you can attach to, with its pid and main class | 1 |
| `jcmd <pid> VM.version` | The exact JDK build | 1 |
| `jcmd <pid> VM.command_line` | The flags it was started with | 1 |
| `jcmd <pid> VM.flags` | Every flag that isn't at its default, including the ones ergonomics chose | 1 |
| `java -XX:+PrintFlagsFinal -version` | Every flag's final value; `grep -wE 'UseG1GC\|MaxHeapSize'` for the ones you want | 1, 10 |
| `java -XshowSettings:system -version` | What the JVM detected in a container: CPU quota and memory limit (Linux) | 10 |
| `java -XshowSettings:vm -version` | The maximum heap it would choose | 10 |

## Where does the memory go?

| Command or flag | Use it for | Lap |
|---|---|---|
| `jcmd <pid> GC.heap_info` | Heap size, use and regions right now | 1 |
| `jcmd <pid> GC.class_histogram \| head -14` | Which classes have the most instances and bytes; take two and compare | 1, 5 |
| `-XX:NativeMemoryTracking=summary`, then `jcmd <pid> VM.native_memory summary` | Everything the JVM allocates, heap or not | 1 |
| `-XX:+UnlockDiagnosticVMOptions -XX:+PrintNMTStatistics` | The NMT summary when the JVM exits (for images without `jcmd`) | 10 |
| `-XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=app.hprof` | A heap dump at the moment of an `OutOfMemoryError` | 5 |
| `-XX:+ExitOnOutOfMemoryError` | Exit with code 3 on the first `OutOfMemoryError`, so the orchestrator restarts the service | 10 |
| `-XX:+UseCompactObjectHeaders` | 8-byte object headers instead of 12 (a product flag in JDK 25, on by default in JDK 27) | 1 |
| `-Xss256k`, `-Xss8m` | Each platform thread's stack size | 1 |

## Where does the time go?

| Command | Use it for | Lap |
|---|---|---|
| `java -XX:StartFlightRecording=filename=rec.jfr,settings=profile -jar app.jar` | Record a whole run with JFR's profiling settings (about 2% overhead) | 2 |
| `java -XX:StartFlightRecording=maxage=1h -jar app.jar` | Keep the last hour in a rolling recording (the `default` settings are meant for production) | Wrap-up |
| `jcmd <pid> JFR.dump filename=now.jfr` | Save what a running recording holds | Wrap-up |
| `jcmd <pid> JFR.start duration=5s filename=rec.jfr settings=profile` | Record a JVM that's already running | 8 |
| `jfr summary rec.jfr` | Which events a recording holds, and how many | 2 |
| `jfr view --width 140 <view> rec.jfr` | One of the views below; `--width` stops long method names from being cut | 2 |
| `asprof -d 10 -f flame.html <pid>` | A CPU flame graph of a running JVM, from async-profiler (macOS and Linux) | 2 |
| `java -agentpath:<async-profiler>/lib/libasyncProfiler.dylib=start,event=cpu,file=flame.html -jar app.jar` | A CPU flame graph of a whole run (`.so` on Linux; `event=alloc` for allocation) | 2, 6 |

### JFR views worth knowing

| View | Answers | Lap |
|---|---|---|
| `hot-methods` | Which methods were on the CPU most often | 2, 8, 11 |
| `allocation-by-site` | Which methods allocate the most | 6, 11 |
| `allocation-by-class` | Which classes are allocated the most | 2, 6 |
| `gc` | Every collection: heap before and after, pause | 6 |
| `gc-pauses` | Pause count, total and percentiles | 4, 11 |
| `contention-by-site` | Where threads waited for a monitor | 8, 11 |
| `pinned-threads` | Where virtual threads pinned their carrier | 8 |
| `deoptimizations-by-reason`, `deoptimizations-by-site` | Why and where the JIT threw compiled code away | 7 |
| `method-timing` | Calls and time for the methods named in `method-timing=` (JDK 25, JEP 520) | 2 |

> [!TIP] An empty view isn't proof
> Many events only record a wait longer than a threshold: 10 ms for monitor waits in `profile`, 20 ms in `default` and 20 ms for pinned virtual threads. Lower one on the command line: `-XX:StartFlightRecording:jdk.JavaMonitorEnter#threshold=1ms,filename=cont.jfr`.

## Benchmarks (JMH)

| Command | Use it for | Lap |
|---|---|---|
| `java -jar target/benchmarks.jar -l` | List the benchmarks | 3 |
| `java -jar target/benchmarks.jar ParseBench` | Run the benchmarks whose name matches | 3 |
| `... -prof gc` | Add bytes allocated per operation | 3 |
| `... -jvmArgsAppend -XX:-DoEscapeAnalysis` | Run the forked JVMs with an extra flag | 3 |

## Garbage collection

| Flag | Collector | Choose it when | Lap |
|---|---|---|---|
| `-XX:+UseSerialGC` | Serial: one thread, stops the application | Small heaps and one CPU; JDK 25's default under 2 CPUs or about 1.8 GB | 4, 10 |
| `-XX:+UseParallelGC` | Parallel: many threads, stops the application | Batch work, where total time matters more than pauses | 4 |
| `-XX:+UseG1GC` | G1: regions, mostly short pauses | The default for most services (and everywhere from JDK 27) | 4 |
| `-XX:+UseZGC` | ZGC: concurrent, sub-millisecond pauses | Large heaps and strict latency | 4 |
| `-XX:+UseShenandoahGC -XX:ShenandoahGCMode=generational` | Shenandoah, generational | Low pauses, where your JDK build includes it | 4 |

| Flag | Use it for | Lap |
|---|---|---|
| `-Xlog:gc:file=gc.log` | One line per collection: cause, heap before and after, pause | 4, 11 |
| `-XX:MaxGCPauseMillis=5` | G1's pause target (a goal, not a promise) | 4 |
| `-Xmx768m`, `-Xms768m` | Maximum and initial heap | 4 |
| `-XX:MaxRAMPercentage=75` | Maximum heap as a share of the machine's or container's memory | 10 |

## The JIT

| Flag | Use it for | Lap |
|---|---|---|
| `-XX:+PrintCompilation` | One line per compilation: tier, OSR (`%`), deoptimisations ("made not entrant") | 7 |
| `-XX:+UnlockDiagnosticVMOptions -XX:+PrintInlining` | Why each call was or wasn't inlined | 7 |
| `-XX:TieredStopAtLevel=1` | C1 only: faster warm-up, slower peak | 7, 11 |
| `-Xint` | The interpreter only: what the JIT is worth | 7 |
| `jcmd <pid> Compiler.codecache` | How full the code cache is | JIT briefing |

## Threads

| Command | Use it for | Lap |
|---|---|---|
| `jcmd <pid> Thread.print` | A thread dump: every thread's state, stack, locks and `cpu=` time, plus the JVM's deadlock report | 8 |
| `jcmd <pid> Thread.print > dump1.txt`, again after 5 s | Two dumps: a thread whose `cpu=` grew by 5 s is the busy one | 8 |
| `Executors.newVirtualThreadPerTaskExecutor()` | Work that mostly waits | 8, 11 |
| `LongAdder` | A counter that many threads update | 8 |

## Startup and AOT caches (JDK 25)

| Command | Use it for | Lap |
|---|---|---|
| `java -Djarmode=tools -jar app.jar extract --destination target/app` | Unpack a Spring Boot fat jar into a class path the AOT cache can use | 9 |
| `java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar target/app/app.jar` | Train and create a cache in one step (add real requests to cover them too) | 9 |
| `java -XX:AOTCache=app.aot -jar target/app/app.jar` | Start with the cache | 9 |
| `-XX:AOTMode=on` | Fail to start if the cache can't be used, for smoke tests | 9 |
| `-Xlog:aot`, `-Xlog:class+load:file=classload.txt` | What the cache did, and where every class came from | 9 |

## Containers

| Command or setting | Use it for | Lap |
|---|---|---|
| `docker run --cpus=1 --memory=512m ...` | The same limits as `limits: {cpu: 1, memory: 512Mi}` in Kubernetes | 10 |
| `--memory-swap=` the same as `--memory` | No swap, as on most Kubernetes nodes | 10 |
| `docker inspect <name> --format '{{.State.OOMKilled}}'` | Was it the kernel's OOM killer? | 10 |
| `docker stats --no-stream` | The container's memory use against its limit | 10 |
| `docker exec <name> grep -E 'VmRSS\|Threads' /proc/1/status` | The JVM's resident memory and thread count inside the container | 10 |
| `MALLOC_ARENA_MAX=2` | Cap glibc's malloc arenas when there are many platform threads | 10 |
| `JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"` | Flags that every JVM in the image picks up | 10 |

## What the message means

| You see | It means | First move |
|---|---|---|
| `OutOfMemoryError: Java heap space` | The live data doesn't fit in the heap | Is heap after GC climbing? Leak (Lap 5). Flat? A bigger heap |
| Exit code 137, `OOMKilled=true` | The kernel killed the process for exceeding its limit | Compare RSS with NMT, and look outside the heap (Lap 10) |
| Exit code 3, "Terminating due to java.lang.OutOfMemoryError" | `-XX:+ExitOnOutOfMemoryError` did its job | As for heap space |
| `StackOverflowError` | Recursion deeper than the thread's stack | A loop instead of recursion, or `-Xss` (Lap 1) |
| "Found one Java-level deadlock" | Two threads each hold a lock the other wants | One global lock order (Lap 8) |
| `Pause Full (System.gc())` in a GC log | The code asked for a full collection | Delete the call (Lap 11) |
| "made not entrant" in `PrintCompilation` | The JIT threw compiled code away | `deoptimizations-by-site` (Lap 7) |
| "Unable to use AOT cache" or "size has changed" | The cache doesn't match the JDK, class path or collector | Train where you run (Laps 9, 10) |
| "Ignoring option MaxRAM; support was removed in 27.0" | JDK 27 removed `-XX:MaxRAM` | Use `MaxRAMPercentage` and real container limits (Lap 10) |
