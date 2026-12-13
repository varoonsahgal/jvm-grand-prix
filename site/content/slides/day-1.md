---
day: 1
title: "Free Practice: Know Your Engine"
summary: Day 1 of the JVM Grand Prix. What "fast" means, a running JVM's memory, JFR and flame graphs, and honest benchmarks with JMH.
---
<!-- .cover -->
# JVM <em>Grand Prix</em>

Day 1 · Free Practice: know your engine

Three days, one slow race-telemetry app, JDK 25

???
Welcome. Ask the room: who has tuned a JVM in production? Who has changed a flag and not known whether it helped? By Sunday, everyone should be able to say why a number moved.

---
<!-- .chalk -->
## Today's run sheet

- **1.1** Lights Out: what "fast" means
- **1.2** Lap 0 · Shakedown: build, run, test
- **1.3** Inside the Engine Bay: a JVM's memory
- **1.4** Lap 1 · The Engine Bay, with `jcmd`
- **1.5** Telemetry First: how profilers see code
- **1.6** Lap 2 · Telemetry · **1.7** Lap 3 · The Dyno

???
Day 1 is about seeing. No tuning until we can measure. Laps 2 and 3 are the first ones where the app gets faster.

---
<!-- .section -->
1.1 · Briefing

## Lights Out

What "fast" means, the JDK you'll race on, and the four rules of the pit wall.

---
## "Fast" means four things

| Kind | Question | Measured as |
|---|---|---|
| **Throughput** | How much work per second? | lines/s, requests/s |
| **Latency** | How long do the slow ones wait? | p99, p99.9, max |
| **Footprint** | How much memory and CPU? | heap after GC, RSS |
| **Startup and warm-up** | How soon useful, and fast? | time to first request |

???
Improving one often costs another. Ask for an example from their own work: a cache that improved latency but grew the footprint.

---
## Your car: JDK 25 LTS

- The long-term-support release from September 2025, Eclipse Temurin build
- **Compact object headers** become a product feature (JEP 519)
- **AOT cache** in one step, with method profiles (JEPs 514, 515)
- **Generational Shenandoah** and **JFR method timing** (JEPs 521, 520)
- JDK 27 is installed too: G1 everywhere, compact headers on by default

???
We tune on what teams run in production. A few challenges repeat an experiment on JDK 27 to show what the next upgrade changes.

---
<!-- .big -->
Measure. Change *one* thing. Measure again.

???
The four rules: measure first, change one thing, keep the checksum, run it more than once. Every lab follows them.

---
<!-- .steps -->
## The four rules of the pit wall

1. **Measure before you change anything**, and profile to find where
2. **Change one thing at a time**
3. **Keep the checksum**: same result, or it isn't faster, it's broken
4. **Run it more than once**: a laptop is a noisy test track

???
Rule 4 example from the lesson: the starter's race took 3,714 ms in a terminal, 3,837 ms in VS Code and 4,181 ms in IntelliJ, same code.

---
## Read the banner first

```text
🏁 PitWall · race · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 87567
```

- The JDK build, the collector and the heap limit the JVM chose
- The CPUs it can see, and the pid you hand to `jcmd`
- Half of all "my flag did nothing" mysteries are a banner that says otherwise

???
No -Xmx was given, so the heap is a quarter of this laptop's memory. We'll see that rule again in containers on Day 3.

---
<!-- .lab -->
## Lap 0 · Shakedown

`starter`

- Run `scripts/preflight.sh`, then build with `./mvnw -B package`
- Run the race from the terminal, VS Code and IntelliJ IDEA
- Learn where JVM flags go in each one

**Done when** the build is green with **6 tests** and the race prints checksum `3209155712bf0a69`

???
Most problems here are a java on the PATH that isn't 25. Check java -version in the IDE's own terminal.

---
## Where the flags go

| Where you run | JVM flags go in | Program arguments go |
|---|---|---|
| Terminal | before `-jar` | after the jar name |
| VS Code | `vmArgs` in `launch.json` | `args` |
| IntelliJ IDEA | **VM options** | **Program arguments** |

---
<!-- .image -->
## VS Code: pick a launch configuration

![VS Code's run picker with the course's launch configurations](/assets/img/screenshots/vscode-launch-picker.png)

???
Every checkpoint ships run configurations for both IDEs, so students rarely type flags by hand. Show the picker.

---
<!-- .section -->
1.3 · Briefing

## Inside the Engine Bay

What a running JVM is made of, and why `-Xmx512m` uses more than 512 MB.

---
## The heap is one area of many

- **Heap**: your objects, the only part `-Xmx` limits
- **Metaspace**: classes and their metadata
- **Code cache**: what the JIT compiled
- **Thread stacks**: one per platform thread
- **GC bookkeeping** and **off-heap** memory (direct buffers, FFM)

???
Native Memory Tracking accounts for all of them. Reserved is address space, committed is promised by the OS, resident (RSS) is in RAM now.

---
## What an object costs

