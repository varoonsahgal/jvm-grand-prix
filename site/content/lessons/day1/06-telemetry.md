---
title: "Lap 2 · Telemetry: Profile the Race and Fix the Hot Spots"
short: Telemetry
number: "1.6"
day: 1
kind: lab
minutes: 75
summary: Record the race session with JFR, find the hot spots with jfr view and a flame graph, rewrite the telemetry parser and the lap timer's keys, and make the race about three times faster with an identical result.
objectives:
  - Take a baseline of the race session and record it with JDK Flight Recorder
  - Find the code behind the hot methods with `jfr view` and an async-profiler flame graph
  - Replace a regex-and-split parser with a single left-to-right pass, keeping its validation
  - Replace `String.format` map keys with `int` keys
  - Prove the speed-up with repeated timings, an unchanged checksum and green tests
start: starter
solution: checkpoints/02-telemetry
---

The race session parses 600,000 radio lines five times over (FP1, FP2, FP3, Qualifying and the Race) and builds the leaderboard. The team's theory is that the leaderboard is slow. You're going to find out instead of guessing: record the session, read the profile, fix what it points at, and prove the fix with numbers.

## Step 1: Take a baseline

In a terminal in the `starter` folder, build and run the race three times. Write down all three totals:

```console
$ ./mvnw -q -B package
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 4,452 ms · checksum 3209155712bf0a69
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 3,713 ms · checksum 3209155712bf0a69
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 3,647 ms · checksum 3209155712bf0a69
```

> [!KEY] The spread between runs is your noise floor
> Three runs of the same code spread over 800 ms. A change has to beat that spread clearly before it counts.

## Step 2: Record the race

Run the **Lap 2 · Race (JFR recording)** configuration from your IDE. Its JVM flags start a recording with the `profile` settings and write it to `lap2.jfr` when the race ends:

```text
-XX:StartFlightRecording=filename=lap2.jfr,settings=profile
```

The race runs a little slower while it's recorded, which is normal. Check what's in the file:

```console
$ jfr summary lap2.jfr

 Version: 2.1
 Chunks: 1
 Start: 2026-12-13 01:57:55 (UTC)
 Duration: 5 s

 Event Type                              Count  Size (bytes) 
=============================================================
 jdk.GCPhaseParallel                     16010        407554
 jdk.PromoteObjectInNewPLAB               2897         48746
 jdk.ObjectAllocationSample               1415         21688
...
 jdk.ExecutionSample                       405          4425
...
 jdk.GarbageCollection                      55          1111
```

(Trimmed.) Five seconds of race produced 405 execution samples, 1,415 allocation samples and 55 garbage collections. Those are what the next two steps read.

```quiz
? What is each of the 405 `jdk.ExecutionSample` events?
+ One running thread's call stack, recorded when JFR's sampler looked
- One call to a PitWall method, timed from entry to exit
- One method call that took longer than a threshold
> JFR is a sampling profiler: at regular intervals it records where each running thread is. Counting where the samples land shows where the time goes.
```

## Step 3: Find the hot methods

```console
$ jfr view --width 140 hot-methods lap2.jfr
```

