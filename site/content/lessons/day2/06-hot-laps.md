---
title: "Lap 7 · Hot Laps: Watch the JIT Warm Up, and Throw It Away"
short: Hot Laps
number: "2.6"
day: 2
kind: lab
minutes: 50
summary: Time the same loop thirty times and watch it get 25 times faster as the JIT compilers take over. Turn the compilers off to see what they're worth, then make it rain halfway through and watch C2's compiled code get thrown away, with PrintCompilation, PrintInlining and JFR as witnesses.
objectives:
  - Measure warm-up and line it up with the compilations that cause it
  - Measure what the JIT is worth by running the interpreter alone
  - Trigger a deoptimisation and find it in PrintCompilation and in JFR
  - Read an inlining decision before and after a call site turns megamorphic
  - Remove a megamorphic call site without changing the result
start: checkpoints/06-tyre-wear
---

Qualifying laps are only quick once the tyres are warm. The `warmup` session measures the JVM's version of that.

It runs the same tyre calculation thirty times, one "lap" each, and draws a bar for how long each lap took. Every lap does exactly the same work: 50,000 calls to `grip()` on an array of tyre models. Any change in lap time comes from the JVM, not the code.

This lap doesn't change any code until the challenges. Use your Lap 6 folder or `checkpoints/06-tyre-wear`. Keep [the JIT handout](lesson:the-jit) open: this lab is that handout, live.

## Step 1: Cold tyres

The loop being timed is in `dev.pitwall.jit.Warmup`:

```java
/** The hot loop: every lap of a stint asks the tyre model for grip. */
static double stint(TyreModel[] models, int laps) {
    double total = 0;
    for (int i = 0; i < laps; i++) {
        TyreModel m = models[i % models.length];
        total += m.grip(i % 40, 70 + i % 50);
    }
    return total;
}
```

In the dry, `models` holds a `Soft` and a `Hard`, so the `grip` call alternates between two classes. Run the **Lap 7 · Warm-up** configuration, or from the terminal:

```console
$ java -jar target/pitwall.jar warmup
🏁 PitWall · warmup · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 44976
lap  1 ☀️    1.37 ms  ████████████████████████████████████████
lap  2 ☀️    0.58 ms  █████████████████
lap  3 ☀️    0.20 ms  ██████
lap  4 ☀️    0.18 ms  █████
lap  5 ☀️    0.19 ms  █████
lap  6 ☀️    0.19 ms  █████
lap  7 ☀️    0.12 ms  ████
lap  8 ☀️    0.11 ms  ███
lap  9 ☀️    0.11 ms  ███
lap 10 ☀️    0.11 ms  ███
lap 11 ☀️    0.11 ms  ███
lap 12 ☀️    0.05 ms  ██
lap 13 ☀️    0.05 ms  ██
lap 14 ☀️    0.05 ms  ██
lap 15 ☀️    0.05 ms  ██
...
lap 29 ☀️    0.06 ms  ██
lap 30 ☀️    0.06 ms  ██
🏁 grip checksum 1311450.000
```

The same work went from **1.37 ms to 0.05 ms**, about 25 times faster, in eleven laps. And it didn't slope down smoothly: it dropped in **steps**, with flat stretches in between. Each step is the JVM swapping in a better version of the code. Run it two or three times: the shape stays the same, but the steps can move by a lap.

The last line, `grip checksum`, adds up every result. It will be the same however the code is compiled, and in the challenges it proves that your changes didn't change the answer.

```quiz
? Why does the lap time drop in steps, with flat stretches in between?
- Each step is a garbage collection clearing out earlier laps' objects
+ Each step is the JVM swapping in a better compiled version of the code
- Each step is the CPU's caches filling with the tyre models
> Every lap does the same work, so the change comes from the JVM: each step is a new compilation being installed.
```

## Step 2: No compiler at all

How much is the JIT worth? Run **Lap 7 · Warm-up (interpreter only)**, which adds `-Xint`:

```console
$ java -Xint -jar target/pitwall.jar warmup
🏁 PitWall · warmup · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 44977
lap  1 ☀️    2.25 ms  ████████████████████████████████████████
lap  2 ☀️    2.41 ms  ███████████████████████████████████████████
lap  3 ☀️    2.40 ms  ███████████████████████████████████████████
lap  4 ☀️    2.17 ms  ███████████████████████████████████████
lap  5 ☀️    2.47 ms  ████████████████████████████████████████████
...
lap 29 ☀️    2.35 ms  ██████████████████████████████████████████
lap 30 ☀️    2.41 ms  ███████████████████████████████████████████
🏁 grip checksum 1311450.000
```

No warm-up and no steps: every lap takes about **2.4 ms**, almost **50 times** slower than the warm laps in Step 1. All 30 laps took 74 ms in the interpreter and 4.3 ms with the JIT. Same checksum.

Notice too that lap 1 with the JIT (1.37 ms) was already faster than any interpreted lap. The loop itself was still being interpreted, but it calls `grip` 50,000 times, and by the end of lap 1 the JIT had already compiled `grip`.

> [!KEY] Read early timings with warm-up in mind
> The interpreter alone was almost 50 times slower than warm C2 code. A timing from a JVM's first laps measures the compilers as much as your code.

## Step 3: Watch it compile

Now watch the compilations happen. `-XX:+PrintCompilation` prints a line when a compilation *starts*, and another when compiled code is retired. Filter for the two classes that matter:

```console
$ java -XX:+PrintCompilation -jar target/pitwall.jar warmup | grep -E 'Warmup|TyreModels'
```

Use the handout's [Watching it compile](lesson:the-jit#watching-it-compile) section to read your output. The `grip` methods go through level 3 to level 4, and `stint` through level 3 OSR, level 3, level 4 OSR, and finally level 4.

Without the `grep`, the compiler's lines and the program's lap lines come out mixed in the same terminal, sometimes in the middle of a line. That's messy, but useful: it shows which lap each compilation happened in. Lined up from one run, the story of `stint` goes like this:

| Lap | What the log shows |
|---|---|
| 1 | `Soft::grip` and `Hard::grip` are compiled at level 3, then at level 4. The loop is still interpreted |
| 2 | The loop's back-edge counter passes its threshold: level 3 OSR of the loop (`%`) and a level 3 compilation of `stint` start, then level 4 OSR of the loop |
| 5 to 6 | A level 4 compilation of the whole of `stint` starts, and the level 3 OSR code is retired |
| 9 to 10 | The level 3 `stint` is made not entrant (`not used`): C2's version has taken over |
| 11 on | Nothing more for `stint`. Every lap runs at 0.05 ms |

By the log, C2 took about four laps to compile the whole of `stint`, and the program carried on with the code it already had in the meantime, at 0.11 to 0.19 ms a lap. That's the point of compiling in the background: the program never waits for C2.

```quiz
? What ran `stint` during the four laps that C2 spent compiling it?
- Nothing: the program paused until C2 had finished
- The interpreter, since compiled code can't run during recompilation
+ The code it already had, including the OSR versions of the loop
> Compilation happens on background threads. The program keeps running whatever version is installed until the new one is ready.
```

## Step 4: Make it rain

Rain brings two more tyre models, `Intermediate` and `Wet`. Run **Lap 7 · Warm-up (rain at lap 20)**, which adds `--switch-at 20`. From lap 20, `models` holds all four classes:

```console
$ java -jar target/pitwall.jar warmup --batches 30 --switch-at 20
...
lap 17 ☀️    0.05 ms  ██
lap 18 ☀️    0.06 ms  ██
lap 19 ☀️    0.06 ms  ██
lap 20 🌧    1.01 ms  ██████████████████████████████
lap 21 🌧    0.22 ms  ███████
lap 22 🌧    0.21 ms  ██████
lap 23 🌧    0.20 ms  ██████
lap 24 🌧    0.20 ms  ██████
lap 25 🌧    0.20 ms  ██████
lap 26 🌧    0.20 ms  ██████
lap 27 🌧    0.21 ms  ██████
lap 28 🌧    0.20 ms  ██████
lap 29 🌧    0.20 ms  ██████
lap 30 🌧    0.14 ms  ████
🏁 grip checksum 1277322.500
```

