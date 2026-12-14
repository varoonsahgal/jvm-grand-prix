---
title: "Lap 6 · Tyre Wear: Cut Allocation Pressure"
short: Tyre Wear
number: "2.4"
day: 2
kind: lab
minutes: 60
summary: The strategy engine allocates 2.7 GB to simulate one round of races. Find every allocation site with JFR and an allocation flame graph, replace boxed lists with primitive arrays and string keys with small ints, and get the same answer with 22 times less garbage.
objectives:
  - Measure how much a piece of code allocates, per round and per operation
  - Find the classes and the call sites that allocate the most with `jfr view allocation-by-class` and `allocation-by-site`
  - Read an async-profiler allocation flame graph
  - Replace boxed collections and string keys with primitive arrays and packed ints
  - Use a pinned test to prove an optimisation didn't change the answer
start: checkpoints/05-slow-puncture
solution: checkpoints/06-tyre-wear
---

A tyre doesn't fail all at once. It loses a little grip every lap, and the lap times creep up. Allocation pressure works the same way: no single `new` is expensive, but a hot loop that creates a few kilobytes of objects per pass ends up spending its time making objects instead of doing its job.

PitWall's `strategy` session picks a pit strategy for every car. For each of the 20 cars it simulates the race 40,000 times with a random number of stops and random tyre compounds, then recommends the strategy with the best median race time. The engineers want it fast enough to rerun every lap. Today it takes almost a second.

Start from your Lap 5 result or `checkpoints/05-slow-puncture`. The strategy code is the same as in the starter.

## Step 1: Take a baseline, and pin the answer

Build, then run the session from the terminal:

```console
$ ./mvnw -q -B package
$ java -jar target/pitwall.jar strategy
🏁 PitWall · strategy · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 32301
🧮 Round 1: 800,000 races simulated in   936 ms · allocated  2,707 MB · 15 GCs
🧮 Round 2: 800,000 races simulated in   765 ms · allocated  2,708 MB · 13 GCs
🧮 Round 3: 800,000 races simulated in   756 ms · allocated  2,708 MB · 13 GCs

🛞 Recommended strategies
   #1   2-stop SSS    median race 1:32:48.760
   #4   1-stop HH     median race 1:35:09.181
   #5   2-stop SSS    median race 1:34:23.039
   #7   1-stop HH     median race 1:34:43.273
   #10  2-stop SSS    median race 1:34:11.094
   … and 15 more · checksum fb95b4e2d9f4dd2b
```

Each round simulates 800,000 races and allocates **2,707 MB** to do it. That's about 3.5 KB of objects per simulated race. The session measures it with `ThreadMXBean.getThreadAllocatedBytes`, which counts every byte the thread allocates, so the number is exact, not sampled.

Write down two things before you change any code:

- **The checksum, `fb95b4e2d9f4dd2b`.** It covers every car's recommended strategy and the exact bits of its median race time. Whatever you change, it must stay the same.
- **The test that pins it.** Open `StrategyEngineTest`. It runs one car and checks the result down to the last bit of a `double`:

```java
static final String EXPECTED_STRATEGY = "1-stop HH";
static final double EXPECTED_MEDIAN = 5625.2238075694895;
```

> [!KEY] Pin before you tune
> A performance change that changes the answer isn't an optimisation, it's a different program. Before you touch a hot path, write a test that pins what it produces today. This one has already caught a mistake you'll meet in the challenges.

## Step 2: Is it the GC?

Fifteen GCs in under a second sounds like the problem. Check how long they took. Run the **Lap 6 · Strategy (JFR allocation)** configuration in VS Code's Run and Debug view ({{key:vsc-run-view}}) or IntelliJ's run configurations, or from the terminal:

