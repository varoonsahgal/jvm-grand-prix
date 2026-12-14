---
title: "The JIT: From Cold Tyres to Qualifying Pace"
short: The JIT
number: "2.5"
day: 2
kind: handout
minutes: 35
summary: How HotSpot turns bytecode into fast machine code while your program runs. The interpreter and the two JIT compilers, tiered compilation, on-stack replacement, inlining, why the number of classes at a call site matters, and what happens when the JIT's guesses turn out wrong.
objectives:
  - Describe the five tiers of HotSpot's tiered compilation and when a method moves between them
  - Read `-XX:+PrintCompilation` output, including on-stack replacement and "made not entrant"
  - Explain why inlining matters, and why a call site with three or more receiver classes is slower
  - Explain speculation and deoptimisation, and find deoptimisations with JFR
  - Inspect the compiler threads and the code cache with `jcmd`
---

A car on cold tyres is slow for the first lap or two. The grip comes as the tyres warm up, and from then on the driver can push. A Java program starts the same way: slow for the first few thousand calls of each method, then fast. The warming happens in the **JIT (just-in-time) compilers**, which turn bytecode into machine code while the program runs, guided by what the program has actually been doing.

[Inside the Engine Bay](lesson:inside-the-engine-bay) named the three parts. This handout opens them up, and [Lap 7](lesson:hot-laps) watches them work.

## Three ways to run a method

A method can run three ways in HotSpot:

- **The interpreter** reads the bytecode one instruction at a time. It starts instantly but is slow, often 20 to 50 times slower than compiled code.
- **C1** compiles a method quickly into reasonable machine code. While it's at it, it can add counters that record how the method behaves: how often each branch is taken, which classes arrive at each virtual call.
- **C2** compiles slowly into very good machine code, using those counters to decide what to optimise.

**Tiered compilation** combines them. Each method moves through numbered levels:

| Level | Runs in | Profiling | Used for |
|---|---|---|---|
| 0 | Interpreter | Counts calls and loop iterations | Every method starts here |
| 1 | C1 | None | Trivial methods, such as getters, that C2 couldn't improve |
| 2 | C1 | Call and loop counters only | When C2's queue is long, a cheaper stop on the way to level 3 |
| 3 | C1 | Full: branches, receiver types | The usual stop: fast enough to run, gathering data for C2 |
| 4 | C2 | None | Hot methods, optimised using the level 3 profile |

The usual path is **0 → 3 → 4**. When a method passes a threshold, it's queued for compilation and keeps running at its current level until the compiled version is ready: compilation happens on background threads. The JDK 25 defaults:

```console
$ java -XX:+PrintFlagsFinal -version | grep -E 'Tier[34](Invocation|BackEdge)Threshold'
     intx Tier3BackEdgeThreshold                   = 60000                                     {product} {default}
     intx Tier3InvocationThreshold                 = 200                                       {product} {default}
     intx Tier4BackEdgeThreshold                   = 40000                                     {product} {default}
     intx Tier4InvocationThreshold                 = 5000                                      {product} {default}
```

So, roughly, a method is compiled by C1 after a couple of hundred calls and by C2 after a few thousand. The **back-edge** thresholds count loop iterations: a method that's called once but loops a hundred thousand times is hot too. (The real rules combine the counters and scale them with the length of the compile queues, so treat these numbers as orders of magnitude.)

> [!NOTE] Why not compile everything with C2 at once?
> C2 is expensive: compiling a method takes milliseconds of CPU, and without a profile C2 would have to guess what to optimise. Most methods in a program run a handful of times, and interpreting them is cheaper than compiling them. Tiered compilation spends compiler time only where it pays back.

## Watching it compile

`-XX:+PrintCompilation` prints a line for every compilation. These are the lines for PitWall's `warmup` session, which calls `grip()` on two tyre models in a loop:

```console
$ java -XX:+PrintCompilation -jar target/pitwall.jar warmup | grep -E 'Warmup|TyreModels'
58  219       3       dev.pitwall.jit.TyreModels$Soft::grip (24 bytes)
58  220       3       dev.pitwall.jit.TyreModels$Hard::grip (22 bytes)
59  221       4       dev.pitwall.jit.TyreModels$Soft::grip (24 bytes)
59  222       4       dev.pitwall.jit.TyreModels$Hard::grip (22 bytes)
59  219       3       dev.pitwall.jit.TyreModels$Soft::grip (24 bytes)   made not entrant: not used
59  220       3       dev.pitwall.jit.TyreModels$Hard::grip (22 bytes)   made not entrant: not used
60  224 %     3       dev.pitwall.jit.Warmup::stint @ 5 (52 bytes)
60  225       3       dev.pitwall.jit.Warmup::stint (52 bytes)
61  228 %     4       dev.pitwall.jit.Warmup::stint @ 5 (52 bytes)
62  224 %     3       dev.pitwall.jit.Warmup::stint @ 5 (52 bytes)   made not entrant: OSR invalidation of lower level
62  232       4       dev.pitwall.jit.Warmup::stint (52 bytes)
63  225       3       dev.pitwall.jit.Warmup::stint (52 bytes)   made not entrant: not used
```

The columns are: milliseconds since the JVM started, a compilation id, flags, the level, and the method with its bytecode size. The whole story takes five milliseconds. `Soft::grip` is compiled at level 3 (id 219), then at level 4 (id 221). Once the level 4 code is installed, the level 3 code is **made not entrant**: no new call will enter it, and it's freed once nothing is running in it. `not used` means it was simply replaced.

## On-stack replacement

`stint` is the loop that calls `grip()`, 50,000 times per call. It's called only once per lap of the session, so by call count it's barely warm, yet its loop is the hottest code in the program. Waiting for the next call to use compiled code wouldn't help: the current call would run its 50,000 iterations in the interpreter.

So the JIT compiles the loop **while it's running** and jumps into the compiled code in the middle of the loop. That's **on-stack replacement (OSR)**, marked `%` in the output. `@ 5` is the bytecode index where the loop starts, the point at which execution switches over.

Follow `stint` through the last six lines: a level 3 OSR compilation (224), a normal level 3 compilation for the next call (225), a level 4 OSR compilation (228), which retires the level 3 one (`OSR invalidation of lower level`), and finally a normal level 4 compilation (232), which retires 225.

OSR is why a long loop in `main` still gets fast. It's also why benchmarks that time one long loop are misleading: they measure OSR code, which is compiled a little differently from what a normal call would get. That's one of the many things JMH handles for you.

## Inlining, the optimisation that unlocks the others

**Inlining** copies the body of a called method into the caller, so there's no call at all. A call costs a few nanoseconds, but that isn't the main win.

Once the callee's code is inside the caller, C2 can optimise both together: fold constants across the boundary, remove null checks it has already done, keep values in registers, unroll and vectorise loops, and run **escape analysis**, which you met in [The Dyno](lesson:the-dyno). An object that's passed to a method that wasn't inlined has escaped, so no inlining means no escape analysis.

C2's main limits, with the JDK 25 defaults:

| Flag | Default | Meaning |
|---|---|---|
| `MaxInlineSize` | 35 bytes | A method this small or smaller is inlined even if it isn't hot |
| `FreqInlineSize` | 325 bytes | The largest hot method that will be inlined |
| `MaxInlineLevel` | 15 | How deep inlining can nest |
| `InlineSmallCode` | 2,500 bytes | Don't inline a method that's already been compiled to more machine code than this |

The sizes are bytecode sizes, the number PrintCompilation prints in brackets. `Soft::grip` is 24 bytes, so it's inlined anywhere. Some JDK methods, such as `Math.abs`, `System.arraycopy` and many `String` operations, are **intrinsics**: the JIT replaces them with hand-written machine code, often a single instruction.

> [!KEY] Small methods are free in hot code
> Splitting a big method into small, well-named ones costs nothing in hot code: the JIT inlines them back. Write the clearest code first and let the profiler tell you where it's slow. A huge method, on the other hand, can be *too big* to inline or even to compile well.

