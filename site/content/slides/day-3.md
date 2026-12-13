---
day: 3
title: "Race Day: Threads, Startup and Containers"
summary: Day 3 of the JVM Grand Prix. Hot threads, deadlocks and contention, virtual threads, startup in half the time with an AOT cache, the JVM in a container, and the capstone race.
---
<!-- .cover -->
# Lights out on <em>race day</em>

Day 3 · Threads, startup and containers

???
Recap: what did the JIT do to the rain laps yesterday? Then: today the whole crew works at once.

---
<!-- .chalk -->
## Today's run sheet

- **3.1** Threads Under Pressure
- **3.2** Lap 8 · The Pit Crew
- **3.3** Lap 9 · The Formation Lap: AOT caches
- **3.4** Lap 10 · Parc Fermé: containers
- **3.5** Lap 11 · The Grand Prix · **3.6** The Chequered Flag

---
<!-- .section -->
3.1 · Briefing

## Threads Under Pressure

Platform and virtual threads, and the locks between them.

---
## Platform or virtual?

| | Platform thread | Virtual thread |
|---|---|---|
| Backed by | An OS thread and its stack, always | A carrier thread, only while running |
| Waiting costs | The OS thread | Almost nothing |
| Good for | CPU-heavy work, a few dozen | Work that mostly waits, thousands |

- JDK 24 (JEP 491): `synchronized` no longer pins the carrier
- A thread dump shows states, locks and each thread's `cpu=` time

???
Virtual threads don't make CPU-bound work faster. They make waiting cheap.

---
<!-- .lab -->
## Lap 8 · The Pit Crew

`checkpoints/06-tyre-wear` → `checkpoints/08-pit-crew`

- Diagnose five scenarios from the outside, before reading the code
- A hot thread, a deadlock, a slow pool, pinning, a contended lock
- Fix each one, and pin the fixes with tests

**Done when** the build is green with **15 tests**

???
Two JFR thresholds hide this lab's problems: monitor waits (10 ms in profile) and pinned virtual threads (20 ms). The lab shows how to lower them.

---
## Five scenarios, five tools

| Scenario | Found with | Before → after |
|---|---|---|
| spike | Two thread dumps' `cpu=` | 4,961 ms of CPU per 5 s → 4 ms in 8 s |
| deadlock | "Found one Java-level deadlock" | Never finishes → 0.15 s |
| radio | 10,000 × 20 ms ÷ 100 threads | 2,337 ms → 50 ms |
| contention | 7 of 8 threads `BLOCKED` | 950 to 1,687 ms → 57 to 61 ms |

???
Pinning on JDK 25: 18 ms. On JDK 21, the same code took 1,093 ms. That's JEP 491.

---
<!-- .break -->
## 🛞 Pit stop · 15 minutes

Back for the formation lap

---
<!-- .lab -->
## Lap 9 · The Formation Lap

`pitwall-api`

- Measure a Spring Boot service's startup, and where it goes
- Extract the jar, train an AOT cache in one run, start with it
- See a mismatched cache ignored, and `-XX:AOTMode=on` refuse it

**Done when** the service starts in about half the time with the cache

---
## Twice as fast to start

```console
$ java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh \
       -jar target/app/pitwall-api.jar
$ java -XX:AOTCache=app.aot -jar target/app/pitwall-api.jar
```

- 7,735 classes loaded at startup, 3,877 of them from jar files
- Process running for **0.94 to 1.07 s → 0.49 to 0.52 s**
- Same JDK, same class path, same collector, or the cache is ignored

???
Train with traffic, not just startup, to speed up the first requests too. That's the first challenge.

---
<!-- .break -->
## 🍽️ Lunch · 60 minutes

Parc fermé after lunch

---
<!-- .lab -->
## Lap 10 · Parc Fermé

`pitwall-api`, then the garage from `checkpoints/08-pit-crew`

- See what the JVM detects in a container, and what it chooses
- Build an image that trains its AOT cache in the image that runs it
- Tell an OOM kill from a Java `OutOfMemoryError`, and find the hidden memory

**Done when** the garage survives in 400 MB with a 154 MB heap and 150 MB off-heap

???
The malloc-arena effect needs transparent huge pages set to always, as in Docker Desktop. On a Linux host with madvise, the budget may survive unfixed: ask them to measure and explain.

---
## What the JVM chose

| Container | JDK 25 | JDK 27 |
|---|---|---|
| `--cpus=1 --memory=1g` | **Serial**, 256 MB heap | **G1**, 256 MB heap |
| `--cpus=2 --memory=2g` | G1, 512 MB heap | G1, 512 MB heap |