Two things happened, and they're different problems:

1. **Lap 20 took 1.01 ms**, almost as long as the very first lap. The JIT's optimised code was thrown away, and the loop went back to the interpreter.
2. **From lap 21 the laps settle at about 0.20 ms**: warm again, but four times slower than the 0.05 ms dry laps. Even the quicker last lap is nearly three times slower than in the dry.

Four times slower is exactly the step The Dyno measured in `MegamorphicBench`, between two classes and three. The next two steps find both problems in the evidence.

> [!KEY] A deoptimisation costs a lap; megamorphism costs every lap
> Lap 20's 1.01 ms is compiled code being thrown away, once. The 0.20 ms laps after it are the lasting cost of a call site that now sees four classes.

## Step 5: Find the deoptimisation

Run the rain with PrintCompilation and look at the lines just after lap 19:

```console
$ java -XX:+PrintCompilation -jar target/pitwall.jar warmup --switch-at 20 | grep -E 'Warmup::stint|TyreModels'
...
50  266       3       dev.pitwall.jit.TyreModels$Wet::grip (24 bytes)
50  265       3       dev.pitwall.jit.TyreModels$Intermediate::grip (24 bytes)
50  237 %     4       dev.pitwall.jit.Warmup::stint @ 5 (52 bytes)   made not entrant: uncommon trap
50  267 %     4       dev.pitwall.jit.Warmup::stint @ 5 (52 bytes)
51  268       4       dev.pitwall.jit.TyreModels$Intermediate::grip (24 bytes)
51  265       3       dev.pitwall.jit.TyreModels$Intermediate::grip (24 bytes)   made not entrant: not used
51  269       4       dev.pitwall.jit.TyreModels$Wet::grip (24 bytes)
51  266       3       dev.pitwall.jit.TyreModels$Wet::grip (24 bytes)   made not entrant: not used
51  240       4       dev.pitwall.jit.Warmup::stint (52 bytes)   made not entrant: uncommon trap
52  274       3       dev.pitwall.jit.Warmup::stint (52 bytes)
53  285       4       dev.pitwall.jit.Warmup::stint (52 bytes)
54  274       3       dev.pitwall.jit.Warmup::stint (52 bytes)   made not entrant: not used
```

`made not entrant: uncommon trap` appears twice: both of C2's versions of `stint`, the OSR one (237) and the normal one (240), hit a guard that failed and were thrown away. Then `stint` starts over: a fresh level 3 compilation (274) to collect a new profile, and a new level 4 compilation (285) based on it. Meanwhile the new tyre models' `grip` methods are compiled for the first time.

PrintCompilation tells you *that* code was thrown away. JFR tells you why, and where. Record the rain:

```console
$ java -XX:StartFlightRecording=filename=rain.jfr -jar target/pitwall.jar warmup --batches 30 --switch-at 20
$ jfr view deoptimizations-by-reason rain.jfr
                                                Deoptimization by Reason

Reason                                                                         Count
-------------------------------------------------------------------------- ---------
class_check                                                                        9
bimorphic_or_optimized_type_check                                                  6
unstable_if                                                                        5
loop_limit_check                                                                   1
intrinsic_or_type_checked_inlining                                                 1
$ jfr view deoptimizations-by-site rain.jfr
                                                           Deoptimization by Site

Method                                                    Line Number Bytecode Index Count
--------------------------------------------------------- ----------- -------------- -----
dev.pitwall.jit.Warmup.stint(TyreModel[], int)                     41             37     5
java.util.Collections$UnmodifiableCollection$1.hasNext()        1,079              4     4
java.util.Collections$UnmodifiableCollection$1.next()           1,080              4     4
...
```

(Columns narrowed.) The reasons include the whole JVM's run, JDK code too: a few deoptimisations while any program starts are normal.