```console
$ java -XX:StartFlightRecording=filename=lap6.jfr,settings=profile -jar target/pitwall.jar strategy
...
🧮 Round 1: 800,000 races simulated in   959 ms · allocated  2,700 MB · 14 GCs
🧮 Round 2: 800,000 races simulated in 1,021 ms · allocated  2,690 MB · 10 GCs
🧮 Round 3: 800,000 races simulated in   742 ms · allocated  2,690 MB · 9 GCs
$ jfr view gc lap6.jfr
                                    Garbage Collections

Start    GC ID Type                       Heap Before GC Heap After GC Longest Pause
-------- ----- -------------------------- -------------- ------------- -------------
21:33:21     0 Young Garbage Collection          49.1 MB        4.5 MB       1.50 ms
21:33:21     1 Young Garbage Collection         132.5 MB        4.6 MB       1.34 ms
21:33:21     2 Young Garbage Collection         172.6 MB        4.6 MB       1.20 ms
21:33:21     3 Young Garbage Collection         172.6 MB        5.1 MB       1.04 ms
21:33:21     4 Young Garbage Collection         173.1 MB        5.4 MB       1.03 ms
21:33:21     5 Young Garbage Collection         169.4 MB        4.3 MB      0.971 ms
21:33:21     6 Young Garbage Collection         208.3 MB        5.1 MB       1.11 ms
```

(The first 7 of 33 rows, with the `Type` column trimmed.) After the first, every collection starts with 130 to 305 MB of heap and leaves **4 to 6 MB** alive. The pauses take about **1 ms**: across all three rounds, the 33 collections paused for 32 ms in total, and the longest took 3.7 ms. That's about 1% of the run.

This is the generational hypothesis from [the GC lesson](lesson:garbage-collectors) at its best: nearly everything dies young, so a young collection has almost nothing to copy.

```quiz
? Each collection starts with 130 to 305 MB of heap. Why does it pause for only about 1 ms?
+ A young collection copies only what's alive, and only 4 to 6 MB is
- G1 frees the dead objects concurrently, after the pause
- The heap is so large that G1 skips most of it
> The cost of a young collection follows what survives, not what died. Here almost nothing survives.
```

So the collector isn't the problem, and changing collectors or heap sizes won't fix it. The time goes into *making* 3.5 KB of objects per race: allocating them, filling them in, and following pointers to read them back. The way to win is to allocate less.

> [!KEY] Cheap to collect isn't cheap to create
> The pauses were about 1% of the run, so tuning the collector can't win much. The cost is in making the objects, so allocate fewer.

## Step 3: Find what's being allocated

The recording you just made has allocation samples. Ask it which classes take the most:

```console
$ jfr view allocation-by-class lap6.jfr
                                  Allocation by Class

Object Type                                                   Allocation Pressure
------------------------------------------------------------- -------------------
java.lang.Double                                                           57.82%
java.lang.Object[]                                                         21.30%
dev.pitwall.strategy.Compound[]                                             9.27%
java.util.stream.ReferencePipeline$3                                        4.18%
byte[]                                                                      1.40%
java.lang.String                                                            1.37%
java.util.stream.ReferencePipeline$Head                                     1.08%
...
```

Then where they're allocated:

```console
$ jfr view allocation-by-site lap6.jfr
                                  Allocation by Site

Method                                                        Allocation Pressure
------------------------------------------------------------- -------------------
java.lang.Double.valueOf(double)                                           57.82%
java.util.Arrays.copyOf(Object[], int)                                     13.37%
dev.pitwall.strategy.Compound.values()                                      9.27%
java.util.ArrayList.grow(int)                                               7.93%
java.util.stream.ReferencePipeline.map(Function)                            4.18%
java.util.stream.StreamSupport.stream(Spliterator, boolean)                 1.08%
...
```

More than half the bytes are `Double` objects made by `Double.valueOf`: **boxing**, a `double` wrapped in an object so it can go into a collection. Most of the rest is `Object[]` from `ArrayList` growing its backing array. Note that these are *sampled* percentages: JFR records a sample of allocations, weighted by size, so treat them as proportions, not exact counts.

`allocation-by-site` names the JDK method that allocated, not your code that called it. To see the callers, make an allocation flame graph with async-profiler. This one ran with fewer simulations to keep the graph small:

```console
$ java -agentpath:/opt/homebrew/opt/async-profiler/lib/libasyncProfiler.dylib=start,event=alloc,file=strategy-alloc.html \
    -jar target/pitwall.jar strategy --sims 20000
```

![An async-profiler allocation flame graph of the strategy session. Under StrategyEngine.recommend, the widest frame is Double.valueOf allocating java.lang.Double; next to it, ArrayList.add calls ArrayList.grow, which calls Arrays.copyOf to allocate Object[]; on the right, a stack of java.util.stream frames.](/assets/img/screenshots/flame-strategy-alloc.png "Every frame is under StrategyEngine.recommend. Width is bytes allocated.")

In an allocation flame graph, width is bytes allocated, not time, and the top frame of each tower is the class that was allocated.

Read it from the bottom: everything is under `StrategyEngine.recommend`. The widest tower is `Double.valueOf` making `java.lang.Double`. Next is `ArrayList.add` → `grow` → `Arrays.copyOf` making `Object[]`. On the right is a stack of `java.util.stream` frames: the code builds a stream for every race.

```quiz
? In this flame graph, the `Double.valueOf` tower is the widest. What does that tell you?
+ More bytes are allocated under `Double.valueOf` than under any other frame
- `Double.valueOf` is where the session spends most of its CPU time
- `Double.valueOf` is called more often than any other method
> In an allocation flame graph, width is bytes allocated. It says nothing directly about time or call counts.
```

## Step 4: Read the code

Open `StrategyEngine.recommend` ({{key:vsc-symbol}} in VS Code, or {{key:go-to-symbol}} in IntelliJ). This is one simulated race, which runs 40,000 times per car:

```java
for (int sim = 0; sim < sims; sim++) {
    int stops = 1 + rnd.nextInt(3);
    List<Compound> plan = new ArrayList<>();
    for (int s = 0; s <= stops; s++) plan.add(Compound.values()[rnd.nextInt(3)]);
    List<Integer> pitLaps = new ArrayList<>();
    for (int s = 1; s <= stops; s++) pitLaps.add(s * laps / (stops + 1));

    List<Double> lapTimes = new ArrayList<>();
    int stint = 0;
    int tyreAge = 0;
    for (int lap = 1; lap <= laps; lap++) {
        Optional<Integer> pitThisLap = pitLaps.contains(lap) ? Optional.of(lap) : Optional.empty();
        if (pitThisLap.isPresent()) {
            stint++;
            tyreAge = 0;
        }
        Compound c = plan.get(stint);
        double fuel = (laps - lap) * 0.035;
        Double lapTime = basePaceSeconds + c.paceOffsetSeconds + c.wearPerLapSeconds * wearFactor * tyreAge
                + fuel + rnd.nextDouble() * 0.3 + (pitThisLap.isPresent() ? PIT_LOSS_SECONDS : 0);
        lapTimes.add(lapTime);
        tyreAge++;
    }
    double raceTime = lapTimes.stream().mapToDouble(Double::doubleValue).sum();

    String key = stops + "-stop " + plan.stream().map(c -> c.name().substring(0, 1)).reduce("", String::concat);
    raceTimesByStrategy.computeIfAbsent(key, k -> new ArrayList<>()).add(raceTime);
}
```

It reads well, and every line of it allocates. Find each source in the profile:

| Code | What it allocates per race |
|---|---|
| `List<Double> lapTimes` and `Double lapTime` | 60 boxed `Double`s, plus the list's `Object[]`, which grows 5 times on the way to 60 |
| `Compound.values()` | a new copy of the enum's array every time it's called: `values()` always returns a fresh array |
| `plan`, `pitLaps` | two more small lists |
| `lapTimes.stream()...sum()` | a stream pipeline, just to add up 60 numbers |
| `String key = ...` | another stream, a one-letter `String` per stint, a concatenated `String` per step of `reduce`, and the final key |
| `.add(raceTime)` | one more `Double` per race, kept in a growing list per strategy |