![VS Code's terminal showing jfr view hot-methods: String.indexOf, String.split and regex Pattern methods at the top](/assets/img/screenshots/vscode-jfr-hot-methods.png "hot-methods on the starter's race, in VS Code's terminal. Your percentages will differ a little from run to run; the order is what matters.")

Read the top of the list. Almost every line is JDK code: `String.indexOf`, two different `String.split` methods, half a dozen `java.util.regex.Pattern` methods, `FloatingDecimal` (which is what `Double.parseDouble` calls), and lower down `java.util.Formatter`. Only one PitWall method makes the top ten, `TelemetryParser.parse`.

That's typical. Hot methods tell you *what* the CPU was doing; to fix it, you need to know *who asked*. Write down your guess before the next step: which PitWall lines lead to `Pattern` and `Formatter`?

## Step 4: Find who called them

Open `TelemetryParser.java` (VS Code: {{key:vsc-open}}; IntelliJ: {{key:go-to-class}}). Every line of the starter's `parse` does more work than it looks:

```java title="TelemetryParser.java (starter)"
/** Rejects garbage before we try to parse it. */
private static final String VALID_LINE = "car=\\d+;lap=\\d+;sector=[123];t=\\d+;.*";

public TelemetrySample parse(String line) {
    if (!line.matches(VALID_LINE)) {
        throw new IllegalArgumentException("Not a telemetry line: " + line);
    }
    Map<String, String> fields = new HashMap<>();
    for (String pair : line.split(";")) {
        String[] kv = pair.split("=");
        fields.put(kv[0], kv[1]);
    }
    String[] tyres = fields.get("tyres").split("/");
    return new TelemetrySample(
            Integer.parseInt(fields.get("car")),
            // ... ten more fields, each parsed from its own String
```

`String.matches` looks innocent, but it calls `Pattern.matches`, which **compiles the regular expression every time**: three million compilations over five sessions. Then the line is split into nine `String`s, each split again into two, and the tyres split into four more, and every value is copied into a `HashMap` before being parsed.

To see the callers rather than read for them, draw a flame graph with async-profiler (macOS and Linux):

```console
$ java -agentpath:/opt/homebrew/opt/async-profiler/lib/libasyncProfiler.dylib=start,event=cpu,file=flame-race.html \
    -jar target/pitwall.jar race
```

Open `flame-race.html` in a browser and hover over the widest boxes above `TelemetryParser.parse`:

![An async-profiler flame graph: TelemetryParser.parse spans most of the width, with String.matches and two String.split towers above it](/assets/img/screenshots/flame-race-cpu.png "The starter's race. Above parse: String.matches, with Pattern.compile inside it, then two String.split towers. The narrow tower further right is LapTimer.")

> [!HINT] I'm on Windows (or async-profiler isn't installed)
> Open `lap2.jfr` in JDK Mission Control, go to **Method Profiling**, select `java.util.regex.Pattern.compile()` and look at the **Stack Trace** panel below it: it leads back to `String.matches` and `TelemetryParser.parse`. Or ask JFR which sites allocate the most: `jfr view allocation-by-site lap2.jfr` puts `Pattern.compile()` third.

## Step 5: Check the garbage too

Slow code is often slow because it allocates. Ask JFR what the race allocated:

```console
$ jfr view --width 140 allocation-by-class lap2.jfr

                                                  Allocation by Class

Object Type                                                                                         Allocation Pressure
--------------------------------------------------------------------------------------------------- -------------------
java.lang.String                                                                                                 22.74%
byte[]                                                                                                           18.43%
int[]                                                                                                            15.07%
java.lang.Object[]                                                                                               13.08%
java.lang.String[]                                                                                                6.31%
jdk.internal.math.FloatingDecimal$ASCIIToBinaryBuffer                                                             5.75%
java.util.Formatter$FormatSpecifier                                                                               4.41%
java.util.regex.Pattern$BitClass                                                                                  3.03%
```

(Trimmed.) The `String`s, `byte[]`s and `String[]`s are the split pieces. The `int[]`s and `Pattern$BitClass` objects are regex compilations. And `Formatter$FormatSpecifier` is a clue that something is calling `String.format` in the hot loop. Keep that one in mind for Step 8.

## Step 6: Rewrite the parser

The radio lines always arrive in the same order: `car`, `lap`, `sector`, `t`, `speed`, `rpm`, `throttle`, `brake`, `tyres`. So the parser doesn't need a map or a regex at all. It can walk the line once, left to right, checking each field's name as it goes and parsing each value where it lies.

Replace `TelemetryParser` with this version:

```java title="TelemetryParser.java"
/**
 * Turns one radio line into a {@link TelemetrySample}:
 * <pre>car=44;lap=12;sector=2;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=98.1/98.8/100.2/99.5</pre>
 *
 * The fields always arrive in the same order, so we walk the line once, left to right: no regex, no split,
 * no map, and integers are parsed straight out of the line without a substring.
 */
public final class TelemetryParser {

    public TelemetrySample parse(String line) {
        var c = new Cursor(line);
        int car = c.intField("car=");
        int lap = c.intField(";lap=");
        int sector = c.intField(";sector=");
        long t = c.longField(";t=");
        double speed = c.doubleField(";speed=");
        int rpm = c.intField(";rpm=");
        double throttle = c.doubleField(";throttle=");
        double brake = c.doubleField(";brake=");
        double fl = c.doubleField(";tyres=");
        double fr = c.doubleField("/");
        double rl = c.doubleField("/");
        double rr = c.doubleField("/");
        if (sector < 1 || sector > 3) throw new IllegalArgumentException("Not a telemetry line: " + line);
        return new TelemetrySample(car, lap, sector, t, speed, rpm, throttle, brake, fl, fr, rl, rr);
    }

    /** Reads "name=value" fields from left to right. */
    private static final class Cursor {
        private final String line;
        private int pos;

        Cursor(String line) {
            this.line = line;
        }

        private int valueEnd(String prefix) {
            if (!line.startsWith(prefix, pos)) throw new IllegalArgumentException("Not a telemetry line: " + line);
            pos += prefix.length();
            int end = pos;
            while (end < line.length() && line.charAt(end) != ';' && line.charAt(end) != '/') end++;
            if (end == pos) throw new IllegalArgumentException("Not a telemetry line: " + line);
            return end;
        }

        int intField(String prefix) {
            int end = valueEnd(prefix);
            int v = Integer.parseInt(line, pos, end, 10);
            pos = end;
            return v;
        }

        long longField(String prefix) {
            int end = valueEnd(prefix);
            long v = Long.parseLong(line, pos, end, 10);
            pos = end;
            return v;
        }

        double doubleField(String prefix) {
            int end = valueEnd(prefix);
            double v = Double.parseDouble(line.substring(pos, end));
            pos = end;
            return v;
        }
    }
}
```