```quiz
? Why is inlining called the optimisation that unlocks the others?
+ With the callee inside the caller, C2 can optimise both together, escape analysis included
- It saves the few nanoseconds each call costs, and that adds up
- An inlined method no longer needs to be compiled on its own
> The saved call is the small win. The big one is that constant folding, null-check removal, loop optimisations and escape analysis can now see across the call.
```

## Call sites: one class, two, or many

`grip()` is an interface method. In `stint`, the call `m.grip(...)` could reach any class that implements `TyreModel`. The interpreter and C1 make a real virtual call every time: C1's `-XX:+PrintInlining` output says `failed to inline: no static binding`.

But level 3 also records the class of every `m` it sees at that call site, its **type profile**. HotSpot keeps up to two classes per call site (`TypeProfileWidth = 2`), and C2 uses them:

- **Monomorphic**, one class seen: C2 inlines that class's method behind a cheap check that `m` really is that class.
- **Bimorphic**, two classes seen: C2 inlines both, with a check that picks one. In the warm-up session, C2 reports `inline (hot)` for both `Soft::grip` and `Hard::grip`, with a type profile of 22,507 and 22,508 calls.
- **Megamorphic**, three or more: C2 gives up and makes a real interface call, `failed to inline: virtual call`. No inlining means none of the optimisations that come with it.

You measured the difference in The Dyno, with the same call site and the same work:

| Classes at the call site | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| `MegamorphicBench.callSite` | 0.714 ns | 0.704 ns | 2.817 ns | 2.883 ns |

One and two classes cost the same, and three is four times slower. That's the step from inlined to not inlined, and the cliff is between 2 and 3.

> [!KEY] The cliff is between two and three classes
> With one or two classes at a call site, C2 inlines the call. With three or more, it makes a real call and loses everything inlining unlocks.

Should you design around it? Almost never. A virtual call costs a few nanoseconds, which matters only in a loop that runs millions of times and does almost nothing else. When a profile shows such a loop, look at its call sites: sometimes you can split the data by type and run one loop per type, so each loop sees one class.

```quiz
? An interface in your service has four implementations, all called from one call site. Should you restructure the code?
+ Only if a profile shows that call in a loop that runs millions of times and does almost nothing else
- Yes: a megamorphic call site is always four times slower, so avoid it
- No: C2 inlines every implementation once the code is hot
> A virtual call costs a few nanoseconds. That matters only when it's most of the work in a very hot loop.
```

## Speculate, then deoptimise

C2 is optimistic. It compiles for what the profile says *has* happened, and puts a cheap check, a **guard**, in front of every assumption:

- this call site only ever sees `Soft` and `Hard`
- this branch has never been taken
- this value has never been null
- no class loaded so far overrides this method (**class hierarchy analysis**)

The code that would handle the other case isn't compiled at all. If a guard fails, the compiled code hits an **uncommon trap**: the JVM rebuilds the interpreter's view of the stack frame, continues in the interpreter, and marks the compiled code **made not entrant**.

The method collects a new profile that includes the surprise and is compiled again later. That's **deoptimisation**, and PrintCompilation shows it as `made not entrant: uncommon trap`.

Deoptimisation isn't a bug: it's what makes the optimism safe, and a few dozen deoptimisations as an application warms up are normal. It becomes a problem when it repeats. If code is compiled, deoptimised and recompiled over and over, the program keeps falling back to the interpreter. JFR records every deoptimisation, with the reason and the place:

```console
$ jfr view deoptimizations-by-reason recording.jfr
$ jfr view deoptimizations-by-site recording.jfr
```

The reasons you'll meet most often:

| Reason | The guard that failed |
|---|---|
| `class_check` | A call site that was compiled for one class saw another |
| `bimorphic_or_optimized_type_check` | A call site compiled for two classes saw a third |
| `unstable_if` | A branch that had never been taken was taken |
| `null_check` | A value that had never been null was null |

In Lap 7 you'll make it rain halfway through the warm-up session, bring two new tyre models to the `grip()` call site, and watch the compiled code get thrown away.

> [!KEY] A few deoptimisations are normal; repeats aren't
> Guards make C2's optimism safe, and a few dozen deoptimisations during warm-up are normal. Code that's compiled and thrown away over and over keeps falling back to the interpreter.

