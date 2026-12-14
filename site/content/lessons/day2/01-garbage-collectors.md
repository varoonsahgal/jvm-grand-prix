---
title: "Garbage Collectors: Five Ways to Clear the Track"
short: Garbage Collectors
number: "2.1"
day: 2
kind: handout
minutes: 40
summary: Why the heap is split into generations, what a stop-the-world pause is, how Serial, Parallel, G1, ZGC and Shenandoah trade throughput for pause times, which one the JVM picks for you, and how to read a GC log.
objectives:
  - Explain the generational hypothesis and what a young collection does
  - Tell stop-the-world work from concurrent work, and say what each costs
  - Choose between Serial, Parallel, G1, ZGC and Shenandoah for a given goal
  - Predict which collector the JVM picks on a given machine, on JDK 25 and on JDK 27
  - Read the main lines of a G1 log, including mixed collections and humongous allocations
---

PitWall's race session allocates hundreds of megabytes a second and never frees a byte itself. The **garbage collector** (GC) does: it finds the objects nothing points to any more and reuses their memory. How it does that decides how long your application stops, how much CPU it spends on housekeeping, and how big the heap has to be. The JDK ships five collectors, and today you'll race all of them.

## Most objects die young

Almost every object a Java program creates becomes garbage almost immediately: the `String` pieces from a split, an iterator, a boxed `Double`, a request's temporary objects. A few objects, such as caches and the application's long-lived state, live for a long time. This is the **weak generational hypothesis**, and every collector in the JDK except one is built on it.

So the heap is split into generations:

- New objects go into the **young generation**, into an area called **eden**.
- When eden fills up, a **young collection** copies the few live objects out, into a **survivor** space, and treats the rest of eden as empty. Its cost depends on how much is *alive*, not on how much garbage there is.
- An object that survives enough young collections is **promoted** to the **old generation**, which is collected less often and by more expensive means.

> [!KEY] Young collections pay for survivors, not garbage
> A young collection copies the few live objects out of eden and never touches the dead ones, so short-lived garbage is cheap.

## Stop the world, or work alongside

Some GC work needs the application to stand still, because the collector moves objects and updates every reference to them. That's a **stop-the-world pause**: every application thread is brought to a **safepoint** (a point where the JVM can safely stop it) and stopped until the collector is done.

Other work can run **concurrently**, on GC threads, while the application keeps running: marking which objects are alive, for example, and in some collectors even moving them.

Concurrent work shortens pauses, but it isn't free. It uses CPU your application could have used, it needs extra bookkeeping on every reference read or write (**barriers**), and it needs headroom in the heap, because the application keeps allocating while the collector is still working.

> [!KEY] Short pauses and high throughput pull apart
> A collector that does more work concurrently pauses less but usually completes less application work per CPU second. "Best GC" only means something once you've said which kind of fast you need.

```quiz
? A collector does more of its work concurrently. What should you expect?
+ Shorter pauses, paid for with CPU, barriers and extra heap headroom
- Shorter pauses and more throughput, since the application never waits
- The same pauses: every collector stops the world for the same work
> The work still happens: it takes CPU from your threads, adds barriers, and needs free heap while the application keeps allocating.
```

## The five collectors

| Collector | Flag | How it works | Pauses | Best for |
|---|---|---|---|---|
| **Serial** | `-XX:+UseSerialGC` | One GC thread, stop the world for everything | Longest, and grow with the heap | Small heaps, one CPU, short-lived tools |
| **Parallel** | `-XX:+UseParallelGC` | Many GC threads, stop the world for everything | Long, but over quickly | Batch jobs where only total time matters |
| **G1** (Garbage-First) | `-XX:+UseG1GC` | Heap split into regions; young collections in pauses, old-generation marking concurrent, aims at a pause-time goal | Usually a few ms to tens of ms | The default: a balance for most services |
| **ZGC** | `-XX:+UseZGC` | Generational, and does almost everything concurrently, including moving objects | Under a millisecond, whatever the heap size | Latency-sensitive services, very large heaps |
| **Shenandoah** | `-XX:+UseShenandoahGC` | Concurrent marking and compaction; generational mode with `-XX:ShenandoahGCMode=generational` | A few ms at most | Latency-sensitive services |

Two of those rows changed recently. ZGC has been generational only since JDK 24 (JEP 490): JDK 25 answers the old `-XX:+ZGenerational` flag with `Ignoring option ZGenerational; support was removed in 24.0`. Generational Shenandoah became a product feature in JDK 25 (JEP 521): before that, Shenandoah collected the whole heap every cycle. (Shenandoah isn't in every vendor's JDK build; Temurin includes it.)

