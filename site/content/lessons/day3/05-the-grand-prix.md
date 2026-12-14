---
title: "Lap 11 · The Grand Prix: Six Stages, One Stopwatch"
short: The Grand Prix
number: "3.5"
day: 3
kind: lab
minutes: 105
summary: The capstone race. A race-weekend program with six stages takes 11 seconds, and seven problems from the last three days are planted in it, from a JVM flag file to a lock to a missing equals. Measure, profile, fix the most expensive stage first, and keep the checksum. Our pit wall's car finishes in under half a second.
objectives:
  - Read a timing sheet and fix the stage that costs the most first
  - Find CPU, allocation, GC and lock problems with JFR views and a GC log
  - Tell time spent on the CPU from time spent waiting, and fix each kind with the right tool
  - Prove that every optimisation keeps the answer, with tests and a checksum
  - Decide which JVM flags still matter once the code is fixed
start: grandprix
solution: checkpoints/99-grand-prix
---

Race day. `grandprix`, the software for one race weekend, takes 11 seconds, and the race director wants it under one. It reads the cars' radio feed, keeps live timing, simulates pit strategies, archives every lap, radio-checks every sensor and writes the race report, using everything from the last three days.

There are **seven planted problems**: one in each of the six stages, and one in the file of JVM flags. Every one of them is something you've already diagnosed this week. Nobody will tell you where they are; the stopwatch and the telemetry will.

> [!IMPORTANT] Race rules
> 1. **The result must not change.** Every run prints a checksum. If it changes, the car is disqualified. `StageResultsTest` checks each stage on its own, so run `./mvnw test` after every change, and it'll tell you which stage broke.
> 2. **The race distance is fixed.** Don't change the numbers `RaceWeekend.main` passes to the stages: 20 cars, 40 laps, 400 samples a lap, 20,000 strategy simulations and 4,000 radio checks.
> 3. **Everything else is yours**: the code of the six stages and the flags in `race.jvmopts`.
> 4. Work on your own. Your instructor keeps a leaderboard of race times with a valid checksum.

Open the `grandprix` folder in your IDE as its own project, and open its terminal ({{key:terminal}} in IntelliJ IDEA, {{key:vsc-terminal}} in VS Code). You'll run the race from the terminal, because the flags file is part of the race.

## Step 1: Lights out

Build the car and run it:

```console
$ ./mvnw -q -B package
$ java @race.jvmopts -jar target/grandprix.jar
🏁 THE GRAND PRIX · JDK 25.0.5.1+2-LTS · max heap 154 MB · 11 CPUs
   flags: -Xmx160m -XX:+UseSerialGC -XX:TieredStopAtLevel=1

   1 Ingest             913 ms
   2 Live timing        486 ms
   3 Strategy           337 ms
   4 Archive           2231 ms
   5 Team radio        6576 ms
   6 Race report        258 ms

🏆 RACE TIME 11.010 s · checksum 0e716c33c7408dee ✔
   lap 1 · first lap 11.010 s · personal best 11.010 s · 1.0× faster than your first lap
```

`@race.jvmopts` is a Java **argument file**: the `java` launcher reads options from it, one or more per line, as if you'd typed them. `race.jvmopts` holds the flags the previous team left behind:

```text
-Xmx160m
-XX:+UseSerialGC
-XX:TieredStopAtLevel=1
```

Every run adds a line to `laps.csv`, so the last line of the output always compares this lap with your first one and your personal best.

> [!NOTE] Your times will differ
> The packaging step runs the six stage tests against the slow code, so it takes about 10 seconds today; use `-DskipTests` when you only want a new jar, but run the tests before you claim a lap time. Team radio depends on how precisely your operating system wakes a sleeping thread: our two qualifying runs took 6,576 and 6,570 ms, and an earlier session on the same laptop took 5,884 ms. Compare your own runs with each other, not with ours.

## Step 2: Read the timing sheet

| Stage | Time | Share of the race |
|---|---:|---:|
| 5 Team radio | 6,576 ms | 60% |
| 4 Archive | 2,231 ms | 20% |
| 1 Ingest | 913 ms | 8% |
| 2 Live timing | 486 ms | 4% |
| 3 Strategy | 337 ms | 3% |
| 6 Race report | 258 ms | 2% |