Three details make it fast and keep it correct:

- `line.startsWith(prefix, pos)` checks a field's name in place, without creating a substring.
- `Integer.parseInt(line, pos, end, 10)` (a `CharSequence` overload added in Java 9) parses digits where they lie, so integer fields create no `String` at all. Only the doubles still need a `substring`, because `Double.parseDouble` has no such overload.
- Validation isn't lost, it moved: a wrong field name, an empty value or a sector outside 1 to 3 all still throw `IllegalArgumentException("Not a telemetry line: …")`. The old regex checked those same things.

> [!HINT] Can't I just keep `split` and precompile the regex into a `static final Pattern`?
> You can, and it helps: the regex compilation is the single most wasteful thing in the starter. But the splits, the `HashMap` and a `String` for every value remain, so you'd still be doing several times the work of one left-to-right pass. Try it if you're curious, and measure both. Lap 3 benchmarks exactly these alternatives on one field.

## Step 7: Pin the validation down with tests

The starter's tests only reject one kind of bad line. A hand-written parser has more ways to go wrong, so add two tests to `TelemetryParserTest`:

```java title="TelemetryParserTest.java"
@Test
void rejectsAMissingField() {
    assertThrows(IllegalArgumentException.class,
            () -> parser.parse("car=44;lap=12;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=1/2/3/4"));
}

@Test
void rejectsAnImpossibleSector() {
    assertThrows(IllegalArgumentException.class,
            () -> parser.parse("car=44;lap=12;sector=7;t=1;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=1/2/3/4"));
}
```

Run all the tests (VS Code's Testing view, IntelliJ's {{key:run-context}} on the test folder, or `./mvnw -q -B package`). You should have 8 green. Then race three times:

```console
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 1,752 ms · checksum 3209155712bf0a69
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 1,646 ms · checksum 3209155712bf0a69
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 1,706 ms · checksum 3209155712bf0a69
```

```quiz
? The new parser raced in 1,646 to 1,752 ms, against the starter's 3,647 to 4,452 ms, with the same checksum. Is the speed-up real?
- Not yet: only a JMH benchmark can prove a speed-up
+ Yes: the gap is far bigger than the spread between runs, and the result hasn't changed
- You can't tell until you've profiled the new version
> Repeated timings that clear the noise floor, plus an unchanged checksum, are the proof. A profile tells you where the time goes, not whether a fix worked.
```

More than twice as fast, and the same checksum. That's a real result.

> [!KEY] After every fix, profile again
> The hot spot moves. Once the parser is fast, something else is the slowest part, and only a fresh profile shows what it is.

## Step 8: Profile again and fix the lap timer

Record the race again (rerun the **Lap 2** configuration, which overwrites `lap2.jfr`) and look at the allocations:

```console
$ jfr view --width 140 allocation-by-class lap2.jfr
...
byte[]                                                                                                               40.16%
jdk.internal.math.FloatingDecimal$ASCIIToBinaryBuffer                                                                14.08%
java.lang.String                                                                                                     11.17%
dev.pitwall.telemetry.TelemetryParser$Cursor                                                                         10.75%
java.util.ArrayList                                                                                                   6.90%
java.util.Formatter$FormatSpecifier                                                                                   5.81%
java.lang.StringBuilder                                                                                               3.77%
```

The regex classes are gone. `Formatter$FormatSpecifier`, plus the `ArrayList` and `StringBuilder` that `String.format` uses internally, now stand out. They come from `LapTimer.record`, which runs once per line:

```java title="LapTimer.java (starter)"
public void record(TelemetrySample s) {
    String key = String.format("%02d-%03d", s.car(), s.lap());
    LapWindow w = windows.computeIfAbsent(key, k -> new LapWindow(s.car(), s.lap()));
```

Every sample formats a fresh `String` key such as `"44-012"`, which means parsing the format string, building the text, hashing it and comparing it, just to look up a map entry. A car number and a lap number fit in one `int`. Change the map and the two places that build keys:

```diff title="LapTimer.java"
-    private final Map<String, LapWindow> windows = new HashMap<>();
+    private final Map<Integer, LapWindow> windows = new HashMap<>();
+    /** Samples arrive lap by lap, so the window we need is almost always the one we used last. */
+    private LapWindow current;
+
+    static int key(int car, int lap) {
+        return car * 100_000 + lap;
+    }
 
     public void record(TelemetrySample s) {
-        String key = String.format("%02d-%03d", s.car(), s.lap());
-        LapWindow w = windows.computeIfAbsent(key, k -> new LapWindow(s.car(), s.lap()));
+        LapWindow w = current;
+        if (w == null || w.car != s.car() || w.lap != s.lap()) {
+            w = windows.computeIfAbsent(key(s.car(), s.lap()), k -> new LapWindow(s.car(), s.lap()));
+            current = w;
+        }
         w.first = Math.min(w.first, s.t());
 ...
-            LapWindow next = windows.get(String.format("%02d-%03d", w.car, w.lap + 1));
+            LapWindow next = windows.get(key(w.car, w.lap + 1));
```

Two ideas are at work. The `int` key removes all the formatting. And because samples arrive lap by lap, the window for this sample is almost always the one used for the previous sample, so `current` skips the map lookup altogether. Car numbers are below 100 and laps below 100,000, so `car * 100_000 + lap` can't collide.

```quiz
? Why can `car * 100_000 + lap` never give two different laps the same key?
- `HashMap` handles collisions, so keys don't need to be unique
- Multiplying by a round number spreads the keys evenly across the map
+ Laps stay below 100,000, so the lap never spills into the car's part of the number
> A `HashMap` copes with keys that share a hash code, but two laps with the *same key* would share one `LapWindow`. Keeping each part in its own range rules that out.
```

## Step 9: Prove it

Run the tests (8 green), then race three times:

```console
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 1,101 ms · checksum 3209155712bf0a69
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 1,093 ms · checksum 3209155712bf0a69
$ java -jar target/pitwall.jar race
...
🏁 5 sessions in 1,114 ms · checksum 3209155712bf0a69
```

| Version | Three runs | Checksum |
|---|---|---|
| Starter | 4,452 · 3,713 · 3,647 ms | `3209155712bf0a69` |
| New parser | 1,752 · 1,646 · 1,706 ms | `3209155712bf0a69` |
| New parser + `int` keys | 1,101 · 1,093 · 1,114 ms | `3209155712bf0a69` |

About 3.5 times faster than the starter's average, with an identical result. Notice that the spread between runs shrank too: less garbage means fewer GCs to get in the way.

> [!KEY] A speed-up needs three proofs
> Count a speed-up only with repeated timings that beat the noise, green tests and an unchanged checksum. Each one catches a different way to fool yourself.

## Step 10: Time the parser itself

The session's total includes the lap timer and the leaderboard. To see what the parser alone gained, use JDK 25's method timing on both versions. From the `starter` folder:

```console
$ java '-XX:StartFlightRecording:method-timing=dev.pitwall.telemetry.TelemetryParser::parse,filename=mt.jfr' \
    -jar target/pitwall.jar race
$ jfr view --width 140 method-timing mt.jfr
...
Timed Method                                                                             Invocations Minimum Time Average Time Maximum Time
---------------------------------------------------------------------------------------- ----------- ------------ ------------ ------------
dev.pitwall.telemetry.TelemetryParser.parse(String)                                        3,000,000  0.000166 ms  0.000424 ms  3.760000 ms
```

```quiz
? The new `parse` averages 0.000424 ms, but its maximum is 3.760000 ms. Why is the maximum so much higher?
+ The first calls run in the interpreter, before the JIT compiles `parse`
- One radio line was much longer than the rest
- JFR's timing code is slow the first time it runs
> The average covers 3,000,000 calls, nearly all of them compiled. The few slow interpreted calls at the start set the maximum.
```