## G1, the default

**G1** divides the heap into equal-sized **regions** (1 MB each for the 512 MB heap you saw in Lap 1). Any region can be eden, survivor or old, so the generations can grow and shrink without moving boundaries. An object larger than half a region is **humongous** and gets regions of its own.

G1 works towards a **pause-time goal**, `-XX:MaxGCPauseMillis`, 200 ms by default. It chooses how many regions to collect in each pause so that the pause fits the goal. The name comes from the old generation: after a concurrent marking cycle has found out how much garbage each old region holds, G1 collects the regions with the most garbage first.

A G1 log, switched on with `-Xlog:gc`, shows that cycle. These lines are from PitWall's endurance session with a 768 MB heap:

```text
[0.003s][info][gc] Using G1
[0.138s][info][gc] GC(0) Pause Young (Normal) (G1 Evacuation Pause) 50M->20M(290M) 2.564ms
[0.271s][info][gc] GC(1) Pause Young (Normal) (G1 Evacuation Pause) 136M->66M(290M) 7.123ms
[0.546s][info][gc] GC(4) Pause Young (Concurrent Start) (G1 Humongous Allocation) 192M->166M(290M) 2.653ms
[0.546s][info][gc] GC(5) Concurrent Mark Cycle
[0.554s][info][gc] GC(5) Pause Remark 174M->139M(290M) 0.300ms
[0.558s][info][gc] GC(5) Pause Cleanup 142M->142M(290M) 0.014ms
[0.558s][info][gc] GC(5) Concurrent Mark Cycle 12.449ms
[0.621s][info][gc] GC(6) Pause Young (Prepare Mixed) (G1 Evacuation Pause) 201M->161M(290M) 2.889ms
[0.695s][info][gc] GC(7) Pause Young (Mixed) (G1 Evacuation Pause) 231M->170M(290M) 2.917ms
```

Read each line as *what happened*, *why*, *heap before → after (committed)* and *how long the application stopped*:

- **Pause Young (Normal)** is an ordinary young collection, triggered because eden was full (`G1 Evacuation Pause`). GC(0) took the heap from 50 MB to 20 MB in 2.6 ms.
- **Concurrent Start** is a young collection that also starts a concurrent marking cycle. This one was triggered by a **humongous allocation**: PitWall's rolling windows grow large arrays, and big allocations fill the heap fast.
- **Concurrent Mark Cycle** runs alongside the application (12.4 ms of concurrent work here), with two short pauses, **Remark** and **Cleanup**, to finish it.
- **Prepare Mixed** and **Mixed** pauses collect the young generation *plus* the old regions with the most garbage. That's how G1 reclaims the old generation without one long full collection.

If you ever see **Pause Full**, G1 ran out of room and fell back to compacting the whole heap in one stop-the-world pause. A full GC in a G1 log almost always means the heap is too small or something is leaking.

> [!TIP]
> `-Xlog:gc` gives one line per collection, which is enough for most questions. `-Xlog:gc*` adds every phase and is very detailed. In production, write the log to rotating files: `-Xlog:gc*:file=gc.log:time,uptime,level,tags:filecount=5,filesize=20m`.

```quiz
? In the log above, what did GC(7), a `Pause Young (Mixed)`, collect?
+ The young generation plus the old regions with the most garbage
- The whole heap, because the old generation had filled up
- Only old regions: young regions wait for the next `Normal` pause
> A mixed pause is a young collection plus the old regions that marking found fullest of garbage: the "Garbage-First" in G1's name.
```

## ZGC and Shenandoah

**ZGC** and **Shenandoah** move objects *while the application is running*. Every time the application loads a reference from the heap, a small **load barrier** checks whether the object has moved and fixes the reference if it has. That's how they keep pauses below a millisecond (ZGC) or a few milliseconds (Shenandoah) whatever the heap size, even with hundreds of gigabytes.

The price is paid elsewhere:

- **CPU:** the GC threads run alongside yours. On a machine with spare cores that's nearly free; on a busy one, they compete with your application for CPU.
- **Barriers:** every reference load does a little extra work, which costs a few percent of throughput.
- **Headroom:** if the application allocates faster than the collector can free memory, it has to wait for the collector. ZGC logs this as an **allocation stall**, and to the application it looks exactly like a pause. Concurrent collectors need more free heap than stop-the-world ones.

```quiz
? A ZGC service on a small heap logs allocation stalls. What is going on?
- ZGC stopped the world to move objects, as G1 does
- The load barriers are slowing every reference load down
+ The application allocates faster than ZGC frees memory, so its threads wait
> Short pauses need heap headroom. Without it, threads wait for the collector, which looks just like a pause.
```

