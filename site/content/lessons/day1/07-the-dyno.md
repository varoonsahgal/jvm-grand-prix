---
title: "Lap 3 · The Dyno: Benchmarking with JMH"
short: The Dyno
number: "1.7"
day: 1
kind: lab
minutes: 60
summary: Put small pieces of PitWall code on the dyno with JMH, read its scores and error bars, measure allocation per operation, and catch two benchmarks that lie.
objectives:
  - Explain why a `System.nanoTime()` loop is a poor way to time small code
  - Build and run JMH benchmarks, and read the score, the error and the allocation per operation
  - Spot dead-code elimination and constant folding in a benchmark, and fix them with a return value or a `Blackhole`
  - Measure what boxing costs, in time and in bytes per operation
  - Use a benchmark to check a question a profile raised
start: dyno
---

A dyno (dynamometer) is where an engine runs on a test bench, away from the track, so the team can measure one change in isolation. Lap 2 made the parser faster as a whole; this lap is about measuring small pieces of code on their own. That sounds easy: call the method a million times between two `System.nanoTime()` calls and divide. It's also the most common way to produce numbers that are confidently wrong.

## Why a timing loop lies

The JIT compiler is too clever for a hand-written timing loop. It compiles your loop while you're timing it, so the first half runs interpreted and the second half compiled. It notices when a result is never used and deletes the computation. It sees inputs that never change and does the arithmetic once, at compile time. And a garbage collection can land in the middle of any measurement.

**JMH** (the Java Microbenchmark Harness) is the OpenJDK project's tool for exactly this problem, written by the people who build the JIT. It warms the code up before measuring, runs each benchmark in a fresh JVM (a **fork**), repeats the measurement several times, reports an error margin, and gives you a way to consume results so they can't be deleted. You still have to write the benchmark correctly, as this lap shows.

## Step 1: Build the dyno

