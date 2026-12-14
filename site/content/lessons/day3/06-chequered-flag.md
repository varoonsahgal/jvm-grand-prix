---
title: "The Chequered Flag: Your Tuning Playbook"
short: Chequered Flag
number: "3.6"
day: 3
kind: handout
minutes: 20
summary: Three days on one page. What you made faster and by how much, a playbook that goes from a symptom to the first tool to the usual suspects, what to do with your own services on Monday, and what's coming in the next JDKs.
objectives:
  - Go from a performance symptom to the first tool to reach for, and the usual causes
  - Plan the first measurements to take on one of your own services
  - Name the JDK changes after 25 that will affect how you tune
---

The chequered flag is out. Three days ago, PitWall parsed telemetry with a regex that the JVM compiled three million times, leaked lap statistics through a key with no `equals`, boxed every number it touched and kept a pit crew waiting in a line of platform threads. You found every one of those problems with a measurement, before you read the code that caused it.

## The season's results

| Lap | What you measured | Before | After |
|---|---|---|---|
| 2 · Telemetry | Five race sessions | 3,713 ms | 1,093 ms |
| 5 · Slow Puncture | The pit lane's heap after GC | Climbing to `OutOfMemoryError` | About 1 MB, flat |
| 6 · Tyre Wear | Allocation per strategy round | 2,707 MB | 122 MB |
| 7 · Hot Laps | A lap of tyre arithmetic, cold to warm | 1.37 ms | 0.05 ms |
| 8 · Pit Crew | 10,000 radio checks | 2,337 ms | 50 ms |
| 8 · Pit Crew | Eight threads, one counter | 950 to 1,687 ms | 57 to 61 ms |
| 9 · Formation Lap | Spring Boot startup (process running for) | 0.94 to 1.07 s | 0.49 to 0.52 s |
| 10 · Parc Fermé | The same startup in a 1-CPU container | 2.82 to 3.04 s | 1.60 to 1.68 s |
| 11 · Grand Prix | The whole race | 11.010 s | 0.467 s |

Every "after" gave the same results as its "before", and where a session prints a checksum, the same checksum. The four rules from [Lights Out](lesson:lights-out) say to trust none of these numbers until you've run them more than once, and Lap 4 showed that "fastest" depends on which number you're asked about: throughput, pauses or memory.

In the Grand Prix, flags alone made the original race 1.2 times faster; the code, more than 20 times.

## The playbook

When something is slow, start from what you can see, not from what you suspect:

| What you see | Look first with | Usual suspects | Lap |
|---|---|---|---|
| Slow, and the CPU is busy | JFR `hot-methods`, a CPU flame graph | A regex or `split` per item, a scan inside a loop, `String.format` in a hot path | 2, 11 |
| Slow, and the CPU is idle | Arithmetic (work × wait ÷ threads), a thread dump | Waiting work on a small pool, a lock | 8, 11 |
| Lots of young collections | JFR `allocation-by-site`, an allocation flame graph | Boxing, collections that grow one element at a time, `+=` on a `String` | 6, 11 |
| Heap after GC climbs at every collection | The GC log, two class histograms, then a heap dump | A key without `equals` and `hashCode`, a listener that's never removed | 5 |
| Long or frequent pauses | The GC log, JFR `gc-pauses` | The wrong collector for the job, a heap that's too small, `System.gc()` | 4, 11 |
| One core at 100%, no progress | Two thread dumps, compared on `cpu=` | A busy loop | 8 |
| Stuck, with no CPU at all | `jcmd <pid> Thread.print` | A deadlock: two locks taken in different orders | 8 |
| Fast after a few minutes, slow before | `-XX:+PrintCompilation`, JFR `deoptimizations-by-site` | Code that hasn't been compiled yet, a call site that's gone megamorphic | 7 |
| Slow to start | Startup time, `-Xlog:class+load` | Thousands of classes loaded and linked on every start | 9 |
| Killed with exit code 137 | `docker inspect`, RSS against NMT | Off-heap memory, threads, malloc arenas: everything but the heap | 10 |
| `OutOfMemoryError: Java heap space` | A heap dump on OOM | A leak, or a heap too small for the live data | 5 |

The flags and commands behind every row are on [the Pit Board](page:cheat-sheet).

> [!KEY] Start from the symptom, not the suspect
> Each symptom points to a different first tool.