The new `parse` averages 0.42 µs per line. The starter's averaged 1.25 µs under the same timing (you saw it in the [handout](lesson:telemetry-first#new-in-jdk-25-method-timing)), so the parser itself is about three times faster. The maximum is far higher than the average because the first calls run in the interpreter, before the JIT compiles `parse`.

## ✅ Done when

- [ ] You've written down three baseline race times and opened `lap2.jfr` with `jfr view hot-methods`
- [ ] You can name the PitWall line that made the JVM compile a regex three million times
- [ ] `TelemetryParser` walks each line once, with no regex, `split` or `HashMap`
- [ ] `LapTimer` uses `int` keys, and `String.format` is gone from its hot path
- [ ] `./mvnw -B package` is green with 8 tests
- [ ] Three race runs are clearly faster than your baseline, and every one prints checksum `3209155712bf0a69`

## 🟣 Purple Sector challenges

Optional, and harder. Work on a copy of your finished lab (or of `checkpoints/02-telemetry`), because Lap 5 starts from the checkpoint as it is.

> [!CHALLENGE] Where's the time now?
> The race is three times faster. Profile the new version and find the next bottleneck. You're done when you can name the JDK method that now uses the most CPU *in total* (add up its family of frames) and the allocation that comes with it, and say which line of `TelemetryParser` causes both.
>
> > [!HINT] Use the same two views
> > `jfr view hot-methods` and `jfr view allocation-by-class` on a fresh recording of the new version.
>
> > [!HINT] Add up the family
> > Several of the top methods live in `jdk.internal.math.FloatingDecimal`. Who calls that class?
>
> > [!ANSWER]
> > ```console
> > $ jfr view --width 140 hot-methods lap2.jfr
> > dev.pitwall.telemetry.TelemetryParser$Cursor.valueEnd(String)                                    32  25.00%
> > jdk.internal.math.FloatingDecimal.readJavaFormatString(String, int)                              19  14.84%
> > jdk.internal.math.FloatingDecimal.parseDouble(String)                                            18  14.06%
> > jdk.internal.math.FloatingDecimal.copyDigits(String, byte[], int, int)                            9   7.03%
> > jdk.internal.util.ArraysSupport.mismatch(byte[], int, byte[], int, int)                           8   6.25%
> > ...
> > jdk.internal.math.FloatingDecimal$ASCIIToBinaryBuffer.doubleValue()                               6   4.69%
> > jdk.internal.math.FloatingDecimal.skipWhitespaces(String, int)                                    5   3.91%
> > $ jfr view --width 140 allocation-by-class lap2.jfr
> > byte[]                                                                                       44.79%
> > java.lang.String                                                                             29.90%
> > jdk.internal.math.FloatingDecimal$ASCIIToBinaryBuffer                                        15.65%
> > ```
> >
> > The `FloatingDecimal` frames add up to about 45% of the samples: that's `Double.parseDouble`, called eight times per line by `doubleField`. The allocations are the same story: every `doubleField` creates a `substring` (a `String` and its `byte[]`), and `parseDouble` creates an `ASCIIToBinaryBuffer` to hold the digits. `valueEnd`, the scan for the next `;`, is the biggest single method, but it's doing essential work. (`ArraysSupport.mismatch` is `startsWith` comparing field names.)