The `dyno` folder is a Maven project with four benchmark classes. Open it in your IDE (it's a separate project from the starter), then build it from a terminal:

```console
$ cd dyno
$ ./mvnw -q -B package
$ java -jar target/benchmarks.jar -l
Benchmarks: 
dev.pitwall.dyno.BoxingBench.listOfDouble
dev.pitwall.dyno.BoxingBench.primitiveArray
dev.pitwall.dyno.BoxingBench.stream
dev.pitwall.dyno.BrokenBench.blackhole
dev.pitwall.dyno.BrokenBench.constantFolded
dev.pitwall.dyno.BrokenBench.deadCode
dev.pitwall.dyno.BrokenBench.returned
dev.pitwall.dyno.MegamorphicBench.callSite
dev.pitwall.dyno.ParseBench.indexOf
dev.pitwall.dyno.ParseBench.precompiledRegex
dev.pitwall.dyno.ParseBench.regexEveryTime
dev.pitwall.dyno.ParseBench.split
```

The build runs JMH's annotation processor, which generates the benchmark harness code, and packs everything into one runnable jar. Always run benchmarks from that jar in a terminal, not from the IDE's run button: an IDE adds a debugger agent and its own JVM flags, and you'd be measuring those too.

> [!HINT] The run starts with four lines of "WARNING: A terminally deprecated method in sun.misc.Unsafe has been called"
> That's JMH 1.37 using an old internal API that JDK 24 and later warn about (JEP 498). It's harmless for this course, and the numbers aren't affected.

## Step 2: Read a benchmark

Open `ParseBench.java`. It answers the question Lap 2 raised: what's the cheapest way to pull one field, `speed`, out of a radio line?

```java title="ParseBench.java"
@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.NANOSECONDS)
@Warmup(iterations = 3, time = 1)
@Measurement(iterations = 5, time = 1)
@Fork(1)
@State(Scope.Thread)
public class ParseBench {

    static final Pattern SPEED = Pattern.compile(";speed=([0-9.]+);");

    String line = "car=44;lap=12;sector=2;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=98.1/98.8/100.2/99.5";

    /** What PitWall's parser did: split on ';', then on '='. */
    @Benchmark
    public double split() {
        for (String pair : line.split(";")) {
            String[] kv = pair.split("=");
            if (kv[0].equals("speed")) return Double.parseDouble(kv[1]);
        }
        return -1;
    }
```

The annotations are the whole recipe:

| Annotation | Means |
|---|---|
| `@BenchmarkMode(Mode.AverageTime)` and `@OutputTimeUnit(NANOSECONDS)` | Report the average time per call, in nanoseconds |
| `@Warmup(iterations = 3, time = 1)` | Run for three seconds first, untimed, so the JIT can compile everything |
| `@Measurement(iterations = 5, time = 1)` | Then time five one-second iterations |
| `@Fork(1)` | Run all of that in one fresh JVM, so earlier benchmarks can't affect this one |
| `@State(Scope.Thread)` | The fields are the benchmark's state, one copy per thread |

The `line` field is deliberately **not** `final` or `static`. If it were a constant, the JIT could see the input at compile time, and you'd be benchmarking the compiler instead of the code (Step 5 shows what that looks like).

The other three methods find the same field with a precompiled regex, a regex compiled on every call (what `String.matches` did) and `indexOf`.

## Step 3: Predict, then run

Write down the order you expect, fastest first, and a guess at the fastest time. Then run it. It takes about 30 seconds:

```console
$ java -jar target/benchmarks.jar ParseBench
...
Benchmark                    Mode  Cnt    Score    Error  Units
ParseBench.indexOf           avgt    5   38.099 ±  0.969  ns/op
ParseBench.precompiledRegex  avgt    5   79.860 ± 53.734  ns/op
ParseBench.regexEveryTime    avgt    5  173.336 ± 23.225  ns/op
ParseBench.split             avgt    5  299.126 ±  8.617  ns/op
```

(Trimmed to the summary table at the end.) `Cnt` is the number of measurement iterations, `Score` the average time per call and `Error` the margin of a 99.9% confidence interval. Splitting the whole line to find one field is the slowest of all, almost eight times slower than `indexOf`, and even slower than compiling a regex on every call.

**Read the error before the score.** `precompiledRegex`'s error is two thirds of its score, so on this run you can only say it's somewhere between 26 and 134 ns. When the error is that large, something else was using the CPU. Here's `split` from a run while another program was busy on the same laptop:

```text
ParseBench.split                                avgt    5   361.348 ±  421.915   ns/op
```

An error bigger than the score means the run tells you nothing. Close other programs and run it again.

```quiz
? `ParseBench.indexOf` scored `38.099 ± 0.969 ns/op`. What does the `± 0.969` tell you?
- Single calls varied by 0.969 ns either side of the average
+ It's the margin of a 99.9% confidence interval, small next to the score, so the run was steady
- Results differ by 0.969 ns from one machine to another
> The error describes the average, not single calls. Compare `precompiledRegex`, whose error is two thirds of its score.
```

> [!KEY] A benchmark is data, not a verdict
> JMH ends every run with a reminder that begins "REMEMBER: The numbers below are just data." A benchmark tells you how fast this code was in this harness on this machine; the profile of the real application tells you whether it matters.

## Step 4: Count the bytes

Time isn't the only cost. JMH's GC profiler measures how many bytes each call allocates. Run `ParseBench` again with `-prof gc`:

```console
$ java -jar target/benchmarks.jar ParseBench -prof gc
...
ParseBench.indexOf:gc.alloc.rate.norm           avgt    5   104.000 ±    0.001    B/op
ParseBench.precompiledRegex:gc.alloc.rate.norm  avgt    5   256.001 ±    0.001    B/op
ParseBench.regexEveryTime:gc.alloc.rate.norm    avgt    5  1872.001 ±    0.001    B/op
ParseBench.split:gc.alloc.rate.norm             avgt    5  1552.003 ±    0.003    B/op
```

(Trimmed to the `gc.alloc.rate.norm` lines, which are the bytes allocated per call.) Notice that the bytes per operation are exact even when the timings are noisy: allocation doesn't depend on how busy the machine is. `regexEveryTime` allocates 1,872 bytes to read one number, and Lap 2's starter parser compiled a regex like that three million times per race.

```quiz
? The timings were noisy, yet every `gc.alloc.rate.norm` error is about `± 0.001`. Why are the bytes so steady?
+ The bytes a call allocates depend on the code, not on how busy the machine is
- `-prof gc` turns the garbage collector off while it measures
- JMH repeats the allocation measurement until the error is small
> The same call creates the same objects every time, so bytes per operation compare reliably even on a busy laptop.
```

## Step 5: Catch the liars

`BrokenBench` times the same tyre-wear formula four ways: three square roots, a division and some arithmetic. Two of the four results are lies. Read the code and predict which two before you run it:

```java title="BrokenBench.java"
static double wear(double age, double temp) {
    return Math.sqrt(age) * Math.sqrt(temp) / (1 + age * temp) * Math.sqrt(Math.abs(temp - 100));
}

/** The result is thrown away... */
@Benchmark
public void deadCode() {
    wear(age, temp);
}

/** The inputs never change, and they're constants the JIT can see. */
@Benchmark
public double constantFolded() {
    return wear(17, 104.5);
}

/** Return the result: JMH consumes it for you. */
@Benchmark
public double returned() {
    return wear(age, temp);
}

/** Or sink it into a Blackhole yourself (handy when you have more than one result). */
@Benchmark
public void blackhole(Blackhole bh) {
    bh.consume(wear(age, temp));
}
```

```console
$ java -jar target/benchmarks.jar BrokenBench
...
Benchmark                   Mode  Cnt  Score   Error  Units
BrokenBench.blackhole       avgt    5  2.286 ± 1.047  ns/op
BrokenBench.constantFolded  avgt    5  0.313 ± 0.062  ns/op
BrokenBench.deadCode        avgt    5  0.307 ± 0.036  ns/op
BrokenBench.returned        avgt    5  1.953 ± 0.102  ns/op
```

Three square roots and a division can't take 0.3 ns: that's about one CPU clock cycle, the cost of calling an empty method. Those two benchmarks measured nothing.

- **Dead code:** `deadCode` ignores the result of `wear`, so the JIT proved the call had no effect and deleted it.
- **Constant folding:** `constantFolded` passes literals, so the JIT computed `wear(17, 104.5)` once, while compiling, and the benchmark just returns the answer.

The honest benchmarks read their inputs from non-final fields and hand the result to JMH, by returning it or by passing it to a `Blackhole`, which JMH guarantees the JIT can't see through. Both report about 2 ns.

> [!KEY] Sub-nanosecond real work means a lying benchmark
> When a benchmark reports well under a nanosecond for real work, assume it's lying until you've checked the inputs come from `@State` fields and the result is returned or consumed.

```quiz
? `constantFolded` already returns its result, yet it measured nothing. What makes it honest?
- Pass the result to a `Blackhole` instead of returning it
- Add more warm-up iterations, so the JIT finishes compiling first
+ Read `age` and `temp` from the benchmark's non-final fields instead of passing literals
> Returning the result already stops dead-code elimination. The literals are the problem: they let the JIT work out `wear(17, 104.5)` once, while compiling.
```

## Step 6: What boxing costs

Lap 6 will fight PitWall's boxing, so measure it first. `BoxingBench` sums 60 lap times three ways: boxed into a new `List<Double>` and summed with a loop, the same list summed with a stream, and a plain `double[]`:

```console
$ java -jar target/benchmarks.jar BoxingBench -prof gc
...
BoxingBench.listOfDouble                           60  avgt    5   274.019 ±   64.860   ns/op
BoxingBench.listOfDouble:gc.alloc.rate.norm        60  avgt    5  2360.002 ±    0.001    B/op
BoxingBench.primitiveArray                         60  avgt    5    13.075 ±    2.774   ns/op
BoxingBench.primitiveArray:gc.alloc.rate.norm      60  avgt    5    ≈ 10⁻⁴               B/op
BoxingBench.stream                                 60  avgt    5   497.061 ±   38.995   ns/op
BoxingBench.stream:gc.alloc.rate.norm              60  avgt    5  2640.003 ±    0.001    B/op
```

(Trimmed. The `60` column is the benchmark's `@Param`, the number of laps.) The primitive array is about 20 times faster than the list and allocates nothing. The list version allocates 2,360 bytes per call: a 16-byte `Double` object for every lap, plus the list's backing array, copied each time it grows. The stream adds its pipeline objects on top.

> [!KEY] Every boxed `Double` is a heap object
> Summing 60 lap times from a `List<Double>` allocated 2,360 bytes per call and ran about 20 times slower than a `double[]`. In a hot loop, primitives win on both counts.

```quiz
? Where do most of `listOfDouble`'s 2,360 bytes per call come from?
- Unboxing each `Double` back to a `double` for the sum
+ A 16-byte `Double` for each of the 60 laps, plus the list's backing array as it grows
- The for-each loop, which creates a new iterator for every lap
> Boxing a `double` makes a new `Double` object, one per lap, and the list's array is copied each time it grows. The `double[]` version allocates nothing.
```

## Step 7: A preview of Day 2

`MegamorphicBench` calls `grip()` on an array of tyre models, with one, two, three or four different classes in the array. The call site and the work are identical; only the number of classes changes:

```console
$ java -jar target/benchmarks.jar MegamorphicBench
...
Benchmark                  (types)  Mode  Cnt  Score   Error  Units
MegamorphicBench.callSite        1  avgt    5  0.714 ± 0.016  ns/op
MegamorphicBench.callSite        2  avgt    5  0.704 ± 0.013  ns/op
MegamorphicBench.callSite        3  avgt    5  2.817 ± 0.231  ns/op
MegamorphicBench.callSite        4  avgt    5  2.883 ± 0.183  ns/op
```

Going from two classes to three makes each call four times slower. Keep that number in mind: [Lap 7](lesson:hot-laps) explains it, and watches it happen inside PitWall.

## ✅ Done when

- [ ] `java -jar target/benchmarks.jar -l` lists twelve benchmarks
- [ ] You predicted the order of the four `ParseBench` methods before running them, and can explain why `split` came last
- [ ] You can read a score's error margin and say when a run is too noisy to trust
- [ ] You've measured bytes per operation with `-prof gc`
- [ ] You can name the two lying `BrokenBench` methods and say what the JIT did to each
- [ ] You've measured boxing's cost in time and bytes

## 🟣 Purple Sector challenges

Optional, and harder. Each one adds or reruns a benchmark in the `dyno` project.

> [!CHALLENGE] Put Lap 2's key on the dyno
> In Lap 2 you replaced `LapTimer`'s `String.format("%02d-%03d", car, lap)` map keys with `int` keys. Prove what that's worth for one lookup. Write `KeyBench`, with a `HashMap<String, Integer>` and a `HashMap<Integer, Integer>` filled with the same laps, and a benchmark that looks up car 44, lap 12 in each, building the key the way each version of `LapTimer` did. You're done when you have both scores and both allocation rates, and can explain why the `int` key still allocates a little.
>
> > [!HINT] Where the setup goes
> > Fill the maps in a `@Setup` method, so filling isn't measured. Keep `car` and `lap` in non-final fields, for the reason Step 2 gave.
>
> > [!HINT] The leftover allocation
> > `HashMap<Integer, Integer>.get(int)` needs an `Integer`. Java caches the `Integer` objects from −128 to 127. Is `44 * 100_000 + 12` in that range?
>
> > [!ANSWER]
> > ```java title="KeyBench.java"
> > @BenchmarkMode(Mode.AverageTime)
> > @OutputTimeUnit(TimeUnit.NANOSECONDS)
> > @Warmup(iterations = 3, time = 1)
> > @Measurement(iterations = 5, time = 1)
> > @Fork(1)
> > @State(Scope.Thread)
> > public class KeyBench {
> >
> >     int car = 44, lap = 12;
> >     final Map<String, Integer> byString = new HashMap<>();
> >     final Map<Integer, Integer> byInt = new HashMap<>();
> >
> >     @Setup
> >     public void fill() {
> >         for (int c = 1; c <= 99; c++)
> >             for (int l = 1; l <= 70; l++) {
> >                 byString.put(String.format("%02d-%03d", c, l), l);
> >                 byInt.put(c * 100_000 + l, l);
> >             }
> >     }
> >
> >     @Benchmark
> >     public Integer stringKey() {
> >         return byString.get(String.format("%02d-%03d", car, lap));
> >     }
> >
> >     @Benchmark
> >     public Integer intKey() {
> >         return byInt.get(car * 100_000 + lap);
> >     }
> > }
> > ```
> >
> > ```console
> > $ ./mvnw -q -B package && java -jar target/benchmarks.jar KeyBench -prof gc
> > ...
> > KeyBench.intKey                        avgt    5     2.441 ±    0.834   ns/op
> > KeyBench.intKey:gc.alloc.rate.norm     avgt    5    16.000 ±    0.001    B/op
> > KeyBench.stringKey                     avgt    5   116.233 ±   67.343   ns/op
> > KeyBench.stringKey:gc.alloc.rate.norm  avgt    5   624.001 ±    0.001    B/op
> > ```
> >
> > The `String.format` key costs about 116 ns and 624 bytes per lookup; the `int` key about 2.4 ns and 16 bytes, roughly 50 times faster. The 16 bytes are one `Integer` for the key 4400012, which is outside the cache of small `Integer`s, so autoboxing creates a new one. (The noisy error margins say the machine was busy, but a 50× gap survives a lot of noise.) At 3 million samples per race, the string keys alone cost about 1.9 GB of garbage.

> [!CHALLENGE] What escape analysis saves
> C2 has an optimisation called **escape analysis**: when an object never leaves the method that created it, the JIT can keep its fields in registers and skip allocating it. Find out how much it saves in `BoxingBench`. You're done when you have the bytes per operation of all three methods with escape analysis on and off, and can say which objects the difference is made of.
>
> > [!HINT] Pass a JVM flag to the fork
> > JMH runs benchmarks in a forked JVM, so a flag on the `java -jar` command line wouldn't reach it. Use `-jvmArgsAppend` to add flags to the fork.
>
> > [!HINT] The flag
> > `-XX:-DoEscapeAnalysis` turns it off. Escape analysis is on by default.
>
> > [!ANSWER]
> > ```console
> > $ java -jar target/benchmarks.jar BoxingBench -prof gc -jvmArgsAppend -XX:-DoEscapeAnalysis
> > ...
> > BoxingBench.listOfDouble:gc.alloc.rate.norm        60  avgt    5  2416.003 ±    0.006    B/op
> > BoxingBench.primitiveArray:gc.alloc.rate.norm      60  avgt    5    ≈ 10⁻⁴               B/op
> > BoxingBench.stream:gc.alloc.rate.norm              60  avgt    5  2672.004 ±    0.001    B/op
> > ```
> >
> > | Method | Escape analysis on | Off | Saved |
> > |---|---|---|---|
> > | `listOfDouble` | 2,360 B/op | 2,416 B/op | 56 bytes |
> > | `stream` | 2,640 B/op | 2,672 B/op | 32 bytes |
> > | `primitiveArray` | ≈ 0 | ≈ 0 | nothing to save |
> >
> > Escape analysis removed the small helper objects that never leave the method, such as the `Iterator` that the for-each loop over the list creates. It couldn't remove the 60 `Double`s or the list's array: they're stored into an array, so they escape. That's the general rule: escape analysis helps with short-lived helpers inside one method, and does nothing for objects you put into collections. Fixing boxing is your job, not the JIT's, and that's Lap 6.

> [!TAKEAWAYS]
> - **A hand-written `System.nanoTime()` loop mixes interpreted and compiled code, and lets the JIT delete or precompute the work**; JMH warms up, forks a fresh JVM, repeats the measurement and reports an error margin.
> - **Read a JMH score's error before the score itself**: an error close to or larger than the score means the machine was busy and the run proves nothing.
> - **`-prof gc` reports bytes allocated per operation (`gc.alloc.rate.norm`)**, which is exact even when timings are noisy.
> - **A benchmark that ignores its result or feeds the method constants measures nothing**, because the JIT deletes dead code and folds constants; read inputs from `@State` fields and return results or pass them to a `Blackhole`.
> - **Splitting a whole radio line to read one field took about 300 ns and 1,552 bytes, against 38 ns and 104 bytes for `indexOf`**, which is why PitWall's parser no longer splits.
> - **Summing 60 boxed `Double`s in a `List` was about 20 times slower than a `double[]` and allocated 2,360 bytes per call**, and escape analysis can't remove boxes that are stored in a collection.

```quiz
? A JMH run reports `ParseBench.split  avgt  5  361.348 ± 421.915  ns/op`. What can you conclude?
- `split` takes about 361 ns per call
- `split` sometimes takes negative time, which is a JMH bug
+ Almost nothing: the error is larger than the score, so the machine was too noisy and the run should be repeated
> The error is the half-width of a 99.9% confidence interval. When it's bigger than the score, the true value could be anywhere from near zero to nearly 800 ns.

? A benchmark of a heavy calculation reports 0.3 ns per call. What's the most likely explanation?
+ The JIT removed the work: the result is unused (dead code) or the inputs are constants (constant folding)
- The CPU ran the calculation in parallel on several cores
- JMH subtracted its own overhead and rounded down
> 0.3 ns is about one clock cycle, enough to call an empty method. Return the result or consume it with a `Blackhole`, and read the inputs from non-final `@State` fields.

? Why does JMH run each benchmark in a forked JVM?
- Because benchmarks can't run in the same JVM as JMH itself
+ So JIT decisions, class loading and garbage from earlier benchmarks can't affect this one
- To make the run use more CPU cores
> Code compiled for one benchmark, or a type profile polluted by another, can change the next benchmark's result. A fresh JVM per benchmark keeps them independent.

? `BoxingBench.listOfDouble` allocates 2,360 bytes per call even with escape analysis on. Why can't the JIT remove the `Double` objects?
- Escape analysis only works on objects created by the JDK
- Escape analysis is turned off for benchmarks
+ The `Double`s are stored in the list's backing array, so they escape the method, and escape analysis can only remove objects that never escape
> Escape analysis removes objects whose lifetime the compiler can see completely, such as a for-each loop's iterator. Anything stored into an array or a field of a longer-lived object escapes.
```