This is **Amdahl's law** in a table: the part you don't speed up limits the whole. If you made every stage except Team radio take no time at all, the race would still take 6.6 seconds. Fix only Team radio, and the race should take about 4.5 seconds. So the order of work is set by the stopwatch, not by whichever code looks the worst: **fix the most expensive stage, measure again, repeat**.

```quiz
? Once Team radio is fixed, which stage should you work on next?
- Ingest, because it runs first and every later stage waits for it
+ Archive, because at 2,231 ms it's the most expensive stage left
- Live timing, because it uses threads, like Team radio
> Measure again and take the biggest number. Each stage's time is already its own, so running first doesn't make Ingest count for more.
```

Before you profile, do some arithmetic. Team radio makes 4,000 checks, each one waits 10 ms for an answer, and the stage runs them on 8 threads: 4,000 × 10 ms ÷ 8 = **5 seconds of waiting**, at least. A CPU profiler won't show you any of it, because a sleeping thread isn't on a CPU.

> [!KEY] Do the arithmetic before you profile
> A CPU profiler can't see waiting. Checks × wait ÷ threads gives the least time the waiting can take.

## Step 3: One recording, four views

Record the whole race with JFR's `profile` settings, then ask for the views you used on Day 1 and Day 2:

```console
$ java @race.jvmopts -XX:StartFlightRecording=filename=race.jfr,settings=profile -jar target/grandprix.jar
$ jfr view hot-methods race.jfr
```

```text
                                          Java Methods that Execute the Most

Method                                                                         Samples Percent
------------------------------------------------------------------------------ ------- -------
dev.grandprix.Archive.summarise(List, Archive$LapRef)                               90  25.21%
java.util.ArrayList$Itr.next()                                                      40  11.20%
java.util.HashMap.hash(Object)                                                      24   6.72%
dev.grandprix.LiveTiming.update(TelemetrySample)                                    24   6.72%
java.util.ArrayList$Itr.hasNext()                                                   23   6.44%
dev.grandprix.LiveTiming.lambda$run$0(int, List, int)                               21   5.88%
java.lang.StringConcatHelper.prepend(int, byte, byte[], String, String)             16   4.48%
dev.grandprix.Strategy.run(int, int)                                                11   3.08%
java.util.regex.Pattern$CharPropertyGreedy.match(Matcher, int, CharSequence)         8   2.24%
```

(We trimmed the spaces in the Method column so it fits.) There's no Team radio anywhere in it, as the arithmetic predicted. Now ask where the memory goes:

```console
$ jfr view allocation-by-site race.jfr
```

```text
Method                                                             Allocation Pressure
------------------------------------------------------------------ -------------------
jdk.internal.misc.Unsafe.allocateUninitializedArray0(Class, int)                61.99%
java.lang.Double.valueOf(double)                                                11.10%
java.lang.String.split(char, int, boolean)                                       9.28%
jdk.internal.math.FloatingDecimal.readJavaFormatString(String, int)              5.14%
java.util.regex.Pattern.compile()                                                4.47%
dev.grandprix.Archive.run(List)                                                  3.01%
```

`Unsafe.allocateUninitializedArray0` is a JDK internal, so it doesn't say who called it. Lap 6's flame graph would, but `StringConcatHelper.prepend` in the hot methods is a strong clue: something concatenates strings, and the strings are big.

```console
$ jfr view gc-pauses race.jfr
$ jfr view contention-by-site race.jfr
```

```text
GC Pauses
---------

Total Pause Time: 408 ms

Number of Pauses: 268
...
P95 Pause Time: 19.0 ms
...
Maximum Pause Time: 24.9 ms

No events found for 'Contention by Site'.
```

268 pauses in an 11-second race, and the slowest five percent of them take 19 to 25 ms each. A GC log says which kind they are:

```console
$ java @race.jvmopts -Xlog:gc:file=gc.log -jar target/grandprix.jar
$ grep -c 'Pause Full' gc.log
16
$ grep 'Pause Full' gc.log | head -3
[2.038s][info][gc] GC(65) Pause Full (System.gc()) 118M->82M(154M) 24.369ms
[2.115s][info][gc] GC(66) Pause Full (System.gc()) 82M->82M(154M) 17.471ms
[2.191s][info][gc] GC(67) Pause Full (System.gc()) 82M->82M(154M) 17.495ms
```

Sixteen full collections, all of them requested by the code with `System.gc()`, took 294 ms between them; the 251 young collections took 80 ms. The second and third ones freed nothing at all.

