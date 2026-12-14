---
title: "Lights Out: Why JVM Performance?"
short: Lights Out
number: "1.1"
day: 1
kind: handout
minutes: 25
summary: What "fast" means for a Java service, the JDK you'll race on, the PitWall app you'll tune for three days, and the four rules every tuning session follows.
objectives:
  - Name the four kinds of "fast" (throughput, latency, footprint, startup) and say which one a given complaint is about
  - Place JDK 21, 25, 26, 27 and the coming 28 and 29 on a timeline, and name the performance features each one added
  - List PitWall's sessions and the lap that uses each one
  - Explain why every lab checks a checksum as well as a time
---

Somebody says "the service is slow". Before you touch a flag, you need three answers: slow at *what*, measured *how*, and compared with *what*? Most JVM tuning goes wrong right there, with a flag copied from a blog post onto a problem nobody measured.

This course is three days of doing it the other way round. You'll measure first, change one thing, and measure again, on a real-looking Java application with real problems hidden in it. By Sunday evening you'll have made its parser about three times quicker, found a memory leak in a heap dump, cut its garbage by 95%, and taken its capstone race from 11 seconds to under half a second.

## What "fast" means

"Fast" is four different things, and they pull against each other. A collector that gives the best throughput can give the worst pauses; a big heap that helps throughput costs footprint. Name the one you're after before you start.

| Kind of fast | The question | Measured as | Where you meet it |
|---|---|---|---|
| **Throughput** | How much work per second? | lines/s, requests/s, total time for a batch | Laps 2, 3, 6, 11 |
| **Latency** | How long does one piece of work wait, in the worst cases? | p50, p99 (the time 99% of requests beat), p99.9, max | Laps 4, 8 |
| **Footprint** | How much memory (and CPU) does it need? | heap after GC, RSS (memory in RAM), container limit | Laps 1, 5, 10 |
| **Startup and warm-up** | How soon is it useful, and how soon is it fast? | time to first request, time to peak speed | Laps 7, 9 |

> [!KEY] Averages hide the slow requests users notice
> A service with a 3 ms average can still make one request in a thousand wait 100 ms, and that's the one your user remembers. Percentiles such as p99 and p99.9 show it.

```quiz
? Users say the checkout page sometimes hangs for seconds, though the service keeps up with its requests per second. Which kind of fast is the complaint about?
+ Latency: a few requests wait far longer than the rest, and an average hides them
- Throughput: more requests per second would make every request quicker
- Startup and warm-up: the JVM is still compiling the code
> Throughput can look fine while the worst cases are bad. Latency is read from percentiles such as p99 and p99.9, not from the average.
```

## The race weekend

The course follows a Grand Prix weekend. Each day ends with the app measurably faster than it started.

| Day | Session | You'll learn | Laps |
|---|---|---|---|
| 1 | 🟢 **Free Practice:** know your engine | What lives inside a running JVM, how to look at it with `jcmd`, how to profile with JFR and async-profiler, and how to benchmark small code with JMH | 0 to 3 |
| 2 | 🟣 **Qualifying:** memory, GC and the JIT | How the five collectors trade throughput for pauses, how to find a leak in a heap dump, how to cut allocation, and how the JIT warms code up (and throws it away) | 4 to 7 |
| 3 | 🔴 **Race Day:** threads, startup and containers | Virtual threads, deadlocks and lock contention, AOT caches for faster startup, the JVM inside a container, and a capstone race against the clock | 8 to 11 |

## Your car: JDK 25 LTS

Every lab runs on **JDK 25**, the long-term-support release from September 2025. We use the Eclipse Temurin build. LTS releases are what most teams run in production, so everything you tune this week you can use at work on Monday.

The JDK ships twice a year, and recent releases have been unusually good for performance work:

| Release | When | Performance features you'll use or meet |
|---|---|---|
| JDK 21 (LTS) | Sep 2023 | Virtual threads; generational ZGC (as an option) |
| JDK 24 | Mar 2025 | Virtual threads no longer pin their carrier inside `synchronized` (JEP 491); AOT (ahead-of-time) class loading and linking (JEP 483); ZGC is generational only (JEP 490) |
| **JDK 25 (LTS)** | **Sep 2025** | **Compact object headers become a product feature (JEP 519); one-step AOT cache creation (JEP 514) and AOT method profiles (JEP 515); generational Shenandoah (JEP 521); JFR method timing and tracing (JEP 520)** |
| JDK 26 | Mar 2026 | The AOT cache works with every garbage collector, ZGC included (JEP 516); G1 throughput improvements (JEP 522) |
| JDK 27 | Sep 2026 | G1 is the default collector everywhere, even on small machines (JEP 523); compact object headers are on by default (JEP 534) |
| JDK 28 | Mar 2027 (in rampdown now) | Value classes and objects, as a preview (JEP 401) |
| JDK 29 (LTS) | Sep 2027 | The next long-term-support release |