You measured the cost of the first row in [The Dyno](lesson:the-dyno): summing 60 boxed lap times took about 20 times longer than a `double[]` and allocated 2,360 bytes, and escape analysis (the JIT skipping an allocation that never leaves its method) couldn't remove a box that's stored in a collection. Here it happens 800,000 times a round.

> [!KEY] Boxed collections are the usual culprit
> A `List<Double>` costs an object per element plus a growing `Object[]`. In a loop that runs 800,000 times a round, that's most of the garbage.

```quiz
? Which line of the old loop makes the `Object[]` that grows 5 times per race?
+ `lapTimes.add(lapTime)`, as the list grows on the way to 60 lap times
- `Compound.values()`, which copies the enum's array
- `pitLaps.contains(lap)`, which scans the list
> `ArrayList.add` calls `grow`, which calls `Arrays.copyOf` to make a bigger `Object[]`. `Compound.values()` allocates too, but a `Compound[]`.
```

## Step 5: Use primitives, and allocate once

Each change below follows from a row of the table. Rewrite the top of `recommend` so the scratch arrays are allocated **once per call**, not once per race, and reused:

```java
static final int MAX_STINTS = 4;
static final Compound[] COMPOUNDS = Compound.values();   // copy the array once, not 2 to 4 times per race

public Recommendation recommend(int car, double basePaceSeconds, long seed) {
    var rnd = new SplittableRandom(seed);
    // some drivers are hard on their tyres, some are gentle
    double wearFactor = 0.6 + (car % 5) * 0.2;

    // a strategy id packs the stop count and up to four compounds into one int (see describe)
    int ids = 4 * 81;
    double[][] timesByStrategy = new double[ids][];
    int[] counts = new int[ids];
    int[] plan = new int[MAX_STINTS];
    boolean[] pitLap = new boolean[laps + 1];
    double[] lapTimes = new double[laps];
```

Then the race loop works on those arrays. Pit laps become a `boolean[]` lookup instead of `List.contains` and an `Optional`, and a lap time is a `double` stored in a `double[]`:

```java
    for (int sim = 0; sim < sims; sim++) {
        int stops = 1 + rnd.nextInt(3);
        for (int s = 0; s <= stops; s++) plan[s] = rnd.nextInt(3);
        int id = encode(stops, plan);
        Arrays.fill(pitLap, false);
        for (int s = 1; s <= stops; s++) pitLap[s * laps / (stops + 1)] = true;

        int stint = 0;
        int tyreAge = 0;
        for (int lap = 1; lap <= laps; lap++) {
            boolean pit = pitLap[lap];
            if (pit) {
                stint++;
                tyreAge = 0;
            }
            Compound c = COMPOUNDS[plan[stint]];
            double fuel = (laps - lap) * 0.035;
            double lapTime = basePaceSeconds + c.paceOffsetSeconds + c.wearPerLapSeconds * wearFactor * tyreAge
                    + fuel + rnd.nextDouble() * 0.3 + (pit ? PIT_LOSS_SECONDS : 0);
            lapTimes[lap - 1] = lapTime;
            tyreAge++;
        }
        // DoubleStream.sum() uses compensated summation: a plain += loop gives a (very slightly) different answer
        double raceTime = Arrays.stream(lapTimes).sum();

        double[] times = timesByStrategy[id];
        if (times == null) times = timesByStrategy[id] = new double[16];
        if (counts[id] == times.length) times = timesByStrategy[id] = Arrays.copyOf(times, times.length * 2);
        times[counts[id]++] = raceTime;
    }
```

Note the order of the random draws. The new code calls `rnd.nextInt` and `rnd.nextDouble` in exactly the same order as the old code, so the same seed gives the same 40,000 races. Change the order and every result changes, and the checksum will tell you.

```quiz
? Why must the new loop draw its random numbers in the same order as the old one?
+ So the same seed gives the same 40,000 races, and the checksum can stay the same
- `SplittableRandom` is faster when its methods are called in a fixed order
- It doesn't matter: the medians come out the same in any order
> A seeded generator gives the same sequence of numbers, but each draw goes to whichever call asks next. Reorder the calls and every race changes.
```