```quiz
? C2 compiled a call site for `Soft` and `Hard`, and a third tyre model arrives. What happens?
+ A guard fails, the method continues in the interpreter, and it's compiled again later with a new profile
- The compiled code takes a slower path that C2 compiled just in case
- The JVM throws a `ClassCastException`
> C2 doesn't compile the case it hasn't seen. The failed guard is an uncommon trap, and JFR records it as `bimorphic_or_optimized_type_check`.
```

## Compiler threads and the code cache

The compilers run on their own threads. With 11 CPUs, the JVM allows four (`CICompilerCount = 4 {ergonomic}`, as you saw in Lap 1), but it starts and stops them as needed. A thread dump of the pit lane five seconds after it started shows only one of each:

```console
$ jcmd 40518 Thread.print | grep -E '^"(C1|C2) Comp'
"C2 CompilerThread0" #19 [27907] daemon prio=9 os_prio=31 cpu=43.45ms elapsed=5.47s tid=0x000000085d44a800 nid=27907 waiting on condition  [0x0000000000000000]
"C1 CompilerThread0" #22 [27395] daemon prio=9 os_prio=31 cpu=37.90ms elapsed=5.47s tid=0x000000085d44b200 nid=27395 waiting on condition  [0x0000000000000000]
```

Compiled code lives in the **code cache**, outside the heap. It's split into three segments: JVM-internal code, profiled code from level 2 and 3, and fully optimised code from levels 1 and 4. `jcmd` shows how full each one is:

```console
$ jcmd 40518 Compiler.codecache
40518:
CodeHeap 'non-profiled nmethods': size=120032Kb used=92Kb max_used=92Kb free=119939Kb
 bounds [0x000000011da9c000, 0x000000011dd0c000, 0x0000000124fd4000]
CodeHeap 'profiled nmethods': size=120032Kb used=467Kb max_used=467Kb free=119564Kb
 bounds [0x0000000115fd0000, 0x0000000116240000, 0x000000011d508000]
CodeHeap 'non-nmethods': size=5712Kb used=1243Kb max_used=1257Kb free=4468Kb
 bounds [0x000000011d508000, 0x000000011d778000, 0x000000011da9c000]
CodeCache: size=245776Kb, used=1802Kb, max_used=1816Kb, free=243971Kb
 total_blobs=868, nmethods=426, adapters=351, full_count=0
Compilation: enabled, stopped_count=0, restarted_count=0
```

PitWall uses under 2 MB of the 240 MB reserved (`ReservedCodeCacheSize`). A large application server can use far more.

If a segment fills up, the JVM prints a warning that the code heap is full and **stops compiling** until space is freed: new hot code stays in the interpreter, and the application slowly gets slower without any error. `full_count` above 0 means it has happened, and `stopped_count` counts the times compilation stopped. The fix is a larger `-XX:ReservedCodeCacheSize`.

## Warm-up in production

The JIT's strength is that it compiles for what your program actually does. Its weakness is that it has to watch first. Every new JVM starts cold, so the first requests to a freshly started service are slower, and in a container platform that scales out by starting new JVMs, that cold start happens often. What you can do about it:

- **Use the AOT cache** (JDK 24 and later). A training run records which classes were loaded and linked and, since JDK 25 (JEP 515), the method profiles too, so the JIT can compile the hot methods as soon as the next JVM starts instead of waiting to collect profiles. [Lap 9](lesson:formation-lap) does it for PitWall's API service.
- **Warm up before taking traffic.** Run representative requests through a new instance before the load balancer sends it real users. Health checks that exercise the real code paths do this for free.
- **For short command-line tools, consider `-XX:TieredStopAtLevel=1`.** C1 only: faster warm-up, lower peak speed. Lap 7 measures the trade.
- **Never use `-Xint` (interpreter only) except to prove a point.** Lap 7 does that too.

> [!KEY] Measure after warm-up
> Any timing you take in the first seconds of a JVM's life measures the interpreter and the compilers as much as your code. JMH runs warm-up iterations for this reason, and the race and strategy sessions report several rounds. Compare the later rounds.