Temurin 27 is on the course machines too. A few challenges run the same experiment on both, so you can see what your next upgrade will change.

> [!NOTE]
> You don't have to memorise JEP numbers. They're here so you can look one up: `openjdk.org/jeps/519` is the full design for compact object headers, with the measurements the JDK team took.

```quiz
? Why does the course run on JDK 25 rather than JDK 27, the newest release on the machines?
- JDK 27 is a preview, not a finished release you could run at work
- The labs' tools, such as JFR and `jcmd`, don't work on JDK 27 yet
+ JDK 25 is the long-term-support release, the kind most teams run in production
> LTS releases are what most teams run in production. Temurin 27 is installed too, so a few challenges can show what your next upgrade will change.
```

## Meet PitWall

**PitWall** is the telemetry software on a racing team's pit wall. Twenty cars stream radio lines like `car=44;lap=12;sector=2;t=123456789;speed=301.4;…` and PitWall parses them, times every lap, keeps a cache of lap statistics, runs tyre-strategy simulations and coordinates a pit crew of threads. It's about 1,400 lines of ordinary Java 25 with JUnit tests, and each part has a performance problem planted in it, the kind real code bases have.

Every lab runs one of its **sessions**. Run the jar without a session to see the list:

```console
$ java -jar target/pitwall.jar
 ___ _ _ __      __    _ _
| _ (_) |\ \    / /_ _| | |   Team HotSpot
|  _/ |  _\ \/\/ / _` | | |   race telemetry
|_| |_|\__|\_/\_/\__,_|_|_|   ▚▚▚▚▚▚▚▚▚▚▚▚

Usage: java [jvm flags] -jar target/pitwall.jar <session> [options]

Day 1 · Free Practice
  garage     [--crew 200] [--virtual] [--offheap 0]          Lap 1: what's in the engine bay
  replay     [--depth 1000000]                               Lap 1: replay a lap recursively (stack depth)
  race       [--laps 60] [--cars 20]                         Lap 2: parse telemetry and build the leaderboard

Day 2 · Qualifying
  endurance  [--samples 40000000] [--window 5000000]          Lap 4: a long stint for comparing collectors
  pitlane    [--rate 50] [--seconds 0]                       Lap 5: the pit-lane service (it runs until stopped)
  strategy   [--sims 40000]                                  Lap 6: Monte Carlo tyre strategy
  warmup     [--batches 30] [--switch-at 0]                  Lap 7: watch the JIT warm the engine up

Day 3 · Race Day
  crew spike | deadlock | radio [--virtual] | pinning | contention    Lap 8: the pit crew