- A header, plus its fields, padded to 8 bytes
- A record of two `int`s: **24 bytes** with the standard 12-byte header
- With `-XX:+UseCompactObjectHeaders` (JDK 25): **16 bytes**
- PitWall's garage: **205 MB → 166 MB** of live heap, one flag

???
Ask the room to predict a two-int record's size before showing it. Most people say 8.

---
<!-- .break -->
## 🛞 Pit stop · 15 minutes

Back for Lap 1

---
<!-- .lab -->
## Lap 1 · The Engine Bay

`starter`

- Start the garage and find it with `jcmd`
- Read its flags, heap, class histogram and native memory
- Measure what compact object headers save, and how deep `replay` can recurse

**Done when** you can explain the gap between the heap and the RSS

???
Make them say the RSS number out loud. The point of the lap is that the heap isn't the process.

---
## What Lap 1 measures

- `GC.class_histogram`: bytes ÷ instances = the real size of an object
- NMT: G1's bookkeeping, 227 thread stacks, CDS and the code cache
- Compact headers: RSS **374 MB → 317 MB**
- 200 waiting **virtual** threads: NMT counts 37 threads instead of 227

???
Off-heap memory never shows in heap tools: only NMT's Other line or the RSS. That comes back in Lap 10.

---
<!-- .section -->
1.5 · Briefing

## Telemetry First

How sampling profilers see your code, and how to read JFR and flame graphs.

---
## JDK Flight Recorder

```console
$ java -XX:StartFlightRecording=filename=lap2.jfr,settings=profile \
       -jar target/pitwall.jar race
$ jfr view hot-methods lap2.jfr
```

- Built into the JVM: about 1% overhead with the default settings
- `hot-methods`, `allocation-by-class`, `gc-pauses`, `contention-by-site`
- New in JDK 25: **method timing** for one method's every call

???
A sampling profiler records each thread's stack at intervals and counts. A method in 14% of samples used about 14% of the CPU.

---
<!-- .image -->
## Reading a flame graph

![An async-profiler flame graph of the starter's race: TelemetryParser.parse spans most of the width](/assets/img/screenshots/flame-race-cpu.png)

???
Width is the share of samples, and the x-axis is not time. Look for wide boxes near the top: methods burning CPU themselves.

---
<!-- .break -->
## 🍽️ Lunch · 60 minutes

Lap 2 after lunch

---
<!-- .lab -->
## Lap 2 · Telemetry

`starter` → `checkpoints/02-telemetry`

- Take a baseline, record the race with JFR, find the hot methods
- Rewrite the telemetry parser; replace `String.format` keys with `int`s
- Profile again after every fix

**Done when** the build is green with **8 tests** and the race is clearly faster with checksum `3209155712bf0a69`

???
Students on Windows can't run async-profiler; the lab's hint sends them to JFR views and JDK Mission Control.

---
## What the profile found

| Version | Three race runs | Checksum |
|---|---|---|
| Starter | 4,452 · 3,713 · 3,647 ms | `3209155712bf0a69` |
| New parser + `int` keys | 1,101 · 1,093 · 1,114 ms | `3209155712bf0a69` |

- `String.matches` compiled a regex on every call
- `String.split` and a `HashMap` per line, `String.format` keys in a hot map

???
The team had blamed the leaderboard. The profile said otherwise. That's rule 1.

---
<!-- .section -->
1.7 · Lab

## The Dyno

Benchmarks with JMH, and two benchmarks that lie.

---
<!-- .lab -->
## Lap 3 · The Dyno

`dyno`

- List the benchmarks, predict the order of four parsers, then run them
- Read each score's error, and count bytes with `-prof gc`
- Catch the two `BrokenBench` methods the JIT fooled

**Done when** `java -jar target/benchmarks.jar -l` lists twelve benchmarks and you can name both liars

???
Run one benchmark class at a time, or the room sits through the whole suite.

---
## What the dyno measured

- Splitting a radio line to read one field: about **300 ns and 1,552 bytes**
- `indexOf`: about **38 ns and 104 bytes**
- 60 boxed `Double`s in a `List`: about **20 times slower** than a `double[]`
- A benchmark that ignores its result measures nothing: the JIT deletes it

???
Read the error before the score. An error close to the score means the run proves nothing.

---
<!-- .quiz -->
## A JMH score reads 120 ± 95 ns/op. What do you conclude?

- The method takes 120 ns
- The method takes between 25 and 215 ns, and that's precise enough
- The run was too noisy to trust: rerun on a quiet machine before comparing {correct}

An error close to the score means something else was competing for the CPU.

---
<!-- .takeaways -->
## Day 1 debrief

- **"Fast" means throughput, latency, footprint or startup**: decide which before you tune
- **The heap is only one of the JVM's memory areas**, so a process always uses more than `-Xmx`
- **Profile before you fix**: the time went into regex compilation, not the leaderboard
- **JMH warms up, forks and reports an error margin**; a hand-written timing loop lies
- **Keep the checksum**: a faster wrong answer is a bug

---
<!-- .end -->
## See you at <em>qualifying</em>

Tomorrow: garbage collectors, a memory leak, allocation and the JIT