## Your JIT toolbox

| Tool | Shows |
|---|---|
| `-XX:+PrintCompilation` | Every compilation, its level, OSR (`%`), and code being made not entrant |
| `-XX:+UnlockDiagnosticVMOptions -XX:+PrintInlining` | Every inlining decision and why, with type profiles. Its lines interleave with your program's output |
| `jfr view deoptimizations-by-reason` and `deoptimizations-by-site` | How often compiled code was thrown away, why, and where |
| `jcmd <pid> Compiler.codecache` | How full the code cache is |
| `jcmd <pid> Compiler.queue` | Methods waiting to be compiled right now |
| `-XX:TieredStopAtLevel=1`, `-Xint` | Experiments: C1 only, or the interpreter only |

For deeper digging, `-XX:+UnlockDiagnosticVMOptions -XX:+LogCompilation` writes an XML log of everything the compilers decided, and the open-source tool JITWatch turns it into a browsable view of each method's bytecode, inlining tree and machine code.

> [!TAKEAWAYS]
> - **HotSpot runs a method in the interpreter first, compiles it with C1 with profiling after a few hundred calls, and recompiles it with C2 after a few thousand**: tier 0 → 3 → 4.
> - **On-stack replacement compiles a hot loop while it runs**, so a method called once still gets fast; PrintCompilation marks it `%`.
> - **Inlining is the optimisation that enables the others**, escape analysis included; small methods are free in hot code.
> - **A call site that sees one or two classes is inlined; three or more makes it megamorphic and a real virtual call**, which The Dyno measured as four times slower.
> - **C2 compiles for what the profile has seen and deoptimises when that changes**: a few deoptimisations during warm-up are normal, repeated ones are a problem, and JFR shows both.
> - **Compiled code lives in a fixed-size code cache; if it fills, compilation stops** and the application slows without an error.

```quiz
? A method is called once at startup and runs a loop of ten million iterations. When does its loop run as compiled code?
- Never: a method is compiled only after thousands of calls
- Only from the second call onwards
+ During that one call: on-stack replacement compiles the loop and switches to it mid-loop
> Back-edge counters make a loop hot even when its method isn't called often, and OSR switches into the compiled loop while it's running. PrintCompilation marks it with `%`.

? PrintCompilation prints `TyreModels$Soft::grip (24 bytes)   made not entrant: not used` just after a level 4 compilation of the same method. What happened?
+ The level 3 version was replaced by the new level 4 version, so no new calls enter it
- The method had a bug and was disabled
- The method is no longer called, so the JVM unloaded its class
> "Made not entrant" means no new call can enter that compiled code. `not used` is the routine reason: a better version replaced it.

? A hot loop calls `shape.area()`. In tests it sees `Circle` and `Square`; in production it also sees `Triangle`. What changes in production?
+ The call site becomes megamorphic: C2 can't inline `area()` and makes a virtual call instead
- Nothing: C2 inlines up to eight classes per call site
- The JVM throws `IncompatibleClassChangeError`
> HotSpot records two receiver classes per call site. With a third, C2 makes a real interface or virtual call, which also stops the optimisations that inlining would have enabled.

? `jfr view deoptimizations-by-site` shows the same method deoptimised hundreds of times in an hour. What does that suggest?
- The code cache is full
- Normal warm-up: every method deoptimises a few hundred times
+ Its compiled code keeps being thrown away because the data keeps breaking C2's assumptions, so the method keeps going back to the interpreter
> A few deoptimisations while a service warms up are normal. Hundreds for one method mean it never settles, and the profile and `-XX:+PrintInlining` will tell you which assumption keeps failing.

? The code cache report shows `full_count=3`. What's the symptom you'd expect, and the fix?
- `OutOfMemoryError: Metaspace`; raise `MaxMetaspaceSize`
- Longer GC pauses; switch to ZGC
+ The JIT stopped compiling, so new hot code ran in the interpreter and the service slowed down; raise `-XX:ReservedCodeCacheSize`
> A full code cache doesn't crash anything. It stops compilation, and the JVM prints a warning. `full_count` tells you it happened.
```