- Default heap: a quarter of the limit. Use `-XX:MaxRAMPercentage=75`
- With one CPU, the AOT cache saved about 1.2 s of startup

???
Startup in a 1-CPU container: 2.82 to 3.04 s without the cache, 1.60 to 1.68 s with it.

---
## Exit code 3 or 137?

- **3**, "Terminating due to java.lang.OutOfMemoryError": the heap is too small
- **137**, `OOMKilled=true`: the kernel killed the whole process
- 154 MB heap + 150 MB off-heap in 400 MB: **killed**
- 87 malloc arenas × 2 MB huge pages: about 175 MB NMT never saw
- `MALLOC_ARENA_MAX=2`: survives at 250 MB RSS

???
NMT counts what the JVM asks malloc for, not what malloc keeps. Virtual threads also fixed it: far fewer OS threads.

---
<!-- .break -->
## 🛞 Pit stop · 10 minutes

Then the Grand Prix

---
<!-- .section -->
3.5 · Lab

## The Grand Prix

Six stages, seven planted problems, one stopwatch.

---
<!-- .lab -->
## Lap 11 · The Grand Prix

`grandprix` → `checkpoints/99-grand-prix`

- Race it, read the timing sheet, record it with JFR
- Fix the most expensive stage first, then measure again
- Keep the checksum: `StageResultsTest` names the stage you broke

**Done when** your race is under 1 second with `checksum 0e716c33c7408dee ✔` and all **6 tests** pass

???
Keep a leaderboard: team, median of three runs, checksum. Call a safety car at 45 minutes: read the Team radio hint to anyone who hasn't fixed it.

---
## The timing sheet

| Stage | Time | Share |
|---|---:|---:|
| Team radio | 6,576 ms | 60% |
| Archive | 2,231 ms | 20% |
| Ingest | 913 ms | 8% |
| Live timing, Strategy, Race report | 1,081 ms | 10% |
| **Race** | **11.010 s** | |

???
Amdahl in a table. Fix everything except Team radio and the race still takes 6.6 s. And Team radio won't show in a CPU profile: it's asleep.

---
<!-- .big -->
The stopwatch sets the order, not the *ugliest* code

???
After the race: the podium. Top three teams name their biggest win and the evidence behind it.

---
## Our pit wall's debrief

| Stage | Before | After | Problem |
|---|---:|---:|---|
| Team radio | 6,576 ms | 27 ms | Waiting work on 8 platform threads |
| Archive | 2,231 ms | 25 ms | No `equals`, a scan per lap, `System.gc()` |
| Ingest | 913 ms | 157 ms | A regex per line, splits, a map |
| Live timing | 486 ms | 57 ms | Eight threads, one lock |
| **Race** | **11.010 s** | **0.467 s** | **About 24 times faster** |

???
Strategy (boxing) and Race report (+= on a String) are in the full table on the lab page. Only one starter flag still mattered afterwards: TieredStopAtLevel=1.

---
<!-- .section -->
3.6 · Briefing

## The Chequered Flag

Three days on one page, and what to do on Monday.

---
## Monday morning

1. **Read the banner**: `jcmd <pid> VM.flags` and `VM.command_line`
2. **Record all the time**: `-XX:StartFlightRecording=maxage=1h`
3. **Write down four numbers**: throughput, p99, RSS, time to first request
4. **Check the container**: heap as a percentage, collector, RSS against the limit
5. **Try one change in a branch**: an AOT cache is a good first one

---
<!-- .quiz -->
## A container exits with 137 and `OOMKilled=true`. Its heap is 50% of the limit. What do you check first?

- Whether the heap is too small for the live data
- The process's memory outside the heap: off-heap, threads, native allocations {correct}
- Whether `-XX:+ExitOnOutOfMemoryError` is set

The kernel killed the whole process; a heap that was too small ends with a Java error instead.

---
<!-- .takeaways -->
## Race day debrief

- **A CPU profile only shows time on the CPU**: waiting needs arithmetic, lock events or a thread dump
- **Virtual threads make waiting cheap**: 2,337 ms → 50 ms, and 6.6 s → 27 ms
- **Train the AOT cache where you'll run it**, with the same JDK, class path and collector
- **Exit code 137 is the kernel, not the JVM**: account for everything outside the heap
- **Fix the most expensive stage first, the code before the flags**

---
<!-- .end -->
## The <em>chequered</em> flag

Thank you for racing. Your certificate is on the Race Licence page.