The strategy name, such as `"2-stop SMH"`, was a `String` built for every race just to use as a map key. Instead, pack the plan into an `int`: the stop count times 81, plus the compounds as base-3 digits (3 compounds, at most 4 stints, 3⁴ = 81). That's at most 4 × 81 = 324 ids, so a plain array indexed by id replaces the `HashMap`. Build the name only when it's needed, once per strategy at the end:

```java
/** stops (1..3) and the compound of each stint, packed into one small int. */
static int encode(int stops, int[] plan) {
    int id = 0;
    for (int s = 0; s <= stops; s++) id = id * 3 + plan[s];
    return stops * 81 + id;
}

/** The same name the old code used as its map key, e.g. "2-stop SMH". */
static String describe(int id) {
    int stops = id / 81;
    int rest = id % 81;
    var sb = new StringBuilder();
    for (int s = stops; s >= 0; s--) {
        sb.insert(0, COMPOUNDS[rest % 3].name().charAt(0));
        rest /= 3;
    }
    return stops + "-stop " + sb;
}
```

Last, pick the winner from the arrays. `Arrays.sort(times, 0, counts[id])` sorts the primitives in place, with no copy and no boxing:

```java
    String best = null;
    double bestMedian = Double.MAX_VALUE;
    for (int id = 0; id < ids; id++) {
        if (counts[id] == 0) continue;
        double[] times = timesByStrategy[id];
        Arrays.sort(times, 0, counts[id]);
        double median = times[counts[id] / 2];
        String name = describe(id);
        if (median < bestMedian || (median == bestMedian && name.compareTo(best) < 0)) {
            bestMedian = median;
            best = name;
        }
    }
    return new Recommendation(car, best, bestMedian);
}
```

The tie-break compares names exactly as the old code compared map keys, so equal medians are resolved the same way.

Delete the imports you no longer use (`ArrayList`, `Collections`, `HashMap`, `List`, `Map`, `Optional`) and add `java.util.Arrays`. In VS Code, **Organize Imports** ({{key:vsc-organize-imports}}) does both. In IntelliJ, {{key:optimize-imports}} removes the unused ones, and {{key:show-intentions}} on `Arrays` adds its import.

> [!NOTE] Why keep `Arrays.stream(lapTimes).sum()`?
> It still builds a small stream per race, and a plain `for` loop with `+=` would be faster. But `DoubleStream.sum()` uses **compensated summation**, which keeps track of the rounding error of each addition, so it gives a slightly different (and more accurate) answer than `+=`. The pinned test would fail. You'll see exactly how in the challenges.

## Step 6: Test the new encoding

`encode` and `describe` are new code with arithmetic in them, so test them. Create `src/test/java/dev/pitwall/strategy/StrategyIdTest.java`:

```java
package dev.pitwall.strategy;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class StrategyIdTest {

    @Test
    void anIdDescribesItselfTheOldWay() {
        // 2 stops: SOFT, MEDIUM, HARD
        assertEquals("2-stop SMH", StrategyEngine.describe(StrategyEngine.encode(2, new int[] {0, 1, 2, 0})));
        // 1 stop: HARD, HARD
        assertEquals("1-stop HH", StrategyEngine.describe(StrategyEngine.encode(1, new int[] {2, 2, 0, 0})));
    }

    @Test
    void everyPlanHasItsOwnId() {
        var seen = new java.util.HashSet<Integer>();
        int[] plan = new int[4];
        for (int stops = 1; stops <= 3; stops++) {
            int plans = (int) Math.pow(3, stops + 1);
            for (int p = 0; p < plans; p++) {
                int x = p;
                for (int s = stops; s >= 0; s--) { plan[s] = x % 3; x /= 3; }
                seen.add(StrategyEngine.encode(stops, plan));
            }
        }
        assertEquals(9 + 27 + 81, seen.size());
    }
}
```

The second test checks that no two plans share an id: 9 one-stop plans, 27 two-stop plans and 81 three-stop plans make 117 distinct ids. If two plans collided, their race times would be mixed together and the medians would be wrong without any error.

