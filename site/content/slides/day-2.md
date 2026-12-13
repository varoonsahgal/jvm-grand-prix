---
day: 2
title: "Qualifying: Memory, GC and the JIT"
summary: Day 2 of the JVM Grand Prix. Five garbage collectors raced on one stint, a memory leak found through a heap dump, allocation cut 22 times, and the JIT warming up and throwing code away.
---
<!-- .cover -->
# Finding the <em>lap time</em>

Day 2 · Qualifying: memory, GC and the JIT

???
Recap first: ask each table for one number they measured yesterday, and what it told them.

---
<!-- .chalk -->
## Today's run sheet

- **2.1** Garbage Collectors: five ways to clear the track
- **2.2** Lap 4 · Pit-Stop Strategy: race the five
- **2.3** Lap 5 · The Slow Puncture: a memory leak
- **2.4** Lap 6 · Tyre Wear: allocation pressure
- **2.5** The JIT · **2.6** Lap 7 · Hot Laps

---
<!-- .section -->
2.1 · Briefing

## Garbage Collectors

Generations, stop-the-world pauses, and how five collectors trade throughput for pauses.

---
## Most objects die young

- So the heap is split into **generations**: young and old
- A young collection copies the few live objects out of eden
- **Stop-the-world** work pauses every thread at a safepoint
- **Concurrent** work runs alongside, at a cost in CPU and headroom

???
A young collection is cheap when garbage is plentiful, because the cost is the live objects, not the dead ones.

---
## Five collectors

| Flag | Collector | Pauses |
|---|---|---|
| `-XX:+UseSerialGC` | Serial | Stop the world, one thread |
| `-XX:+UseParallelGC` | Parallel | Stop the world, many threads |
| `-XX:+UseG1GC` | G1, the default | Mostly short, towards a goal (200 ms) |
| `-XX:+UseZGC` | ZGC | About a millisecond or less |
| `-XX:+UseShenandoahGC` | Shenandoah | About a millisecond or less |

???
JDK 25's ergonomics pick G1 with at least 2 CPUs and about 2 GB, Serial below that. JDK 27 picks G1 everywhere. That matters in containers on Day 3.

---
<!-- .lab -->
## Lap 4 · Pit-Stop Strategy

`checkpoints/02-telemetry`

- Run the endurance stint under all five collectors, with a GC log each
- Compare wall time, pauses, GC throughput, p99, p99.9 and max
- Run two collectors twice, then choose one for PitWall

**Done when** you can argue for one collector from your own numbers

???
Results move between runs, sometimes a lot. Insist on two runs of at least two collectors before anyone declares a winner.

---
## One run of each

| Collector | Wall | Total pause | p99.9 | Max |
|---|---:|---:|---:|---:|
| Serial | 11,425 ms | 1,211 ms | 118.03 ms | 197.04 ms |
| Parallel | 10,897 ms | 606 ms | 34.02 ms | 104.79 ms |
| G1 | 10,822 ms | 296 ms | 9.98 ms | 12.65 ms |
| ZGC | 10,620 ms | 0 ms | 15.20 ms | 18.91 ms |
| Shenandoah | 11,126 ms | 13 ms | 15.79 ms | 23.08 ms |

???
Wall times within 8%; tails differ by ten times. Serial's tail is six full GCs. ZGC hardly paused, yet its p99.9 wasn't the best: concurrent threads compete for CPU.

---
<!-- .big -->
Compare collectors on the *tail*, not the average

???
And run it again: ZGC's maximum batch went from 19 ms to 100 ms between two runs.

---
<!-- .section -->
2.3 · Lab

## The Slow Puncture

A service that runs out of memory, slowly.

---
<!-- .lab -->
## Lap 5 · The Slow Puncture

`checkpoints/02-telemetry` → `checkpoints/05-slow-puncture`

- Run the pit lane until it dies, with a heap dump on `OutOfMemoryError`
- Compare two class histograms, then follow references in the heap dump
- Fix the cache key and the listener, and write the tests

**Done when** the build is green with **11 tests** and heap after GC stays at about 1 MB

???
The leak takes a while with -Xmx256m; that's deliberate. Make sure they can say why heap after GC is the signal.

---
## Read the right column

- **Heap used** climbs between collections: that's garbage waiting
- **Heap after GC** climbing at every collection: that's a leak
- Two histograms apart: one `PitWallSession` and 20 `LapKey`s per session
- The chain: `RaceControl.INSTANCE` → its listeners → each session

---
<!-- .image -->
## Lap 5 in VS Code: the pit lane fills the heap

![VS Code running the pit lane until it fails with OutOfMemoryError](/assets/img/screenshots/vscode-lap5-oom.png)