The site view finds yours: `Warmup.stint`, **line 41, bytecode 37**, five times. Line 41 is `total += m.grip(i % 40, 70 + i % 50);`, and bytecode 37 is the `grip` call in it. `bimorphic_or_optimized_type_check` is the failed guard from the [handout's table](lesson:the-jit#speculate-then-deoptimise): a call site compiled for two classes saw a third.

> [!TIP] Find bytecode 37 yourself
> To check it, run `javap -c -l -cp target/classes dev.pitwall.jit.Warmup` in the terminal. The `LineNumberTable` at the end of `stint` maps bytecode offsets to line numbers, and offset 37 is an `invokeinterface` of `TyreModel.grip`. The `goto 5` at the end of the loop is why OSR compilations of `stint` say `@ 5`.

```quiz
? PrintCompilation already showed `made not entrant: uncommon trap`. What does `deoptimizations-by-site` add?
+ Where the failed guard was: `Warmup.stint`, line 41, bytecode 37, the `grip` call
- How long each deoptimisation stopped the program
- Which of the two JIT compilers produced the code
> PrintCompilation tells you *that* code was thrown away. JFR's views tell you why and where.
```

## Step 6: See the inlining decision change

Why are the rain laps four times slower once they're warm again? Ask C2 what it inlined. `-XX:+PrintInlining` is a diagnostic flag, so it needs unlocking first:

```console
$ java -XX:+UnlockDiagnosticVMOptions -XX:+PrintInlining -jar target/pitwall.jar warmup --switch-at 20 | grep 'grip'
```

The output is long and tangled with the lap lines. Find the lines for `@ 37`. First, C1's compilations at level 3:

```text
@ 37   dev.pitwall.jit.TyreModel::grip (0 bytes)   failed to inline: no static binding
```

C1 doesn't speculate. `grip` is an interface method that could reach any implementation, so C1 makes a real call. Then C2's compilation at level 4, in the dry:

```text
@ 37   dev.pitwall.jit.TyreModels$Soft::grip (24 bytes)   inline (hot)   callee changed to  dev.pitwall.jit.TyreModels$Hard::grip (22 bytes)   inline (hot)   callee changed to  dev.pitwall.jit.Warmup::stint (52 bytes)    \-> TypeProfile (18937/37875 counts) = dev/pitwall/jit/TyreModels$Hard   callee changed to  dev.pitwall.jit.Warmup::stint (52 bytes)    \-> TypeProfile (18938/37875 counts) = dev/pitwall/jit/TyreModels$Soft
```

Ignore the `callee changed to` bookkeeping. C2 inlined **both** `Soft::grip` and `Hard::grip` (`inline (hot)`), because the type profile showed exactly those two classes, almost exactly half each. That's a **bimorphic** call site. Finally, C2's recompilation after the rain:

```text
@ 37   dev.pitwall.jit.TyreModel::grip (0 bytes)   failed to inline: virtual call
```

Four classes: **megamorphic**. C2 now makes a real interface call 50,000 times a lap, and can't optimise the tyre arithmetic together with the loop. That's the 0.05 ms → 0.20 ms.

> [!KEY] Losing inlining costs more than the call
> A megamorphic call site isn't just a slower call: C2 can no longer optimise the callee's code together with the loop around it.

```quiz
? C1 says `failed to inline: no static binding`; C2 after the rain says `failed to inline: virtual call`. What's the difference?
+ C1 never speculates on the receiver's class; C2 does, but gives up once the call site sees more than two
- Both mean that `grip` is too big to inline
- C2's line means `grip` hasn't been compiled yet
> C1 makes a real call to any interface method. C2 inlined two classes in the dry, and stopped only when the call site turned megamorphic.
```

## ✅ Done when

- [ ] You can point at the steps in your warm-up curve and say which compilation caused the last one
- [ ] You've measured the interpreter alone and can say roughly what the JIT is worth here
- [ ] You've found both `made not entrant: uncommon trap` lines in the rain run
- [ ] You've found `Warmup.stint` line 41, bytecode 37, in `jfr view deoptimizations-by-site`
- [ ] You can explain the difference between `inline (hot)` with two type profiles and `failed to inline: virtual call`, and connect it to the four times slower rain laps

## 🟣 Purple Sector challenges

Optional, and harder.

> [!CHALLENGE] C1 only
> `-XX:TieredStopAtLevel=1` stops tiered compilation at level 1: C1 only, with no profiling and no C2. Before you run it, predict the curve: does it warm up faster or slower than the default, and is its final lap time better or worse? Then run the dry warm-up with it and add up the lap times. You're done when you can say after how many laps the default overtakes C1 only, in total time, and name a kind of program where C1 only would be the better choice.
>
> > [!HINT] Two things change
> > Without profiling, C1's code is a little faster than the level 3 code in the default run's early laps. Without C2, there's no late jump to 0.05 ms.
>
> > [!HINT] Totals, not laps
> > A program that runs for 5 laps cares about the sum of 5 laps. Paste both runs into a spreadsheet, or add them up as you go.
>
> > [!ANSWER]
> > ```console
> > $ java -XX:TieredStopAtLevel=1 -jar target/pitwall.jar warmup
> > 🏁 PitWall · warmup · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 45008
> > lap  1 ☀️    1.24 ms  ████████████████████████████████████████
> > lap  2 ☀️    0.52 ms  █████████████████
> > lap  3 ☀️    0.13 ms  ████
> > lap  4 ☀️    0.13 ms  ████
> > ...
> > lap 30 ☀️    0.13 ms  ████
> > ```
> >
> > C1 only reaches its best lap time, **0.13 ms**, by lap 3, and stays there: there's no C2 to improve on it. (A few laps blip to 0.15 to 0.21 ms.) The default needs until lap 11 or 12 to reach 0.05 ms, but then it's more than twice as fast.
> >
> > Added up, from the runs on this page, C1 only is ahead for the first **13 laps** (3.36 ms against 3.37 ms after lap 13). From lap 14 the default leads, and after 30 laps it's 4.30 ms against 5.83 ms. That's the trade: C1 only warms up sooner and never gets as fast. It suits short-lived programs that are finished before C2 would have paid off, such as command-line tools and some build and test runs. A service that runs for hours wants C2.

> [!CHALLENGE] Beat the rain
> Change the code so that the rain doesn't slow the laps down: no 1 ms lap at lap 20, and rain laps as fast as dry ones. Both checksums must stay the same: `1311450.000` in the dry and `1277322.500` with `--switch-at 20`. Work on a copy. You're done when you can show the rain run and the PrintInlining line that explains it.
>
> > [!HINT] Look at the four `grip` methods
> > Open `TyreModels` and read the four classes side by side. What is actually different between them: the code, or only the numbers?
>
> > [!HINT] One class at the call site
> > A call site that only ever sees one class is monomorphic, and C2 inlines it. What if every tyre model were an instance of the same class?
>
> > [!ANSWER]
> > All four `grip` methods compute `base - age * wear - Math.abs(tempC - optimum) * penalty`; only the four numbers differ. So make the numbers data, in one record:
> >
> > ```java
> > package dev.pitwall.jit;
> >
> > /** One class for every compound: the four models differ only in their numbers. */
> > public record TyreCurve(double base, double wearPerLap, double optimumC, double tempPenalty) implements TyreModel {
> >     public double grip(int age, double tempC) {
> >         return base - age * wearPerLap - Math.abs(tempC - optimumC) * tempPenalty;
> >     }
> > }
> > ```
> >
> > and build the arrays in `Warmup.run` from it:
> >
> > ```java
> > TyreModel soft = new TyreCurve(1.10, 0.012, 100, 0.002);
> > TyreModel hard = new TyreCurve(1.00, 0.004, 110, 0.001);
> > TyreModel inter = new TyreCurve(0.92, 0.006, 80, 0.0015);
> > TyreModel wetTyre = new TyreCurve(0.85, 0.005, 65, 0.0012);
> > TyreModel[] dry = {soft, hard};
> > TyreModel[] wet = {soft, hard, inter, wetTyre};
> > ```
> >
> > ```console
> > $ java -jar target/pitwall.jar warmup --batches 30 --switch-at 20
> > ...
> > lap 18 ☀️    0.06 ms  █
> > lap 19 ☀️    0.06 ms  █
> > lap 20 🌧    0.05 ms  █
> > lap 21 🌧    0.05 ms  █
> > lap 22 🌧    0.05 ms  █
> > ...
> > lap 30 🌧    0.05 ms  █
> > 🏁 grip checksum 1277322.500
> > ```
> >
> > The rain is invisible now, and the dry checksum is still `1311450.000`. The arithmetic is the same operations on the same values, so the results are identical to the last bit. PrintInlining shows why:
> >
> > ```text
> > @ 37   dev.pitwall.jit.TyreCurve::grip (28 bytes)   inline (hot)   callee changed to  dev.pitwall.jit.Warmup::stint (52 bytes)    \-> TypeProfile (258047/258047 counts) = dev/pitwall/jit/TyreCurve
> > ```
> >
> > One class in the profile, every time: a **monomorphic** call site, inlined, and no guard that the rain can break. The lesson goes beyond tyres: when subclasses differ only in data, make it data.
> >
> > Another fix you might try is to make `TyreModel` a `sealed` interface and replace the call with a pattern-matching `switch` over the four classes. It produces the same checksums, but on JDK 25 it was slower here: lap 1 took 5.3 ms instead of 1.4 ms (a pattern `switch` is linked through `invokedynamic` the first time it runs), lap 20 still took 1.09 ms, and the rain laps took until lap 29 to get from 0.52 ms down to 0.11 ms. Measure before you assume.

> [!TAKEAWAYS]
> - **The same code got about 25 times faster in eleven laps without changing a line**: the interpreter, then C1, then C2, each taking over in the background.
> - **The interpreter alone was about 50 times slower than warm C2 code**, which is why benchmarks and first requests must be read with warm-up in mind.
> - **PrintCompilation prints when a compilation starts and when code is retired**; `made not entrant: uncommon trap` marks compiled code that a failed guard threw away.
> - **`jfr view deoptimizations-by-site` names the method, line and bytecode where compiled code was thrown away**, and `deoptimizations-by-reason` says which guard failed.
> - **A call site that sees two classes is inlined, and one that sees four is a real interface call**, here four times slower once warm.
> - **When subclasses differ only in their numbers, make the numbers data**: one class at the call site keeps it monomorphic, whatever the data.

```quiz
? A service's latency is high for its first minute after each deploy and fine afterwards. Its code doesn't change during that minute. What's the most likely cause?
+ JIT warm-up: the hot code runs in the interpreter and C1 until C2 has compiled it
- The garbage collector is resizing the heap
- The operating system is caching the jar file
> Same code, slower at first, then fast: that's warm-up. Warm the service up before it takes traffic, or use an AOT cache with method profiles (Lap 9).

? PrintCompilation shows `Warmup::stint (52 bytes)   made not entrant: uncommon trap` right after the rain starts. What happened?
- `stint` threw an exception and was disabled
+ A guard in C2's compiled code failed, because the call site saw classes that the profile had never seen, so the code was thrown away and execution continued in the interpreter
- The code cache was full, so `stint` was evicted
> An uncommon trap is the exit from compiled code when one of C2's assumptions turns out wrong. The method is then profiled again and recompiled.

? After the rain, the laps settle at 0.20 ms instead of 0.05 ms, even when they're warm. Why?
- The `Intermediate` and `Wet` models do more arithmetic
- The deoptimisation left `stint` running in the interpreter
+ With four classes, the `grip` call site is megamorphic: C2 makes a real interface call instead of inlining
> The new models do the same amount of work. PrintInlining shows `failed to inline: virtual call` after the rain, and The Dyno measured the same four times step between two and three classes.

? For which program is `-XX:TieredStopAtLevel=1` most likely a good idea?
+ A command-line tool that runs for half a second
- A web service that runs for weeks
- A batch job that crunches numbers for an hour
> C1 only warms up sooner but never reaches C2's speed. It pays off only when the program ends before C2 would have caught up.
```