```quiz
? A GC log shows lots of young collections, but heap after GC stays flat. Where do you look first?
- A heap dump, to find the leak
+ JFR `allocation-by-site`, to find what allocates the most
- A bigger heap, so collections happen less often
> A flat heap after GC isn't a leak. Many young collections mean a lot of allocation.
```

## Monday morning

Pick one service you're responsible for, and take its measurements before you change anything:

1. **Read its banner.** `jcmd <pid> VM.flags` and `VM.command_line` tell you the collector, the heap size and the flags someone set years ago. Check that each flag still earns its place, as `race.jvmopts` didn't.
2. **Record all the time.** JFR's `default` settings are described in the JDK as "safe for continuous use in production". Start the JVM with `-XX:StartFlightRecording=maxage=1h`, and when something goes wrong, take the last hour with `jcmd <pid> JFR.dump filename=now.jfr`.
3. **Write down four numbers**: throughput, p99 latency, memory (the process's RSS, not the heap) and time to the first request. Those are the four kinds of "fast" from [Lights Out](lesson:lights-out).
4. **Check the container.** Is the heap a percentage of the limit? On JDK 21 or 25 with fewer than 2 CPUs, has someone chosen a collector, or is it Serial by default? How far is RSS from the limit?
5. **Try one change, in a branch.** An AOT cache is a good first one: no code changes, and Lap 9 showed what it can do for startup.

> [!KEY] Take the numbers before you change anything
> They're the "before" that every "after" needs.

```quiz
? Why record with JFR all the time, rather than start a recording when something goes wrong?
- JFR can only be started when the JVM starts
+ The hour before the problem is already recorded, ready for `JFR.dump`
- A later recording can't see GC or lock events
> A recording started late only sees what happens next, and by then the problem may be over.
```

## What's coming

You trained on JDK 25 LTS. The next releases change some of what you measured this week:

- **JDK 26** lets the AOT cache store objects in a format any collector can load, ZGC included (JEP 516), and improves G1's throughput (JEP 522).
- **JDK 27** makes G1 the default collector even in small containers (JEP 523), turns compact object headers on by default (JEP 534), and removes `-XX:MaxRAM`, which you saw it ignore in Lap 10.
- **JDK 28**, in rampdown now, previews value classes and objects (JEP 401, Project Valhalla): objects without identity, which the JVM can lay out flat in arrays and fields, like the primitive arrays you used to replace boxing in Lap 6.
- **JDK 29**, in September 2027, is the next long-term-support release.

When a JEP number catches your eye, `openjdk.org/jeps/<number>` has the design and, often, the JDK team's own measurements.

> [!TAKEAWAYS]
> - **Measure first, change one thing at a time, keep the checksum and run it more than once**: every result this week came from those four rules.
> - **Start from the symptom**, because busy or idle CPU, young collections or a climbing heap, a slow start or a kill from outside each point to a different first tool.
> - **Most of the speed came from the code, not the flags**: in the Grand Prix, flags alone made the race 1.2 times faster and the code more than 20 times.
> - **On Monday, read the flags, record with JFR all the time, and write down four numbers** before you change anything.
> - **Keep an eye on JDK 26 and 27**: AOT caches for every collector, G1 everywhere and compact headers by default will change your defaults when you upgrade.

```quiz
? A service's CPU is at 5%, but requests take seconds. Which tool from the playbook do you reach for first?
- A CPU flame graph
+ Arithmetic and a thread dump: the time is going to waiting, which a CPU profile can't see
- The GC log
> Idle CPU and slow requests means threads are waiting: for a pool, a lock, or I/O.

? A pod restarts every few hours. Its logs end mid-line, and `kubectl describe pod` says `OOMKilled`. Where do you look?
- At a heap dump from the last `OutOfMemoryError`
+ At the process's memory outside the heap, comparing RSS with what NMT reports
- At JFR's `hot-methods` view
> The kernel killed the process, so there's no Java error and no heap dump. Lap 10's garage was killed with a heap at 40% of the limit.

? Which of these did the course measure as the biggest single win in the Grand Prix?
- Changing the collector
- Raising the heap size
+ Running 4,000 waiting radio checks on virtual threads instead of 8 platform threads
> It took a 6.6-second stage to 27 ms. The heap size and collector made no measurable difference to the fixed car.
```