???
The ratios between growing classes point at the cause. 1:1:1 is one leaked session each; 20:20 is a cache that never hits.

---
## Two culprits

- **A key without `equals` and `hashCode`**: equal keys are different keys, so the map grows forever. A record fixes it
- **A listener that's never removed**: `unsubscribe(this::onFlag)` removes nothing, because each method reference is a new object
- Keep the reference in a field, and unsubscribe that

???
Run every production service with -XX:+HeapDumpOnOutOfMemoryError, so the first OOM leaves evidence.

---
<!-- .break -->
## 🍽️ Lunch · 60 minutes

Lap 6 after lunch

---
<!-- .lab -->
## Lap 6 · Tyre Wear

`checkpoints/05-slow-puncture` → `checkpoints/06-tyre-wear`

- Pin the answer with a test, then ask whether the GC is the problem
- Find every allocation site with JFR and an allocation flame graph
- Replace boxed lists with primitive arrays and string keys with small `int`s

**Done when** the build is green with **13 tests** and a round allocates about 122 MB with checksum `fb95b4e2d9f4dd2b`

---
<!-- .image -->
## Where 2.7 GB a round came from

![An allocation flame graph of the strategy session: Double.valueOf and ArrayList growth dominate](/assets/img/screenshots/flame-strategy-alloc.png)

???
In an allocation flame graph, width is bytes allocated, not time. The top frame of each tower is the class that was allocated.

---
## 22 times less garbage

| | Before | After |
|---|---:|---:|
| Allocated per round | 2,707 MB | 122 MB |
| Time per round | 756 to 936 ms | 275 to 340 ms |
| Checksum | `fb95b4e2d9f4dd2b` | `fb95b4e2d9f4dd2b` |

- Young pauses were about 1% of the run: changing collector wouldn't help
- Creating the garbage was the cost, not collecting it

???
The challenge "Why not just +=" fails a test by one unit in the last place: summation order changes the bits.

---
<!-- .section -->
2.5 · Briefing

## The JIT

From cold tyres to qualifying pace.

---
## Three ways to run a method

- **Tier 0**: the interpreter, from the first call
- **Tier 3**: C1 with profiling, after a few hundred calls
- **Tier 4**: C2, after a few thousand, using the profile
- **OSR** compiles a hot loop while it's running (`%` in PrintCompilation)
- **Inlining** unlocks the other optimisations

???
The thresholds on our JDK 25: Tier3InvocationThreshold 200, Tier4InvocationThreshold 5000.

---
## One class, two, or many

- A call site that sees **one or two** classes is inlined
- **Three or more**: megamorphic, a real virtual call
- C2 compiles for what it has seen, and **deoptimises** when that changes
- The Dyno measured the megamorphic call about four times slower

???
A few deoptimisations during warm-up are normal. Repeated ones are a problem, and JFR shows both.

---
<!-- .break -->
## 🛞 Pit stop · 15 minutes

Back for Lap 7

---
<!-- .lab -->
## Lap 7 · Hot Laps

`checkpoints/06-tyre-wear`

- Time thirty laps of tyre arithmetic and watch them speed up
- Turn the compilers off with `-Xint` to see what they're worth
- Make it rain at lap 20, and find the deoptimisation with JFR

**Done when** you can explain why the rain laps got four times slower

???
PrintCompilation output is interleaved with the program's output. Grep for the method names the lab gives.

---
## What Lap 7 shows

- Lap 1: **1.37 ms**. Warm: **0.05 ms**. Same code, no changes
- `-Xint`: about **2.4 ms** a lap, for every lap
- Rain: `made not entrant: uncommon trap`, then a real interface call
- Fix: make the tyre numbers data, so the call site sees one class

???
JFR's deoptimizations-by-site named Warmup.stint, line 41, bytecode 37: the interface call in the loop.

---
<!-- .quiz -->
## "Heap used" climbs from 200 MB to 1.8 GB and drops back every few minutes. Is it leaking?

- Yes: it reaches 1.8 GB
- No: look at heap after GC; if that's flat, it's garbage being collected {correct}
- Only a heap dump can tell

A leak is heap after GC climbing from one collection to the next.

---
<!-- .takeaways -->
## Day 2 debrief

- **Compare collectors on tail latency as well as throughput**, over more than one run
- **A leak is heap after GC climbing**, and a key without `equals` is the classic cause
- **Creating garbage costs time even when collecting it is cheap**: 22× less allocation, 2.8× faster
- **Code gets about 25 times faster as the JIT takes over**, and slower again when its guesses fail
- **Pin the exact answer with a test before you optimise**

---
<!-- .end -->
## Tomorrow is <em>race day</em>

Threads, startup, containers, and the Grand Prix