Run the tests in the Testing view, or from the terminal:

```console
$ ./mvnw -q -B package
```

All 13 tests should pass, including `StrategyEngineTest`, which proves the recommendation and its median are unchanged to the last bit.

```quiz
? What would go wrong, with no error at all, if two plans shared an id?
- `encode` would throw an `ArrayIndexOutOfBoundsException`
- `describe` would return `null` for one of the two plans
+ Their race times would be mixed in one array, and the medians would be wrong
> Nothing checks that an id belongs to one plan, so a collision would just merge two strategies. That's why `everyPlanHasItsOwnId` counts 117 distinct ids.
```

## Step 7: Back on track

```console
$ java -jar target/pitwall.jar strategy
🏁 PitWall · strategy · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 32279
🧮 Round 1: 800,000 races simulated in   327 ms · allocated    122 MB · 1 GCs
🧮 Round 2: 800,000 races simulated in   280 ms · allocated    121 MB · 1 GCs
🧮 Round 3: 800,000 races simulated in   275 ms · allocated    121 MB · 1 GCs

🛞 Recommended strategies
   #1   2-stop SSS    median race 1:32:48.760
   #4   1-stop HH     median race 1:35:09.181
   #5   2-stop SSS    median race 1:34:23.039
   #7   1-stop HH     median race 1:34:43.273
   #10  2-stop SSS    median race 1:34:11.094
   … and 15 more · checksum fb95b4e2d9f4dd2b
```

Same checksum. Here are the two versions side by side, from two runs each:

| | Checkpoint 05 | Checkpoint 06 | |
|---|---|---|---|
| Allocated per round | 2,707 to 2,708 MB | 121 to 122 MB | **22× less** |
| GCs per round | 13 to 15 | 1 | |
| Round 1 (includes warm-up) | 894 to 936 ms | 327 to 340 ms | |
| Rounds 2 and 3 | 756 to 848 ms | 275 to 280 ms | **about 2.8× faster** |
| Checksum | `fb95b4e2d9f4dd2b` | `fb95b4e2d9f4dd2b` | identical |

Remember Step 2: the GC pauses were about 1% of the run. Almost all of the time you saved went into creating and reading the objects, not into collecting them.

What's left? Record again and look:

```console
$ java -XX:StartFlightRecording=filename=lap6.jfr,settings=profile -jar target/pitwall.jar strategy
$ jfr view allocation-by-class lap6.jfr
                                  Allocation by Class

Object Type                                                   Allocation Pressure
------------------------------------------------------------- -------------------
double[]                                                                   45.87%
java.util.stream.DoublePipeline$Head                                       28.43%
java.util.Spliterators$DoubleArraySpliterator                              20.45%
java.lang.classfile.constantpool.PoolEntry[]                                4.22%
...
```

The `double[]`s that keep each strategy's race times are data the engine needs. But `DoublePipeline$Head` and `DoubleArraySpliterator` are the stream you kept in Step 5, still created once per race. That's the first Purple Sector challenge.

## ✅ Done when

- [ ] You can explain from `jfr view gc` why changing collectors wouldn't help this session
- [ ] You've found the boxing and the `ArrayList` growth in both `allocation-by-site` and the flame graph
- [ ] `StrategyEngine` uses primitive arrays and an `int` strategy id, and allocates its scratch arrays once per call
- [ ] `./mvnw -B package` is green with 13 tests, including `StrategyIdTest`
- [ ] The strategy session allocates about 122 MB per round instead of 2,707 MB, and prints checksum `fb95b4e2d9f4dd2b`

## 🟣 Purple Sector challenges

Optional, and harder. Work on a copy of your finished lab or of `checkpoints/06-tyre-wear`.