```quiz
? The GC log shows 16 `Pause Full (System.gc())`, and the second and third freed nothing. What does that tell you?
- The heap is too small for the live data
- Young collections are failing, so the JVM falls back to full ones
+ The code asks for full collections that the JVM doesn't need
> The cause in brackets is `System.gc()`, a call in the code, not a heap under pressure. A collection that frees nothing wasn't needed.
```

> [!KEY] An empty view isn't a clean bill of health
> "No events found" means no event crossed the recording's threshold: in the `profile` settings, a `jdk.JavaMonitorEnter` event is recorded only if a thread waits at least 10 ms for a lock (20 ms in `default`). Eight threads that each wait a few microseconds, hundreds of thousands of times, never cross 10 ms once. Lap 8 showed how to lower the threshold.

Before you change any code, fill in a race engineer's board: for each stage, the evidence you have, your suspect, and the lap where you learned to deal with it. Then compare your board with the hints below.

## Step 4: Fix, measure, repeat

Work through the stages from the most expensive. After each fix: run `./mvnw -q -B package` (the tests must pass), race three times, and write the median on your board. Every stage below has hints, and a full answer that folds away; try the hints first.

### Team radio: 6.6 s

> [!HINT] Is it working, or waiting?
> Look at the code: each check is `Thread.sleep(10)`. The CPU has nothing to do; the checks wait in line for one of eight threads. You've met this exact problem in [Lap 8's radio checks](lesson:pit-crew#step-3-ten-thousand-radio-checks).

> [!ANSWER]
> Give every check its own virtual thread. It's a one-line change in `TeamRadio`:
>
> ```java
> try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
> ```
>
> All 4,000 checks now wait at the same time. The stage took 26 to 27 ms in our runs: one 10 ms wait, plus the time to start 4,000 virtual threads and collect their answers. The result is the same, because each check still returns the same answer for the same sensor.

### Archive: 2.2 s

> [!HINT] Count the calls
> `Archive.summarise` is a quarter of all CPU samples, and `ArrayList$Itr.next()` and `hasNext()` are its loop. How many times is `summarise` called, and how many samples does each call read? Then look at the cache: does the second loop ever find anything in it?

> [!HINT] Three problems, three labs
> The cache key is a class with no `equals` or `hashCode`; you diagnosed that in [Lap 5](lesson:slow-puncture). `summarise` reads all 320,000 samples to find the 400 that belong to one lap. And the GC log's 16 full collections come from one line with a comment above it.

> [!ANSWER]
> `Archive` has three problems:
>
> 1. **The cache never hits.** `LapRef` doesn't override `equals` and `hashCode`, so two `LapRef`s for the same lap are different keys. The second loop recomputes all 800 summaries and adds 800 more entries to a cache that only grows.
> 2. **Each summary reads the whole race.** For each of 800 laps, `summarise` checks all 320,000 samples: 256 million checks in each loop.
> 3. **`System.gc()` every 50 stints** forces 16 full collections that the JVM didn't need.
>
> Make the key a record, build every summary in one pass, and delete the `System.gc()`:
>
> ```java
> record LapRef(int car, int lap) {
> }
>
> static long run(List<TelemetrySample> samples) {
>     Map<LapRef, double[]> sums = new HashMap<>();   // [sum of speeds, count]
>     for (TelemetrySample s : samples) {
>         double[] acc = sums.computeIfAbsent(new LapRef(s.car(), s.lap()), k -> new double[2]);
>         acc[0] += s.speed();
>         acc[1]++;
>     }
>     Map<LapRef, Summary> cache = new HashMap<>();
>     sums.forEach((k, acc) -> cache.put(k, new Summary(k.car(), k.lap(), acc[0] / acc[1], (int) acc[1])));
>
>     long h = 0;
>     for (int i = 0; i < samples.size(); i += 400) {
>         var first = samples.get(i);
>         Summary s = cache.get(new LapRef(first.car(), first.lap()));
>         h = h * 31 + s.samples() + Double.hashCode(s.avgSpeed());
>     }
>     for (int i = 0; i < samples.size(); i += 400) {
>         var first = samples.get(i);
>         h = h * 31 + cache.get(new LapRef(first.car(), first.lap())).samples();
>     }
>     return h;
> }
> ```
>
> The averages are the same because each lap's speeds are still added in the same order. Archive took 25 ms in our runs.

### Ingest: 0.9 s

> [!HINT] What runs once per line?
> The allocation view has `Pattern.compile()` and `String.split` in it, and the hot methods have a regex matcher. Read the first lines of the loop in `Ingest.run`: what does `String.matches` do every time you call it? [Lap 3's dyno](lesson:the-dyno) measured four ways to parse this exact line format.

> [!ANSWER]
> For each of 320,000 lines, `Ingest` compiles a regex (`String.matches` does that on every call), checks the line against it, splits the line into 12 strings and splits each of those again, then fills a new `HashMap` with them. Parse the line in one pass from left to right instead:
>
> ```java
> static TelemetrySample parse(String line) {
>     var in = new Cursor(line);
>     try {
>         int car = (int) in.number("car=");
>         int lap = (int) in.number(";lap=");
>         int sector = (int) in.number(";sector=");
>         if (sector < 1 || sector > 3) return null;
>         long t = in.number(";t=");
>         double speed = in.decimal(";speed=");
>         // ... the same for rpm, throttle, brake and the four tyres
>         return new TelemetrySample(car, lap, sector, t, speed, rpm, throttle, brake, fl, fr, rl, rr);
>     } catch (IllegalArgumentException e) {   // NumberFormatException is one too
>         return null;
>     }
> }
> ```
>
> `Cursor` keeps the line and a position, and `number` checks the prefix, finds the next `;` or `/`, and parses the digits in between with `Long.parseLong(line, from, to, 10)`, which doesn't need a substring. The full class is in `checkpoints/99-grand-prix`. Ingest took 148 to 157 ms in our runs, and it's now the slowest stage: the 2.2 million `Double.parseDouble` calls are most of what's left.
>
> A smaller first step is to compile the pattern once into a `static final Pattern`. That removes the compile on every line, but keeps the splits and the map.

### Live timing: 0.5 s

> [!HINT] Who's waiting for whom?
> Eight threads call one `static synchronized` method for every sample, ten times over. Record again with a lower lock threshold, as in [Lap 8's contention scenario](lesson:pit-crew), and look at `contention-by-site` again.

> [!HINT] Don't share
> `LongAdder` fixed Lap 8's counter, but here each update changes four fields of one car together. What if each thread had its own board?

> [!ANSWER]
> With the threshold at 0 ms (`-XX:StartFlightRecording=...,jdk.JavaMonitorEnter#threshold=0ms`), our recording counted **229,658** contended lock entries in `LiveTiming.update`, averaging 0.0166 ms each: far too short for the default threshold, and a lot of them.
>
> Give each timing thread its own board, and merge the eight boards once at the end:
>
> ```java
> static void update(Map<Integer, CarTiming> board, TelemetrySample s) { ... }   // no longer synchronized
>
> var mine = boards[i] = new HashMap<>();
> threads.add(Thread.ofPlatform().start(() -> {
>     for (int round = 0; round < 10; round++) {
>         for (int n = from; n < samples.size(); n += loops) update(mine, samples.get(n));
>     }
> }));
> ...
> for (var mine : boards) {
>     mine.forEach((car, c) -> {
>         CarTiming all = board.computeIfAbsent(car, k -> new CarTiming());
>         all.samples += c.samples;
>         all.laps = Math.max(all.laps, c.laps);
>         all.vmax = Math.max(all.vmax, c.vmax);
>         all.lastT = Math.max(all.lastT, c.lastT);
>     });
> }
> ```
>
> The merge gives the same standings, because a maximum doesn't depend on the order you take it in. Live timing took 57 to 58 ms. The fastest lock is the one you don't need: when threads can work on their own data and combine it at the end, there's nothing to contend for.

### Strategy: 0.34 s

> [!HINT] Look at the types
> `Double.valueOf` is 11% of everything the race allocates. Find the `List<Double>` and the `Double` local, and remember [Lap 6](lesson:tyre-wear).

> [!ANSWER]
> Every lap time is boxed into a `Double`, stored in a `List<Double>` of 50, unboxed again to add them up, and every total is boxed again into a list per plan, found by a `String` key that's built by concatenation for every simulation. Use primitive arrays:
>
> ```java
> double[][] byStops = new double[4][sims];
> int[] counts = new int[4];
> for (int sim = 0; sim < sims; sim++) {
>     int stops = 1 + rnd.nextInt(3);
>     double total = 0;
>     for (int lap = 0; lap < 50; lap++) {
>         int age = lap % (50 / (stops + 1));
>         total += 90.0 + age * 0.06 + rnd.nextDouble() * 0.3 + (age == 0 && lap > 0 ? 21.5 : 0);
>     }
>     byStops[stops][counts[stops]++] = total;
> }
> // then, for stops 1 to 3: copy, Arrays.sort, take the median, keep the best
> ```
>
> The totals are the same, because the laps are added in the same order as before (Lap 6's challenge showed why that matters). The original chose the best plan by walking a `HashMap`, in no particular order; that's safe to replace only because the three medians are never equal, and the tests confirm it. Strategy took 65 to 69 ms.

### Race report: 0.26 s

> [!HINT] How big is the string?
> 20 cars, 40 laps and 25 mini-sectors make 20,000 lines. What does `report += ...` do to a string that's already 800,000 characters long?

> [!ANSWER]
> `+=` on a `String` copies the whole report into a new string every time, so building 20,000 lines copies about 20,000 × 20,000 ÷ 2 lines' worth of characters. That's the 62% of allocation in `allocateUninitializedArray0`. Use one `StringBuilder`, and format each car's top speed once instead of once per line:
>
> ```java
> var report = new StringBuilder(1 << 20);
> for (var s : standings) {
>     String vmax = String.format(Locale.ROOT, "%.1f", s.vmax());
>     for (int lap = 1; lap <= s.laps(); lap++) {
>         for (int mini = 1; mini <= 25; mini++) {
>             report.append("Car ").append(s.car()).append(" lap ").append(lap).append(" mini-sector ").append(mini)
>                   .append(" · vmax ").append(vmax).append('\n');
>         }
>     }
> }
> String text = report.toString();
> ```
>
> The race report took 3 to 4 ms.

> [!WARNING] Keep the `Locale.ROOT`
> While we were building this lap, `RaceReport` called `String.format("%.1f", ...)` without a locale. On a laptop set to German, that prints `334,0` instead of `334.0`, so the checksum changed and the car was disqualified for being in the wrong country. Whenever formatted numbers go into a checksum, a file or another program, give the locale explicitly.

### The flags: `race.jvmopts`

Leave the flags until the code is fixed, then test them the same way as code: one change at a time, three runs each. Here's what flags alone did to the original code, and what they did to our fixed car:

| Flags | Original code | Fixed car |
|---|---:|---:|
| `race.jvmopts` as you found it | 11.010 s | 0.645 s |
| None (the JVM's own choice: G1, a quarter of RAM, tiered JIT) | 8.958 s | 0.432 s |
| `-Xmx1g -XX:+UseParallelGC` | 9.325 s | 0.447 to 0.472 s |

On the original code, the best flags made the race about 1.2 times faster; the code changes made it more than 20 times faster.

A flag can change a program's speed in ways you won't predict. Flags that suit the fixed car didn't suit the broken one: with `-Xmx1g -XX:+UseParallelGC`, Archive took 1,347 ms, against 788 ms with no flags. We checked the obvious suspect, its 16 `System.gc()` calls, in a separate run with a GC log: their pauses added up to 120 ms with Parallel and 110 ms with G1, nowhere near the difference. So measure flags on the code you have, after you've fixed it.

```quiz
? With `-Xmx1g -XX:+UseParallelGC`, the original Archive took 1,347 ms, against 788 ms with no flags. What should you take from that?
- Parallel GC is slower than G1 for every program
- The 16 `System.gc()` calls explain the difference
+ A flag's effect depends on the code it runs, so measure flags after the code is fixed
> The `System.gc()` pauses added up to only 110 to 120 ms, nowhere near the difference. The same flags behave differently on different code.
```

## Step 5: Parc fermé

When you're happy with your car:

1. Run `./mvnw -q -B package`. All six stage tests must pass.
2. Race three times, and take the median.
3. Report your race time and checksum to the leaderboard.

Our pit wall's car, `checkpoints/99-grand-prix`, on the same laptop as the first run:

```console
$ java @race.jvmopts -jar target/grandprix.jar
🏁 THE GRAND PRIX · JDK 25.0.5.1+2-LTS · max heap 910 MB · 11 CPUs
   flags: -Xmx1g -XX:+UseParallelGC

   1 Ingest             157 ms
   2 Live timing         57 ms
   3 Strategy            66 ms
   4 Archive             25 ms
   5 Team radio          27 ms
   6 Race report          4 ms

🏆 RACE TIME 0.467 s · checksum 0e716c33c7408dee ✔
   lap 1 · first lap 0.467 s · personal best 0.467 s · 1.0× faster than your first lap
```

Its next two runs took 0.472 s and 0.447 s. Here's the whole debrief:

| Stage | Before | After | The problem | Where you learned it |
|---|---:|---:|---|---|
| Team radio | 6,576 ms | 27 ms | Waiting work on 8 platform threads | Lap 8 |
| Archive | 2,231 ms | 25 ms | A key without `equals`, a scan per lap, `System.gc()` | Laps 5, 4 |
| Ingest | 913 ms | 157 ms | A regex compiled per line, splits and a map | Laps 2, 3 |
| Live timing | 486 ms | 57 ms | Eight threads on one lock | Lap 8 |
| Strategy | 337 ms | 66 ms | Boxing in `List<Double>` | Lap 6 |
| Race report | 258 ms | 4 ms | `+=` on a growing `String` | Lap 6 |
| Flags | | | C1 only, a small heap, Serial GC | Laps 4, 7 |
| **Race** | **11.010 s** | **0.467 s** | | **About 24 times faster** |

> [!KEY] The code made it fast, not the flags
> Flags alone made the original race about 1.2 times faster; fixing the code made it more than 20 times faster. Fix the code first, then measure the flags.

## ✅ Done when

- [ ] Your race prints `checksum 0e716c33c7408dee ✔`, and `./mvnw -q -B package` passes all six tests.
- [ ] Your race time is under 1 second. Ours was 0.447 to 0.472 s.
- [ ] For each change you made, you can name the evidence that led you to it: a stage time, a JFR view, a GC log line or a lock count.
- [ ] Every flag left in `race.jvmopts` is one you measured and can explain.

## 🟣 Purple Sector challenges

> [!CHALLENGE] Which flag was the brake?
> With your fixed code, the starter flags made the race about 40% slower (0.645 s against 0.447 to 0.472 s). Find out which of the three flags did it, and by how much. You're done when you have a table of race times for each starter flag on its own, from interleaved runs, and can say why the guilty flag hurts.
>
> > [!HINT] Change one thing at a time
> > Start from `-Xmx1g -XX:+UseParallelGC` and swap in one starter flag per run: `-Xmx160m` instead of `-Xmx1g`, `-XX:+UseSerialGC` instead of Parallel, or add `-XX:TieredStopAtLevel=1`. Run the four variants in turn, five rounds, so that a noisy minute hits all of them.
>
> > [!HINT] Look at the stages that compute
> > Compare Ingest and Strategy between the variants. Which tier of the JIT did [Lap 7](lesson:hot-laps) say produces the fastest code?
>
> > [!ANSWER]
> > Five interleaved rounds on the fixed car, race time in seconds:
> >
> > | Variant | Race times | Median | Ingest | Strategy |
> > |---|---|---:|---|---|
> > | `-Xmx1g -XX:+UseParallelGC` | 0.448, 0.544, 0.490, 0.445, 0.451 | 0.451 | 147 to 191 ms | 65 to 70 ms |
> > | `-Xmx160m` instead | 0.507, 0.450, 0.440, 0.440, 0.441 | 0.441 | 149 to 152 ms | 66 to 87 ms |
> > | `-XX:+UseSerialGC` instead | 0.569, 0.460, 0.461, 0.462, 0.467 | 0.462 | 150 to 170 ms | 65 to 78 ms |
> > | `+ -XX:TieredStopAtLevel=1` | 0.687, 0.634, 0.656, 0.641, 0.643 | **0.643** | **242 to 275 ms** | **93 to 101 ms** |
> >
> > The heap size and the collector make no difference you can measure: the fixed car allocates so little that it hardly needs a collector. `TieredStopAtLevel=1` is the brake. It stops the JIT at tier 1, so C1 compiles the hot code but C2 never gets to, and the code that does real work, parsing in Ingest and arithmetic in Strategy, runs 1.4 to 1.7 times slower. It's a flag for short-lived processes where C2's compile time never pays off; a race of 400 ms is long enough for C2 to win.

> [!CHALLENGE] A formation lap for the race
> In [Lap 9](lesson:formation-lap) an AOT cache halved a service's startup. The race is short, so part of it runs before the JIT has warmed up. Train an AOT cache with your race and see whether the race gets faster. You're done when you have race times with and without the cache, from interleaved runs, and can say what the cache gives a program that's already running when the stopwatch starts.
>
> > [!HINT] The same flags in training and in the race
> > The cache must be trained with the same collector it runs with. Put `-XX:AOTCacheOutput=race.aot` next to your race flags for one run, then use `-XX:AOTCache=race.aot`.
>
> > [!HINT] What's in the cache
> > The race time starts in `main`, after the JVM has started, so a faster JVM startup doesn't count. Since JDK 25 (JEP 515), the cache also holds the method profiles from the training run.
>
> > [!ANSWER]
> > Train once, then race:
> >
> > ```console
> > $ java -Xmx1g -XX:+UseParallelGC -XX:AOTCacheOutput=race.aot -jar target/grandprix.jar
> > ...
> > AOTCache creation is complete: race.aot 15892480 bytes
> > $ java -Xmx1g -XX:+UseParallelGC -XX:AOTCache=race.aot -jar target/grandprix.jar
> > ```
> >
> > Five interleaved rounds each:
> >
> > | Variant | Race times (s) | Median |
> > |---|---|---:|
> > | No cache | 0.448, 0.544, 0.490, 0.445, 0.451 | 0.451 |
> > | `-XX:AOTCache=race.aot` | 0.490, 0.412, 0.397, 0.410, 0.385 | **0.410** |
> >
> > About 9% off the median, with no code change. JVM startup isn't part of the race time, so the gain comes from inside the race: the classes each stage needs are already loaded and linked when it first needs them, and the JIT can start from the training run's profiles instead of collecting its own. The cache is 15.9 MB, about a quarter of PitWall API's: a small program has less to cache, and gains less. To put `-XX:AOTCache` in `race.jvmopts`, give the cache file's path relative to the folder you race from.

> [!TAKEAWAYS]
> - **Fix the most expensive stage first, then measure again**: one stage was 60% of the race, and no amount of work on the others could have made up for it.
> - **A CPU profile only shows time on the CPU**, so waiting (sleeps, I/O, locks held for microseconds) needs arithmetic, lock events with a lower threshold, or a thread dump.
> - **Every planted problem was a pattern you'd already seen**: work that's mostly waiting on a small pool, a key without `equals`, a scan inside a loop, a regex per line, a shared lock, boxing, `+=` on a `String`.
> - **The checksum and the stage tests are what make optimising safe**: an optimisation that changes the answer is a bug, and a test tells you which stage broke.
> - **Fix the code first and the flags last**: flags made the original 1.2 times faster, the code made it more than 20 times faster, and only one flag still mattered afterwards.

```quiz
? Team radio takes 6.6 s, but it doesn't appear anywhere in `jfr view hot-methods`. Why?
- JFR doesn't sample code that runs in an `ExecutorService`
+ Its threads spend almost all their time asleep in `Thread.sleep`, and execution samples only see threads that are running Java code
- The stage is too fast to sample
> Waiting doesn't use a CPU, so a CPU profile can't see it. The arithmetic (4,000 × 10 ms ÷ 8 threads) shows it.

? `Archive` has a cache, but its second loop recomputes every summary. What's the cause?
- `HashMap` doesn't allow a key to be looked up twice
+ The key class `LapRef` doesn't override `equals` and `hashCode`, so a new `LapRef` for the same lap never finds the old entry
- `System.gc()` clears the cache
> A record gets `equals` and `hashCode` from its components. The same bug is behind Lap 5's leak: a map that only grows.

? `jfr view contention-by-site` printed "No events found", yet eight threads share one `synchronized` method. What should you conclude?
- There's no contention
+ Nothing crossed the recording's threshold (10 ms in `profile`). Short waits need a lower threshold or a different tool before you can say anything
- JFR can't record `synchronized` blocks
> With the threshold at 0 ms, the same race recorded 229,658 contended entries averaging 0.0166 ms.

? Once all six stages were fixed, which of the starter flags still made a measurable difference?
- `-Xmx160m`, because a small heap means more collections
- `-XX:+UseSerialGC`, because it pauses for longer
+ `-XX:TieredStopAtLevel=1`, because C2 never compiled the hot code
> The fixed car allocates so little that the heap size and collector hardly matter. The JIT tier does.
```