## Who picks the collector

If you don't choose, the JVM's **ergonomics** do. JDK 25 picks **G1** on a "server-class" machine (at least 2 CPUs and about 2 GB of memory) and **Serial** on anything smaller. That's why a service in a small container can suddenly behave very differently from the same service on a laptop: in Lap 10 you'll see a 1-CPU, 1 GB container get Serial on JDK 25.

JDK 27 changed that rule. G1 has become efficient enough on small machines that it's now the default everywhere (JEP 523), and the same container gets G1.

> [!KEY] Check which collector you got after every upgrade
> The same image can get a different collector on another machine or JDK. Read the banner, or `-Xlog:gc`'s first line (`Using …`).

The heap's size comes from ergonomics too: by default the maximum is 25% of the machine's or container's memory (`-XX:MaxRAMPercentage=25`) and the initial size a small fraction of it. Set `-Xmx` (or `-XX:MaxRAMPercentage` in containers) yourself for anything that matters.

> [!NOTE]
> The G1 you'll use tomorrow is quicker than the G1 of a few years ago. JDK 26 reduced the synchronisation in G1's write barriers to improve throughput (JEP 522). If you last compared collectors on JDK 11 or 17, your conclusions may be out of date: measure again.

## Choosing, in one table

| Your situation | Start with |
|---|---|
| Typical service, heap from a few hundred MB to tens of GB | G1, the default. Set `-Xmx` and leave the rest alone at first |
| p99 latency matters more than CPU, and there are spare cores | ZGC, or generational Shenandoah |
| Batch job, only the total time matters | Parallel |
| Tiny container, one CPU, small heap; or a short-lived command-line tool | Serial |

Whatever you pick, measure it under realistic load, with percentiles, on a machine like production. That's the next lab.

> [!TAKEAWAYS]
> - **Most objects die young, so the heap is split into generations**: a young collection copies only the few live objects out of eden, which makes it cheap when garbage is plentiful.
> - **Stop-the-world work pauses every application thread at a safepoint, while concurrent work runs alongside the application** but costs CPU, barriers and heap headroom.
> - **G1, the default, splits the heap into regions and works towards a pause-time goal (`-XX:MaxGCPauseMillis`, 200 ms by default)**, reclaiming the old generation with mixed collections after a concurrent marking cycle.
> - **ZGC and generational Shenandoah move objects concurrently using load barriers**, keeping pauses around a millisecond or less whatever the heap size, at the cost of CPU and throughput.
> - **JDK 25's ergonomics pick G1 on machines with at least 2 CPUs and about 2 GB, and Serial on smaller ones; JDK 27 picks G1 everywhere**, so the same container can get a different collector after an upgrade.
> - **A `Pause Full` line in a G1 log means G1 ran out of space and compacted the whole heap in one pause**, which almost always points to a heap that's too small or a leak.

```quiz
? Why is a young collection cheap when almost every new object is already garbage?
- The collector frees each dead object one by one, and freeing is fast
- Young collections run concurrently, so they don't cost the application anything
+ It copies only the live objects out of eden and then treats the whole of eden as free, so its cost depends on what survives
> A copying collection never touches dead objects. If 2% of eden is alive, it copies 2% and is done.

? A service's p99 latency must stay under 10 ms, the heap is 40 GB, and the machine has spare cores. Which collector should you try first?
- Parallel, because it uses every core
- Serial, because it has the least overhead
+ ZGC (or generational Shenandoah), because its pauses don't grow with the heap size
> Parallel and Serial stop the world for every collection, and on a 40 GB heap an old-generation collection can take seconds. ZGC does nearly all its work concurrently.

? A G1 log starts showing `Pause Full` lines, each taking over a second and freeing only a few megabytes of a nearly full heap. What does it tell you?
+ G1 keeps running out of space and compacting the whole heap, and almost nothing is garbage: the heap is too small for the live data, or something is leaking
- G1 is completing normal concurrent cycles
- The heap is too large, so each collection takes longer than it should
> Full collections are G1's last resort. Freeing only a few megabytes means nearly everything is still alive. Lap 5 is about finding out why.

? The same service image runs on JDK 25 and JDK 27 in a 1-CPU, 1 GB container, with no GC flags. What changes?
+ JDK 25 picks Serial, because the container isn't a "server-class" machine; JDK 27 picks G1, which is now the default everywhere
- Nothing: the collector depends only on the heap size
- JDK 27 picks ZGC, because it's the newest collector
> JEP 523 made G1 the default in every environment in JDK 27. Check the first line of `-Xlog:gc` (`Using …`) after any upgrade.
```