```

Three more projects sit next to it: `dyno/` holds the JMH benchmarks for Lap 3, `pitwall-api/` is a small Spring Boot service for the startup and container labs, and `grandprix/` is Sunday's capstone.

Every session starts with a one-line **banner** that tells you what the JVM decided before your code ran:

```text
🏁 PitWall · race · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 87567
```

That's the JDK build, the garbage collector the JVM chose, the heap limit it picked (a quarter of this laptop's memory, because no `-Xmx` was given), the CPUs it can see and the process id you'll hand to `jcmd`.

> [!KEY] Read the banner before you trust a flag
> It shows what the JVM decided before your code ran. Half of all "my flag did nothing" mysteries are a banner that says something else.

```quiz
? You start PitWall with no `-Xmx`, and the banner says `max heap 4,608 MB`. Where does that number come from?
- PitWall's code asks for the heap size the race needs
+ The JVM picked it: a quarter of the laptop's memory, because no `-Xmx` was given
- It's how much heap the session is using right now
> The banner reports the JVM's own choices, made before `main` ran. "Max heap" is a limit, not what's in use.
```

## The four rules of the pit wall

Every lab follows the same four rules. They're what separates tuning from guessing.

1. **Measure before you change anything.** Run the session, write the number down, and profile it to find *where* the time goes. The profiler is usually surprising.
2. **Change one thing at a time.** Two changes at once give you one number and no idea which change earned it.
3. **Keep the checksum.** Every session ends with a checksum of its results, and a faster version must print the same one. A parser that's quick because it skips half the lines isn't faster, it's broken.
4. **Run it more than once.** A laptop is a noisy test track. The starter's race took 3,714 ms in one terminal run, 3,837 ms inside VS Code and 4,181 ms inside IntelliJ, with the same code. Differences smaller than the spread between runs are noise.

The checksum line looks like this, and it's the same on every machine:

```text
🏁 5 sessions in 3,714 ms · checksum 3209155712bf0a69
```

> [!KEY] "It feels faster" isn't a result
> Write your baseline numbers down before each lab: on paper, in a text file, anywhere. "3,713 ms → 1,093 ms, checksum unchanged" is a result.

## How the labs work

Each lab, which we call a **Lap**, starts from a folder in the repository and ends at a **reference car**: a checkpoint folder with the finished, tested solution. If you fall behind, copy the reference car and carry on with the next lap.

```text
starter/                        Day 1 starts here: PitWall as the team wrote it
checkpoints/02-telemetry/       after Lap 2: the fast parser
checkpoints/05-slow-puncture/   after Lap 5: the leak fixed
checkpoints/06-tyre-wear/       after Lap 6: the garbage gone
checkpoints/08-pit-crew/        after Lap 8: the crew fixed
grandprix/  →  checkpoints/99-grand-prix/   Lap 11, the capstone
```

Each lab page shows its start and reference folders, the number of green tests to expect at the flag, and a "setup sheet" diff of everything the reference car changed. Read the diff *after* you've had a go: it's the answer key, not the instructions.

Labs end with **Purple Sector** challenges. In timing screens, purple marks the fastest sector of anyone on track; these are the harder, optional experiments for when you finish early. Each one has hints and a reference lap, and every reference lap was run for real on the course machine.

## Your toolbox

You'll use these tools all week. All of them are free, and most come inside the JDK.

| Tool | What it does | First used |
|---|---|---|
| `jcmd` | Talks to a running JVM: flags, heap, threads, native memory, heap dumps, JFR | Lap 1 |
| JDK Flight Recorder (JFR) and `jfr view` | Records what the JVM and your code did, with about 1% overhead, and summarises it on the command line | Lap 2 |
| async-profiler | Samples CPU and allocations and draws flame graphs | Lap 2 |
| JMH | Benchmarks small pieces of code without fooling you | Lap 3 |
| GC logs (`-Xlog:gc`) | One line per collection, with pause times | Lap 4 |
| VisualVM, and its VS Code extension | Live heap and thread graphs, heap dumps, thread dumps | Lap 5 |
| JDK Mission Control | A desktop viewer for JFR recordings | Lap 2 |

You'll work in **VS Code** or **IntelliJ IDEA**, whichever you prefer. Every lab gives the steps for both, and the terminal commands work the same in either. [Garage Setup](page:setup) lists what to install.

> [!TAKEAWAYS]
> - **"Fast" means four different things (throughput, latency, footprint and startup)**, and improving one often costs another, so decide which one you're after before you tune.
> - **Percentiles such as p99 and p99.9 show the slow requests that an average hides**, and those are the ones users notice.
> - **JDK 25 is the current long-term-support release**, and it made compact object headers, AOT caches and generational Shenandoah ready for production; JDK 26 and 27 extend AOT caching to every GC and make G1 and compact headers the defaults.
> - **Every tuning step follows the same loop**: measure, change one thing, measure again, and run it more than once because a laptop is a noisy test track.
> - **A faster result only counts if it's still the same result**, which is why every PitWall session prints a checksum that must not change.
> - **PitWall's banner line shows what the JVM chose before your code ran** (JDK build, collector, max heap, CPUs and pid), and it's the first place to look when a flag seems to do nothing.

```quiz
? A product manager says the checkout service "got slower after the upgrade". What do you need before changing any setting?
- A heap dump, because slowness after an upgrade is usually a memory leak
+ Which kind of slow (throughput, latency, footprint or startup), a measurement of it, and a baseline from before the upgrade
- The list of JVM flags the new version deprecated
> Every tuning session starts with the same three answers: slow at what, measured how, compared with what. A heap dump or a flag list might help later, once you know what you're looking for.

? You make PitWall's race session twice as fast, and the checksum at the end changes. What does that tell you?
- The JIT compiled the code differently, so the checksum always moves a little
+ Your change altered the results, so it's a bug until proven otherwise, however fast it is
- The checksum includes the timing, so a faster run gives a different checksum
> The checksum covers the race results, not the time, and it's identical on every machine and every run. If it moves, the code computes something different.

? The starter's race takes 3,714 ms in one run and 3,837 ms in another, with the same code. You change one line and get 3,690 ms. What can you conclude?
- The change made it about 1% faster
- The change made it slower, because 3,690 ms is closer to the first run
+ Nothing yet: the difference is smaller than the spread between identical runs, so you need more runs
> A difference inside the run-to-run noise isn't a result. Run each version several times, or use a benchmark harness such as JMH, before you claim a win.

? A session's banner says `G1 GC · max heap 4,608 MB`, but you passed `-Xmx512m` in your IDE's run configuration. What's the most likely explanation?
+ The flag never reached the JVM: the banner reports what the JVM actually used
- G1 ignores `-Xmx` and sizes the heap itself
- The banner shows the machine's memory, not the heap limit
> The banner is the JVM's own report, so trust it over the run configuration. The usual cause is a flag typed where the program's arguments go; the Shakedown shows where JVM flags belong in each IDE.
```