> [!CHALLENGE] Lose the stream too
> Get the strategy session under 20 MB per round. The checksum must stay `fb95b4e2d9f4dd2b`, and all 13 tests must still pass. You're done when you can show the round lines, the checksum and the test count.
>
> > [!HINT] What the stream costs
> > `Arrays.stream(lapTimes).sum()` creates a `DoublePipeline$Head`, a `DoubleArraySpliterator` and some sinks for every race. Open the JDK source of `DoublePipeline.sum()` (in VS Code, put the cursor on `sum` and press {{key:vsc-definition}}): it also collects into a `new double[3]` every time. The JIT doesn't remove these objects: the stream passes them through more calls than C2 inlines, so they escape.
>
> > [!HINT] Summing the same way
> > A plain `+=` loop changes the answer (see the next challenge). Read `Collectors.sumWithCompensation` and `Collectors.computeFinalSum` in the JDK source and do the same arithmetic yourself. Note that the final step *subtracts* the compensation.
>
> > [!ANSWER]
> > Write the compensated sum (also called Kahan summation) as a method in `StrategyEngine`:
> >
> > ```java
> > /** The same compensated summation as DoubleStream.sum(), without creating a stream. */
> > static double compensatedSum(double[] values) {
> >     double sum = 0;
> >     double compensation = 0;   // the low-order bits lost so far, negated
> >     for (double v : values) {
> >         double y = v - compensation;
> >         double t = sum + y;
> >         compensation = (t - sum) - y;
> >         sum = t;
> >     }
> >     return sum - compensation;
> > }
> > ```
> >
> > and replace `Arrays.stream(lapTimes).sum()` with `compensatedSum(lapTimes)`:
> >
> > ```console
> > $ ./mvnw -q -B package
> > $ java -jar target/pitwall.jar strategy
> > 🧮 Round 1: 800,000 races simulated in   322 ms · allocated     17 MB · 0 GCs
> > 🧮 Round 2: 800,000 races simulated in   269 ms · allocated     17 MB · 0 GCs
> > 🧮 Round 3: 800,000 races simulated in   270 ms · allocated     17 MB · 1 GCs
> > ...
> >    … and 15 more · checksum fb95b4e2d9f4dd2b
> > ```
> >
> > From 122 MB to **17 MB** a round, with the same checksum and all 13 tests passing. An async-profiler allocation profile now shows `double[]` at 94% of what's left: the arrays of race times, which the engine needs anyway. `DoubleStream.sum()` also keeps a plain sum alongside, so that it can return infinity correctly when the values contain infinities. Lap times are never infinite, so this version leaves it out.
> >
> > The rounds aren't faster, though: 270 ms against 275 to 280 ms. At about 140 bytes per race, the stream objects were cheap. Cutting 2.6 GB of garbage was worth a rewrite; cutting the last 105 MB was worth a few lines, mainly because it removed the last GC from most rounds.

> [!CHALLENGE] Why not just `+=`?
> A teammate replaces the stream with the obvious loop: `double raceTime = 0; for (double lt : lapTimes) raceTime += lt;`. It's simpler than the compensated sum. Predict what the build says, then try it. Run the session with `-DskipTests` too and compare the checksum and the round times. You're done when you can explain both differences and say which version you'd ship.
>
> > [!HINT] Floating-point addition
> > A `double` has 53 bits of precision. Adding a lap time of about 93 seconds to a race total of about 5,000 seconds rounds away the lowest bits of the lap time. Does it matter in which order 60 numbers are added, or how the rounding errors are handled?
>
> > [!HINT] The test is doing its job
> > `StrategyEngineTest` compares the median to the last bit with `assertEquals(double, double)`, which has no tolerance. Is that strictness a bug in the test, or the point of it?
>
> > [!ANSWER]
> > The build fails:
> >
> > ```console
> > $ ./mvnw -q -B package
> > [ERROR] Failures: 
> > [ERROR]   StrategyEngineTest.recommendsTheSameStrategyAsAlways:15 expected: <5625.2238075694895> but was: <5625.22380756949>
> > [ERROR] Tests run: 13, Failures: 1, Errors: 0, Skipped: 0
> > ```
> >
> > The two medians differ by one unit in the last place: the smallest step a `double` can take near 5,625, about 9 × 10⁻¹³ seconds. Skip the tests and the session runs, faster, with a different checksum:
> >
> > ```console
> > $ ./mvnw -q -B package -DskipTests
> > $ java -jar target/pitwall.jar strategy
> > 🧮 Round 1: 800,000 races simulated in   217 ms · allocated     17 MB · 0 GCs
> > 🧮 Round 2: 800,000 races simulated in   162 ms · allocated     17 MB · 0 GCs
> > 🧮 Round 3: 800,000 races simulated in   163 ms · allocated     17 MB · 1 GCs
> > ...
> >    … and 15 more · checksum 858f6d25f164c7f6
> > ```
> >
> > Every `+=` rounds the result to 53 bits, and the error builds up over 60 additions. Compensated summation keeps the error of each addition in `compensation` and feeds it back into the next one, so the result is more accurate, and also different. The top five recommendations look the same, but the checksum covers the exact bits of every car's median, and some changed.
> >
> > The plain loop takes about 40% less time than the compensated one (162 ms against 270 ms): it does one addition per lap, where the compensated sum does four, each depending on the one before. That's a real trade-off, and it's a product decision, not a refactoring. If the engineers agree the extra precision doesn't matter, you change the expected values in the test on purpose, in a commit that says so. What you don't do is let an optimisation change the numbers without anyone noticing. Without the pinned test, nobody would have.

