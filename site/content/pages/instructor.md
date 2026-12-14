---
title: The Race Engineer's Guide
eyebrow: For instructors
summary: How to run the JVM Grand Prix in three days. The timetable, what to prepare the week before, what to demo live, where students get stuck in each lab, and how to run the Grand Prix leaderboard.
---

The race engineer doesn't drive the car. They watch the data, call the strategy and tell the driver what to try next. That's your job for three days. This guide has everything that isn't for students: the timetable, the preparation, the live demos, and where each lab tends to go wrong.

## The course at a glance

- **Three days, 19 sessions**: 7 briefings (handouts you present), 11 labs and one setup session (Lap 0).
- **About 5 to 5½ hours of planned content a day**, which leaves room for breaks, questions, and labs that run long.
- **Every number in the lessons comes from a real run** on one laptop (11 CPUs, JDK 25.0.5.1). Students' numbers will differ, and that's a lesson in itself: compare their runs with each other, never with the page.
- **One deck per day** on [the Slides page](page:slides), with speaker notes, following the lessons in order.

## Timetable

The times below assume a 9:00 start. Every day keeps half an hour of slack at the end: use it for a lab that overruns or for Purple Sector challenges.

### Day 1 · Free Practice

| Time | Session | Minutes |
|---|---|---:|
| 9:00 | [1.1 Lights Out](lesson:lights-out) | 25 |
| 9:25 | [1.2 Lap 0 · Shakedown](lesson:shakedown) | 30 |
| 9:55 | [1.3 Inside the Engine Bay](lesson:inside-the-engine-bay) | 35 |
| 10:30 | Break | 15 |
| 10:45 | [1.4 Lap 1 · The Engine Bay](lesson:engine-bay) | 50 |
| 11:35 | [1.5 Telemetry First](lesson:telemetry-first) | 35 |
| 12:10 | Lunch | 60 |
| 13:10 | [1.6 Lap 2 · Telemetry](lesson:telemetry) | 75 |
| 14:25 | Break | 15 |
| 14:40 | [1.7 Lap 3 · The Dyno](lesson:the-dyno) | 60 |
| 15:40 | Slack, challenges, questions | 50 |

### Day 2 · Qualifying

| Time | Session | Minutes |
|---|---|---:|
| 9:00 | Recap: each table says one thing they measured yesterday | 10 |
| 9:10 | [2.1 Garbage Collectors](lesson:garbage-collectors) | 40 |
| 9:50 | [2.2 Lap 4 · Pit-Stop Strategy](lesson:pit-stop-strategy) | 60 |
| 10:50 | Break | 15 |
| 11:05 | [2.3 Lap 5 · The Slow Puncture](lesson:slow-puncture) | 75 |
| 12:20 | Lunch | 60 |
| 13:20 | [2.4 Lap 6 · Tyre Wear](lesson:tyre-wear) | 60 |
| 14:20 | [2.5 The JIT](lesson:the-jit) | 35 |
| 14:55 | Break | 15 |
| 15:10 | [2.6 Lap 7 · Hot Laps](lesson:hot-laps) | 50 |
| 16:00 | Slack, challenges, questions | 30 |

### Day 3 · Race Day

| Time | Session | Minutes |
|---|---|---:|
| 9:00 | Recap | 10 |
| 9:10 | [3.1 Threads Under Pressure](lesson:threads-under-pressure) | 35 |
| 9:45 | [3.2 Lap 8 · The Pit Crew](lesson:pit-crew) | 75 |
| 11:00 | Break | 15 |
| 11:15 | [3.3 Lap 9 · The Formation Lap](lesson:formation-lap) | 45 |
| 12:00 | Lunch | 60 |
| 13:00 | [3.4 Lap 10 · Parc Fermé](lesson:parc-ferme) | 50 |
| 13:50 | Break | 10 |
| 14:00 | [3.5 Lap 11 · The Grand Prix](lesson:the-grand-prix) | 105 |
| 15:45 | The podium: leaderboard and solution walk-through | 15 |
| 16:00 | [3.6 The Chequered Flag](lesson:chequered-flag) | 20 |
| 16:20 | Questions and certificates | 10 |

## The week before

1. **Send students [Garage Setup](page:setup)** and ask them to finish it before Day 1, on a good network. Its step 5 downloads every library the course needs; class Wi-Fi is where setups go to die.
2. **Run the setup yourself on the machine you'll present from**, including `scripts/preflight.sh` and `scripts/verify-all.sh`. Every project must end with ✅.
3. **Pull the Docker images** for Lap 10 (`eclipse-temurin:25-jdk` and `eclipse-temurin:25-jre`), and build `pitwall-api`'s image once, so the live demo doesn't download anything.
4. **Install JDK 27** if you want to show the challenges that compare JDK 25 and 27 (G1 everywhere, `MaxRAM` removed, the AOT cache for ZGC).
5. **Know the checkpoints.** A student who falls behind can start any lab from the folder in its "Start from" box:

| Folder | What it contains | Start of |
|---|---|---|
| `starter` | PitWall as the course begins | Laps 1, 2 |
| `dyno` | The JMH benchmarks | Lap 3 |
| `checkpoints/02-telemetry` | Lap 2 done: the new parser and `int` keys | Laps 4, 5 |
| `checkpoints/05-slow-puncture` | Lap 5 done: the leak fixed | Lap 6 |
| `checkpoints/06-tyre-wear` | Lap 6 done: no boxing in the strategy engine | Laps 7, 8 |
| `checkpoints/08-pit-crew` | Lap 8 done: the pit crew fixed | Lap 10's garage |
| `pitwall-api` | The Spring Boot service, with its Dockerfile | Laps 9, 10 |
| `grandprix` | The capstone, unfixed | Lap 11 |
| `checkpoints/99-grand-prix` | The capstone, fixed | (the answer) |

## Running the room

- **Measure first, every time.** Before any fix, ask a student to read their baseline out loud. The habit matters more than any single flag.
- **Collect numbers on a shared board.** Each table posts its before and after for each lab. The spread between laptops starts the conversation about noise better than any slide.
- **Predict before you run.** For anything with an answer (which collector wins, which benchmark is slowest, what a container's heap will be) take a show of hands first. Wrong predictions are where the learning is.
- **The answers fold away.** Every hint and answer is on the page, behind a click. Encourage hints first, but don't police it: a student who reads the answer and then explains it to their neighbour has still learned it.

## Lap notes: where students get stuck

**Lap 0 · Shakedown.** Almost every problem is a `java` on the PATH that isn't 25. `java -version` in the IDE's terminal, not just the system one, settles it. On Windows, run the scripts from Git Bash.

**Lap 1 · The Engine Bay.** Students look at `-Xmx` and expect the process to use that much. The point of the lap is the gap between heap and RSS; make them say the RSS number out loud.

**Lap 2 · Telemetry.** async-profiler doesn't run on Windows; the lab's hint sends those students to JFR's views and JDK Mission Control instead. The checksum must stay `3209155712bf0a69`: if it changes, the parser skips or misreads something.

**Lap 3 · The Dyno.** Benchmarks take time. Let students run one benchmark class at a time, not the whole jar, or they'll sit through the full suite.

**Lap 4 · Pit-Stop Strategy.** Results move between runs, sometimes a lot. Ask for two runs of at least two collectors before anyone declares a winner.

**Lap 5 · The Slow Puncture.** The leak takes a while to kill the pit lane with `-Xmx256m`; that's deliberate. Make sure students can say why "heap after GC" climbing is the signal and "heap used" isn't.

**Lap 6 · Tyre Wear.** The "Why not just `+=`?" challenge fails a test by one unit in the last place: it's a lesson about summation order, not a bug in the test.

**Lap 7 · Hot Laps.** Output from `-XX:+PrintCompilation` is interleaved with the program's own output; grep for the method names the lab gives.

**Lap 8 · The Pit Crew.** Two JFR events have thresholds that hide this lab's problems: `jdk.JavaMonitorEnter` (10 ms in `profile`, 20 ms in `default`) and `jdk.VirtualThreadPinned` (20 ms). The lab shows how to lower them; point at that when a student says "JFR found nothing". The contention timings vary widely with laptop load: report ranges, not single runs.

**Lap 9 · The Formation Lap.** The AOT cache must be trained and used with the same JDK, class path and collector. Most "the cache did nothing" reports are a fat jar instead of the extracted one, or a different collector. `-XX:AOTMode=on` makes a mismatch fail loudly.

**Lap 10 · Parc Fermé.** Two things differ by host:

- **Transparent huge pages.** The malloc-arena effect in Step 7 needs THP set to `always`, as in Docker Desktop's VM. On a Linux host with `madvise`, the Step 6 budget may survive without a fix. That's a good discussion, not a failure: ask them to measure their RSS and explain it.
- **No Docker.** Students without Docker can do Steps 1 and 2 on JDK 25 with `-XX:ActiveProcessorCount` and `-XX:MaxRAM` (not on JDK 27, which removed `MaxRAM`), and read along for the rest.

**Lap 11 · The Grand Prix.** See below.

## Running the Grand Prix

The capstone works best as a race with a visible leaderboard.

1. **Brief for five minutes**: the rules, the checksum, the stage tests. Then let them go. Everyone races their own car.
2. **Keep a leaderboard** on a whiteboard or a shared sheet: name, race time (the median of three runs), checksum. A time without `0e716c33c7408dee ✔` doesn't count.
3. **Call a "safety car" at 45 minutes**: anyone who hasn't fixed Team radio yet gets the first hint read out to the room. It's 60% of the race, and nothing else matters until it's fixed.
4. **Watch for disqualifications.** A changed checksum usually means a stage now gives a different answer: `./mvnw test` names the stage. The usual suspects are Strategy (adding the lap times in a different order changes the total) and Live timing (a merge that isn't a maximum).
5. **The podium**: put the top three times up, ask each of them to name their biggest single win and the evidence that led to it, then walk through the debrief table at the end of the lab.

Our reference solution finishes in 0.447 to 0.472 s on the laptop the lessons were written on, against 11.010 s for the original. Students regularly get close; anyone under a second has done every stage.

> [!TIP]
> Team radio's time depends on how precisely the operating system wakes sleeping threads, so it varies between laptops and between runs (5.9 to 6.6 s on ours). Compare each student's improvement, not their raw first lap.

## Changing the course

Every page is a Markdown file under `site/content/`; `site/CONTENT_GUIDE.md` has the conventions. Before you change a number in a lesson, rerun the command on your own machine and quote what you get: students will run it too.