> [!CHALLENGE] Parse the doubles yourself
> PitWall's doubles are plain decimals like `301.4`, `0.94` and `98.1`: no signs, no exponents. Write a `doubleField` that parses them in place, without a `substring` and without `Double.parseDouble`, and gives **bit-for-bit identical** results, so the checksum doesn't move. You're done when the 8 tests pass, the checksum is `3209155712bf0a69`, and three race runs beat your Lap 2 version's.
>
> > [!HINT] Digits, then one division
> > Read the digits into a `long` as if the point weren't there (`301.4` becomes `3014`), count the digits after the point, and divide once by the matching power of ten (`3014 / 10.0`).
>
> > [!HINT] Why that's exact
> > A `long` below 2^53 and a power of ten up to 10^22 are both exactly representable as `double`s, and IEEE 754 division is correctly rounded. So `3014 / 10.0` is the closest `double` to 301.4, which is exactly what `Double.parseDouble("301.4")` returns. Multiplying by 0.1 instead would *not* be exact, because 0.1 isn't.
>
> > [!ANSWER]
> > ```java title="TelemetryParser.java (inside Cursor)"
> > private static final double[] POW10 = {1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15};
> >
> > double doubleField(String prefix) {
> >     int end = valueEnd(prefix);
> >     long digits = 0;
> >     int decimals = -1;                       // -1 until we pass the '.'
> >     for (int i = pos; i < end; i++) {
> >         char ch = line.charAt(i);
> >         if (ch == '.') { decimals = 0; continue; }
> >         if (ch < '0' || ch > '9') {          // rare: a sign or an exponent, so let the JDK handle it
> >             double v = Double.parseDouble(line.substring(pos, end));
> >             pos = end;
> >             return v;
> >         }
> >         digits = digits * 10 + (ch - '0');
> >         if (decimals >= 0) decimals++;
> >     }
> >     pos = end;
> >     return decimals > 0 ? digits / POW10[decimals] : digits;
> > }
> > ```
> >
> > Anything unusual (a sign, an exponent) falls back to `Double.parseDouble`, so the method is never wrong, only sometimes not faster. On the course machine:
> >
> > ```console
> > $ ./mvnw -q -B package
> > $ java -jar target/pitwall.jar race
> > ⏱  FP1   parsed 600,000 lines in    166 ms  →   3,593,084 lines/s
> > ...
> > ⏱  Race  parsed 600,000 lines in    119 ms  →   5,032,758 lines/s
> > ...
> > 🏁 5 sessions in 668 ms · checksum 3209155712bf0a69
> > ```
> >
> > Runs on the course machine gave between 656 and 758 ms, against 1,113 to 1,643 ms for the Lap 2 version measured at the same time, and all 8 tests stayed green. In a fresh profile, `FloatingDecimal` has disappeared: `valueEnd` and `startsWith` take over 70% of the samples.

> [!TAKEAWAYS]
> - **Profile before you fix**: PitWall's team blamed the leaderboard, but JFR showed the time going into regex compilation, `String.split` and `String.format`.
> - **`String.matches(regex)` compiles the regular expression on every call**, so in a hot loop it should be a `static final Pattern`, or better, no regex at all.
> - **A parser for a fixed field order can walk the line once with `startsWith(prefix, pos)` and `Integer.parseInt(line, begin, end, 10)`**, with no `split`, no map and no substring for integer fields.
> - **`String.format` keys in a hot map cost a format-string parse, a new `String` and a string hash on every call**; an `int` key such as `car * 100_000 + lap` does the same job for almost nothing.
> - **Profile again after every fix**, because the hot spot moves: once the parser was fixed, `String.format` in `LapTimer` became the next target.
> - **A speed-up counts only with repeated timings, green tests and an unchanged checksum**: the race went from about 3,900 ms to about 1,100 ms with checksum `3209155712bf0a69` every time.

```quiz
? Why was `line.matches(VALID_LINE)` so expensive in the starter's parser?
- Regular expressions are always slower than hand-written code
- The pattern used `.*`, which makes the regex engine backtrack on every line
+ `String.matches` compiles the pattern every time it's called, so the race compiled it three million times
> `String.matches` is shorthand for `Pattern.matches(regex, this)`, which calls `Pattern.compile`. A precompiled `static final Pattern` would have removed most of the cost; the rewrite removed the regex entirely.

? `jfr view hot-methods` shows mostly JDK methods (`String.indexOf`, `Pattern.atom`, `FloatingDecimal`). Does that mean the JDK is the bottleneck?
+ No: hot methods show where the CPU was, and you find the cause in the code that called those methods
- Yes: upgrading the JDK is the fix
- No: JFR attributes your code's time to JDK methods by mistake
> Library methods do the work, but your code decides how often they're called. A flame graph, or JMC's stack-trace panel, leads from the hot method back to the PitWall line.

? Why does `LapTimer` keep a `current` window as well as the map?
+ Samples arrive lap by lap, so the window for a sample is nearly always the one used for the previous sample, and checking it first skips the map lookup
- `HashMap.computeIfAbsent` isn't safe to call for every sample
- The map can't hold more than one window per car
> It's a one-entry cache that exploits the order the data arrives in. The map is still the source of truth whenever the car or lap changes.

? After your fix, the race runs in 1,100 ms, but the checksum changed from `3209155712bf0a69`. What do you do?
- Update the expected checksum: the new parser is more accurate
- Keep the fix if the tests still pass
+ Treat it as a bug: the race result changed, so the fix computes something different, however fast it is
> The checksum covers the leaderboard, which must be identical. A faster wrong answer isn't an optimisation.
```
