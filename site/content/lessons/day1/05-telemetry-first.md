---
title: "Telemetry First: How Profilers See Your Code"
short: Telemetry First
number: "1.5"
day: 1
kind: handout
minutes: 35
summary: Why guessing where time goes fails, how sampling profilers work, how to record and read JDK Flight Recorder data, what's new for JFR in JDK 25, and how to read a flame graph.
objectives:
  - Explain how a sampling profiler builds a picture of where time goes, and what safepoint bias is
  - Start a JFR recording at launch or on a running JVM, and summarise it with `jfr view`
  - Time one method precisely with JFR's method timing (new in JDK 25)
  - Read a flame graph: what the width, the height and the colours mean
  - Choose between JFR, async-profiler and JMH for a given question
---

Ask a team why their service is slow and you'll get a confident answer: the database, the JSON library, "too many objects". Profile it and the answer is usually something nobody mentioned. F1 teams don't let drivers guess where they lose time: every car streams hundreds of channels of telemetry, and the engineers read the data before they change the car.

This handout is how you read the JVM's telemetry. In the next lab you'll use it to make PitWall's parser about three times faster.

## Measure the whole, then find the part

Two kinds of measurement answer two different questions.

- **Timing the whole** says *how slow*: PitWall prints `5 sessions in 3,714 ms`. It's what you compare before and after a change.
- **Profiling** says *where*: which methods, which allocations, which locks the time went into. It's what tells you what to change.

> [!KEY] Timing says how slow; profiling says where
> Neither replaces the other. A profile without a timing can't tell you whether a fix worked, and a timing without a profile sends you to fix the wrong thing.

## How a sampling profiler works

A **sampling profiler** interrupts the program at regular intervals, about every 10 or 20 ms, records each running thread's call stack, and lets it carry on. After a few thousand samples, the methods that appear most often are where the time goes. That's statistics, not stopwatches: a method in 14% of samples used roughly 14% of the CPU time.

Sampling is cheap because the program runs at full speed between samples. The alternative, **instrumentation**, adds timing code to every method entry and exit. It counts exactly, but it slows down small methods so much that it changes what it measures, and the JIT can't optimise instrumented code the same way.

> [!WARNING]
> Older Java profilers had **safepoint bias**: they could only take a sample when a thread stopped at a *safepoint*, a place where the JVM knows the exact state of the thread, such as a method return or a loop's back edge. Tight loops with no safepoint inside them never appeared in the profile, and the time was blamed on whatever came next. JFR and async-profiler don't have that problem: they sample threads wherever they are. If an old profiler and JFR disagree, believe JFR.

```quiz
? Why does a sampling profiler disturb the program so much less than instrumentation?
- Sampling records every call too, but writes them in a cheaper binary format
- Sampling skips JDK methods, which are already optimised, and looks only at yours
+ The program runs at full speed between samples; instrumentation adds code to every method
> Instrumentation counts exactly, but it slows small methods so much that it changes what it measures.
```

## JDK Flight Recorder

**JDK Flight Recorder (JFR)** is a recorder built into the JVM. It writes **events** (method samples, allocation samples, garbage collections, lock waits, file and socket I/O, JIT compilations, class loading and more) into a binary `.jfr` file. With the default settings its overhead is about 1%, low enough that many teams leave it running in production.

Start a recording when the JVM starts:

```console
$ java -XX:StartFlightRecording=filename=lap2.jfr,settings=profile -jar target/pitwall.jar race
[0.192s][info][jfr,startup] Started recording 1. No limit specified, using maxsize=250MB as default.
[0.192s][info][jfr,startup] 
[0.192s][info][jfr,startup] Use jcmd 87672 JFR.dump name=1 to copy recording data to file.
```

`settings=profile` samples more often and records more event types than the built-in `default` settings, at a cost of about 2%. The file is written when the program exits.

For a JVM that's already running, use `jcmd`:

| Command | What it does |
|---|---|
| `jcmd <pid> JFR.start name=x settings=profile` | Start recording now |
| `jcmd <pid> JFR.dump name=x filename=x.jfr` | Write what's been recorded so far, and keep recording |
| `jcmd <pid> JFR.stop name=x filename=x.jfr` | Write the recording and stop |
| `jcmd <pid> JFR.check` | List the recordings in progress |

## Reading a recording with `jfr view`

The `jfr` tool in the JDK's `bin` folder turns a recording into tables. `jfr summary` lists which events the file holds and how many. `jfr view` runs one of dozens of ready-made reports. Here's where the starter's race spent its CPU time:

```console
$ jfr view --width 140 hot-methods lap2.jfr

                                           Java Methods that Execute the Most

Method                                                                                                  Samples Percent
------------------------------------------------------------------------------------------------------- ------- -------
java.lang.String.indexOf(int, int)                                                                           56  13.83%
java.lang.String.split(char, int, boolean)                                                                   36   8.89%
java.util.regex.Pattern$BitClass.is(int)                                                                     30   7.41%
jdk.internal.math.FloatingDecimal.readJavaFormatString(String, int)                                          29   7.16%
java.lang.String.split(String, int, boolean)                                                                 25   6.17%
java.util.regex.Pattern.atom()                                                                               18   4.44%
java.util.regex.Pattern.sequence(Pattern$Node)                                                               15   3.70%
dev.pitwall.telemetry.TelemetryParser.parse(String)                                                          13   3.21%
```

(Trimmed to the first eight rows.) `hot-methods` shows the method that was *on top of the stack* in each sample: where the CPU actually was, not who called it. Here that's mostly JDK code, splitting strings, compiling regular expressions and parsing numbers. Lap 2 finds out which line of PitWall asked for all that.

> [!KEY] Hot methods say what ran, not who asked
> The top of the list is usually JDK code. The fix is in the code that called it, which a flame graph shows.

These views answer most of the questions in this course:

| `jfr view …` | Answers | Lap |
|---|---|---|
| `hot-methods` | Where is the CPU time? | 2 |
| `allocation-by-class`, `allocation-by-site` | What's creating all the garbage, and where? | 2, 6 |
| `gc`, `gc-pauses` | How often does the GC run, and how long does it stop the application? | 4 |
| `deoptimizations-by-reason` | Why did the JIT throw compiled code away? | 7 |
| `contention-by-site`, `pinned-threads` | Which locks do threads wait for? Which virtual threads got pinned? | 8 |
| `method-timing` | Exactly how long does one method take? (JDK 25) | 2 |

`jfr view` with no view name lists them all, and `jfr print --events <name> file.jfr` dumps the raw events when a view isn't enough. **JDK Mission Control (JMC)** opens the same files in a desktop app, with graphs and an automated analysis page; it's worth installing, but every lab in this course works with `jfr view` alone.

## New in JDK 25: method timing

Sampling tells you which methods are hot, but not how long one call takes. JDK 25 adds **method timing and tracing** to JFR (JEP 520): you name a method, and JFR adds timing code to that method alone, without touching the rest of the program.

```console
$ java '-XX:StartFlightRecording:method-timing=dev.pitwall.telemetry.TelemetryParser::parse,filename=mt.jfr' \
    -jar target/pitwall.jar race
$ jfr view --width 140 method-timing mt.jfr

                                                               Method Timing

Timed Method                                                                             Invocations Minimum Time Average Time Maximum Time
---------------------------------------------------------------------------------------- ----------- ------------ ------------ ------------
dev.pitwall.telemetry.TelemetryParser.parse(String)                                        3,000,000  0.000833 ms  0.001250 ms  8.220000 ms
```

Three million calls, 1.25 µs each on average. Precise timing on a production JVM used to mean a Java agent or a redeploy with extra logging. Now it's one flag, or `jcmd <pid> JFR.start method-timing=…` on a JVM that's already running.

> [!NOTE]
> JDK 25 also improved JFR's sampler itself. **Cooperative sampling** (JEP 518) makes walking a thread's stack safer and cheaper. And on Linux, an experimental **CPU-time sampler** (JEP 509) samples each thread by the CPU time it actually uses rather than at fixed wall-clock intervals; `jfr view cpu-time-hot-methods` reads it. The course runs on macOS and Windows too, so the labs use the standard sampler.

## async-profiler and flame graphs

**async-profiler** is an open-source profiler for HotSpot JVMs on Linux and macOS. It samples Java *and* native code: the JIT compilers, the garbage collector, the operating system. It also draws the most useful picture in performance work, the **flame graph**. Start it with the JVM as an **agent**, a native library the JVM loads at startup:

```console
$ java -agentpath:/opt/homebrew/opt/async-profiler/lib/libasyncProfiler.dylib=start,event=cpu,file=flame-race.html \
    -jar target/pitwall.jar race
```

(The library path depends on how you installed it: `libasyncProfiler.so` on Linux.) Or attach to a running JVM for ten seconds with `asprof -d 10 -f flame.html <pid>`. Open the HTML file in a browser:

![An async-profiler CPU flame graph of the starter's race session](/assets/img/screenshots/flame-race-cpu.png "The starter's race. TelemetryParser.parse is almost as wide as RaceRun.run, and above it String.matches (with Pattern.compile inside it) and two String.split towers take most of its width. The yellow towers on the right are the JIT compiler threads.")

Read a flame graph like this:

- **Each box is a method, sitting on top of the method that called it.** The bottom row is where threads start; the top edge is where the CPU actually was.
- **Width is the share of samples.** A box that's half the picture's width was on the stack in half the samples. The x-axis is *not* time: boxes are sorted alphabetically, so left and right mean nothing.
- **Look for wide plateaus** near the top: a wide box with nothing above it is a method burning CPU itself.
- **Colours show the kind of frame** (the legend is behind the ⓘ button): green for JIT-compiled Java, cyan for Java the JIT inlined into its caller, pale green for interpreted Java, yellow for the JVM's own C++ code (here the JIT compilers and the garbage collector), red for native code and orange for the kernel.

Read this one from the bottom up and the starter's problem is almost visible already: `parse` spends a big share of its time in `String.matches`, and inside that, `Pattern.compile`. The regular expression is compiled again for every one of 3 million lines.

async-profiler has more modes than CPU: `event=alloc` draws where memory is allocated (Lap 6), `event=wall` includes waiting threads, and `event=lock` shows lock contention.

```quiz
? In a flame graph, what does a wide box near the top, with nothing above it, tell you?
- That method was called more often than the boxes beside it
+ That method was burning CPU itself in a large share of the samples
- That method ran last, because the top edge is the end of the run
> Width is the share of samples, not a count of calls. Nothing above the box means the CPU was in that method itself, not in something it called.
```

## Which tool, when

| Question | Tool |
|---|---|
| Where does my running service spend its time, without restarting it? | JFR started with `jcmd`, read with `jfr view` |
| What does the whole picture look like, including the JIT and GC threads? | async-profiler flame graph |
| Exactly how long does this one method take in production? | JFR method timing (JDK 25) |
| Which of these three ways to write a loop is faster? | JMH (next lab) |
| Is the GC the problem? | GC log or `jfr view gc-pauses` (Day 2) |

> [!TAKEAWAYS]
> - **Time the whole program to know how slow it is, and profile it to know where**: a timing without a profile sends you to fix the wrong thing, and a profile without a timing can't prove a fix worked.
> - **A sampling profiler records each thread's stack at regular intervals and counts**, so a method in 14% of samples used about 14% of the CPU, at very low overhead.
> - **JDK Flight Recorder is built into the JVM and records with about 1% overhead**: start it with `-XX:StartFlightRecording` or `jcmd <pid> JFR.start`, and read it with `jfr view` or JDK Mission Control.
> - **`jfr view hot-methods` shows where the CPU actually was**, and views such as `allocation-by-class`, `gc-pauses` and `contention-by-site` answer the other common questions from the same recording.
> - **JDK 25's JFR method timing (`-XX:StartFlightRecording:method-timing=Class::method`) measures every call of one method** without instrumenting the rest of the program.
> - **In a flame graph, width is the share of samples and the x-axis is not time**, so look for wide boxes near the top, where a method is burning CPU itself.

```quiz
? JFR's `hot-methods` view puts `java.lang.String.indexOf` at the top with 13.83% of samples. What does that tell you?
- PitWall calls `indexOf` directly, and that call should be removed
+ The CPU was inside `indexOf` in 13.83% of samples; you need the call stacks, from a flame graph for example, to see which of your code called it
- `indexOf` is slow in JDK 25 and should be replaced with a regex
> Hot methods are where the CPU *was*, usually deep in library code. The fix is almost always in the code that called it, several frames further down the stack.

? What is safepoint bias?
+ A profiler that can only sample threads at safepoints misses time spent between them, and blames it on code near the next safepoint
- The JVM pauses all threads at safepoints, so profilers overestimate GC time
- JFR only records events that happen at safepoints, so it can't see native code
> JFR and async-profiler sample threads wherever they are, which is why they show tight loops that older profilers missed.

? In a flame graph, box A is wide and sits at the far left; box B is narrow and sits at the far right. What can you conclude?
- A ran before B
- A ran for longer each time it was called
+ A was on the stack in more samples than B; their left-to-right position means nothing
> Boxes are sorted alphabetically within their parent, not by time. Only width carries information.

? You suspect one method in a production service takes 50 ms on some calls. You can't redeploy. Which tool fits best on JDK 25?
- Add logging around the method and wait for the next release
+ Start a JFR recording with `jcmd <pid> JFR.start method-timing=Class::method` and read it with `jfr view method-timing`
- Run a JMH benchmark of the method on your laptop
> Method timing reports the minimum, average and maximum time of every call, on the running JVM. A benchmark on a laptop measures a different machine with different data.
```