> [!TAKEAWAYS]
> - **Measure allocation in bytes per operation, not just GC counts**: `ThreadMXBean.getThreadAllocatedBytes` counts every byte; 2,707 MB per round was 3.5 KB per simulated race.
> - **Short-lived garbage is cheap to collect but not free to create**: here the young pauses were about 1% of the run, yet cutting the allocation 22× made the rounds about 2.8× faster.
> - **`jfr view allocation-by-class` and `allocation-by-site` say what's allocated and by which JDK method; an allocation flame graph shows which of your methods called it.**
> - **Boxed collections are the usual culprit**: a `List<Double>` costs an object per element plus a growing `Object[]`, and escape analysis can't remove boxes stored in a collection. Primitive arrays reused across iterations cost nothing per pass.
> - **Replace string keys with small packed ints, and build the string only when a person needs to read it.**
> - **Pin the exact answer with a test before you optimise**: floating-point results depend on the order and method of summation, so even "summing the same numbers" can change the bits.

```quiz
? The strategy session runs 13 to 15 young GCs per round, each pausing for about 1 ms, in a round of about 800 ms. What would switching from G1 to ZGC most likely do to the round time?
- Cut it by about half, because ZGC's pauses are shorter
+ Very little: the pauses are under 2% of the round, and the time goes into creating and using the objects, not collecting them
- Make it slower, because ZGC can't handle short-lived objects
> When nearly everything dies young, young collections have almost nothing to copy. The fix for allocation pressure is to allocate less, not to change the collector.

? `jfr view allocation-by-site` puts `java.lang.Double.valueOf(double)` at the top. What's the usual cause in your own code?
- An explicit call to `Double.valueOf` somewhere in the application
+ Autoboxing: a `double` being stored in a `List<Double>`, a `Map` or a variable of type `Double`
- `Math.random()`, which returns a boxed `Double`
> The compiler inserts `Double.valueOf` wherever a `double` has to become an object. An allocation flame graph shows which of your methods it's called from.

? Why does every call to `Compound.values()` allocate?
- Enums are recreated each time they're used
+ `values()` returns a new copy of the array every time, because arrays are mutable and the caller could change it
- It doesn't: `values()` is cached by the JIT
> Copy it once into a `static final` field and index that instead.

? After switching to primitive arrays, the session still creates a `DoublePipeline$Head` per race for `Arrays.stream(lapTimes).sum()`. Why isn't `for (double t : lapTimes) sum += t;` a safe drop-in replacement?
- `+=` on doubles isn't thread-safe
- The loop allocates an iterator per race
+ `DoubleStream.sum()` uses compensated summation, so a plain loop gives a slightly different result, and the pinned test fails
> The two loops add the same numbers but round differently. A compensated loop written by hand gives the same bits without the stream.
```
