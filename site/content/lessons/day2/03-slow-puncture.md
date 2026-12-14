---
title: "Lap 5 · The Slow Puncture: Find and Fix a Memory Leak"
short: Slow Puncture
number: "2.3"
day: 2
kind: lab
minutes: 75
summary: Watch the pit-lane service run out of memory, tell a leak from a busy heap, find what's being kept with two class histograms and a heap dump, fix both leaks, and pin them down with tests.
objectives:
  - Tell a leak from normal allocation by watching the heap *after* each GC
  - Capture a heap dump automatically on `OutOfMemoryError`
  - Find what's accumulating by comparing two class histograms taken a while apart
  - Trace the reference chain that keeps leaked objects alive
  - Fix a missing `equals`/`hashCode` and a listener that's never removed, and write tests that keep them fixed
start: checkpoints/02-telemetry
solution: checkpoints/05-slow-puncture
---

A slow puncture doesn't stop a car on the first lap. It loses a little air every lap, and twenty laps later the tyre is flat and the car is in the wall. Memory leaks work the same way: the service passes every test, runs fine for an hour, and dies at 3 a.m. with `OutOfMemoryError`.

PitWall's `pitlane` session is the service the engineers keep open all race: it opens a session per car check, reads 20 laps of statistics from a shared cache, and closes the session again. Something in it is losing air. Your job is to find out what, using only the tools a production incident would give you.

## Step 1: Run it until it dies

Run the **Lap 5 · Pit lane (256 MB, dump on OOM)** configuration, or from the terminal in your Lap 2 folder (or `checkpoints/02-telemetry`):

```console
$ java -Xmx256m -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=lap5.hprof -jar target/pitwall.jar pitlane
```

`-XX:+HeapDumpOnOutOfMemoryError` tells the JVM to write a snapshot of the whole heap, a **heap dump**, at the moment it runs out of memory. Put it on every production service: it costs nothing until it's needed, and then it's the best evidence you'll ever get. Let the session run. It reports every two seconds:

![VS Code's terminal: heap after last GC climbs from 45 MB to 249 MB, then OutOfMemoryError and a 260 MB heap dump](/assets/img/screenshots/vscode-lap5-oom.png "Seventy-eight seconds of pit lane in VS Code, ending in java.lang.OutOfMemoryError and a heap dump.")

The end of the run, from a terminal:

```text
⏱  01:14  sessions   3,490 · heap used  241 MB · heap after last GC  239 MB · GCs 12
⏱  01:16  sessions   3,585 · heap used  248 MB · heap after last GC  239 MB · GCs 12
⏱  01:18  sessions   3,680 · heap used  255 MB · heap after last GC  249 MB · GCs 13
java.lang.OutOfMemoryError: Java heap space
Dumping heap to lap5.hprof ...
Heap dump file created [259844834 bytes in 1.413 secs]
```

```quiz
? Why put `-XX:+HeapDumpOnOutOfMemoryError` on every production service?
- It frees the heap by dumping it to disk, so the service survives the error
- It makes the JVM collect more often, so a leak shows up sooner
+ It costs nothing until the JVM runs out of memory, and then it saves the evidence
> The flag only acts at the moment of the `OutOfMemoryError`. The service still dies, but you get a snapshot of everything that filled the heap.
```

## Step 2: Read the right column

Two columns describe the heap, and only one of them tells you about leaks.

- **Heap used** always climbs between collections, then drops: a sawtooth. That's normal: it's garbage waiting to be collected.
- **Heap after last GC** is what was still alive right after the most recent collection. In a healthy service it stays roughly level. Here it climbs at every GC: 45, 119, 162, 171, 198, 216, 228, 239, 249 MB.

That staircase is the signature of a leak. Something keeps every session alive, and every collection finds a bit more to keep. With a 256 MB heap the pit lane lasts 78 seconds; with 8 GB it would last a few hours, which is how leaks reach production.

> [!KEY] A leak shows in the heap after GC
> You don't need PitWall's report to see it. In any GC log, the heap size *after* each collection (the number after the `->`) climbing from one GC to the next tells the same story. Dashboards that plot only "heap used" hide it.

## Step 3: Find what's accumulating

A heap dump is big and slow to analyse. A faster first step is to ask the running JVM what it holds, twice, some time apart, and compare. Start the pit lane again (the same configuration), and in a second terminal take a **class histogram** (a count of live instances and bytes per class) after about 10 seconds and again after about 40:

```console
$ jcmd <pid> GC.class_histogram | head -14
```

Here are the lines that changed, from two histograms of the same run 30 seconds apart:

| Class | Instances after 10 s | Instances after 40 s | Bytes after 40 s |
|---|---|---|---|
| `[D` (`double[]`) | 473 | 1,898 | 124,221,384 |
| `dev.pitwall.pitlane.LapStats` | 9,400 | 37,900 | 1,516,000 |
| `dev.pitwall.pitlane.LapKey` | 9,400 | 37,900 | 909,600 |
| `dev.pitwall.pitlane.PitWallSession` | 470 | 1,895 | 60,640 |
| `dev.pitwall.pitlane.PitWallSession$$Lambda/0x0000000f0104a000` | 470 | 1,895 | 30,320 |

Look at the ratios, because they're the clue:

- **One `PitWallSession`, one lambda and one `double[]` per session survive.** The pit lane had opened about 470 sessions at 10 s and 1,895 at 40 s, and *every one of them* is still alive, even though each was closed in a try-with-resources block. Each holds a 64 KB `double[]` of telemetry: that's the 124 MB.
- **Twenty `LapStats` and twenty `LapKey`s per session survive.** Each session looks up 20 laps in the cache, so the cache is adding 20 new entries every time, instead of finding the entries it already has.

So there are two leaks, and the histogram has already told you which classes to read.

> [!NOTE]
> `GC.class_histogram` runs a full GC before it counts, so everything it reports is really alive. That's exactly what you want for leak hunting, and it's also why you shouldn't run it in a tight loop on a production service.

```quiz
? Twenty `LapKey`s survive for every session, and each session looks up 20 laps. What does that ratio point at?
+ The cache adds new entries on every lookup instead of finding the ones it already has
- The histogram counted dead keys that no GC had collected yet
- Each session builds its own private copy of the cache
> Sessions look up the same laps, so a working cache would stop growing. Twenty new keys per session means every lookup misses.
```

## Step 4: Follow the references in the heap dump

A histogram says *what* is alive; a heap dump can say *why*. Every live object is reachable from a **GC root** (a static field, a local variable on some thread's stack, a JNI reference) through a chain of references. Find that chain and you've found the bug.

Open `lap5.hprof` in VisualVM ({{menu:File > Load…}}, and choose the heap dump file type). In VS Code, the VisualVM view's **Heap dump** action takes a dump of a running process and opens it in VisualVM for you. Then:

1. In the heap dump's **Objects** view, sort by size: `double[]` is at the top, with more than 90% of the heap.
2. Open one of the large `double[]` instances and look at what refers to it.
3. Follow the references back towards the nearest GC root.

Every `double[]` leads back along the same chain:

```text
double[8192]                      64 KB of one session's telemetry
  ← PitWallSession.telemetry
  ← PitWallSession$$Lambda.arg$1   the lambda that this::onFlag created; it captured the session
  ← Object[]                       the ArrayList's backing array
  ← ArrayList.elementData
  ← RaceControl.listeners
  ← RaceControl.INSTANCE           a static field: a GC root
```

A static `RaceControl` holds a list of listeners. Each session added one in its constructor and never removed it, and a method reference to `this::onFlag` keeps the whole session alive, telemetry and all.

> [!HINT] I don't have VisualVM, or it won't open the dump
> The chain above is also visible in the code, now that the histogram has told you where to look. Open `PitWallSession` and read its constructor and `close()`. Then open `RaceControl` and look at what `subscribe` does with its argument.

```quiz
? Every session was closed in a try-with-resources block. Why is each one still alive?
+ `RaceControl`'s static listener list still holds the lambda that captured it
- The session and its lambda refer to each other, and the GC can't collect a cycle
- try-with-resources frees the memory only at the next full GC
> Closing an object doesn't make it garbage; being unreachable does. The chain from the GC root `RaceControl.INSTANCE` still reaches every session.
```

## Step 5: Read the two culprits

The first leak is in `PitWallSession`:

```java title="PitWallSession.java (checkpoint 02)"
public PitWallSession(int car, LapCache cache) {
    this.car = car;
    this.cache = cache;
    RaceControl.get().subscribe(this::onFlag);
}
...
@Override
public void close() {
    // nothing to clean up
}
```

The comment is wrong: there's a subscription to clean up. The second leak is in `LapKey`, the cache's key:

```java title="LapKey.java (checkpoint 02)"
public final class LapKey {
    final int car;
    final int lap;

    public LapKey(int car, int lap) {
        this.car = car;
        this.lap = lap;
    }
```

It has no `equals` or `hashCode`, so it inherits `Object`'s: two `LapKey(44, 7)` objects are different keys, because they're different objects. `LapCache` is a `HashMap<LapKey, LapStats>` and every session creates fresh keys, so `computeIfAbsent` never finds an existing entry. The cache computes everything again and keeps every copy, forever.

## Step 6: Fix the cache key

Make `LapKey` a **record**. A record gets `equals` and `hashCode` from its components, so two keys for the same car and lap are equal:

```java title="LapKey.java"
/**
 * Identifies one lap of one car, used as a cache key. A record gets equals() and hashCode() from its
 * components, so two keys for the same lap are the same key, and the cache finds what it already has.
 */
public record LapKey(int car, int lap) {

    @Override
    public String toString() {
        return "#" + car + " L" + lap;
    }
}
```

> [!WARNING]
> Any class you use as a `HashMap` key or put in a `HashSet` needs `equals` and `hashCode` that agree with each other and depend only on fields that never change. Records give you that for free. A mutable key, or one with only `equals`, leaks just as quietly as this one did.

## Step 7: Fix the listener

To remove a listener you must pass `unsubscribe` the *same object* you passed to `subscribe`. Keep it in a field:

```diff title="PitWallSession.java"
+import java.util.function.Consumer;
 ...
     private Flag lastFlag = Flag.GREEN;
+    /** Kept so we can unsubscribe the same object later: every {@code this::onFlag} is a new one. */
+    private final Consumer<Flag> flagListener = this::onFlag;
 
     public PitWallSession(int car, LapCache cache) {
         this.car = car;
         this.cache = cache;
-        RaceControl.get().subscribe(this::onFlag);
+        RaceControl.get().subscribe(flagListener);
     }
 ...
     @Override
     public void close() {
-        // nothing to clean up
+        RaceControl.get().unsubscribe(flagListener);
     }
```

`PitWallSession` is already used in try-with-resources, so `close()` runs at the end of every session. Now it removes the session from `RaceControl`'s list, and nothing keeps the session alive.

> [!KEY] Unsubscribe with the same object you subscribed
> Every evaluation of `this::onFlag` makes a new object. Keep the listener in a field and pass that field to both calls.

## Step 8: Write the tests that would have caught it

Both leaks passed every existing test, because no test checked what was left behind. Add a small method to `RaceControl` so a test can count its listeners:

```java title="RaceControl.java"
public synchronized int listeners() {
    return listeners.size();
}
```

Then create `src/test/java/dev/pitwall/pitlane/PitLaneLeakTest.java`:

```java title="PitLaneLeakTest.java"
package dev.pitwall.pitlane;

import org.junit.jupiter.api.Test;

import java.util.SplittableRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The two slow punctures from Lap 5, each pinned down by a test so they can't come back. */
class PitLaneLeakTest {

    @Test
    void aClosedSessionStopsListeningToRaceControl() {
        int before = RaceControl.get().listeners();
        try (var session = new PitWallSession(44, new LapCache())) {
            assertEquals(before + 1, RaceControl.get().listeners());
        }
        assertEquals(before, RaceControl.get().listeners());
    }

    @Test
    void theSameLapIsOnlyCachedOnce() {
        var cache = new LapCache();
        var rnd = new SplittableRandom(1);
        for (int i = 0; i < 10; i++) {
            try (var session = new PitWallSession(44, cache)) {
                session.watch(1, 20, rnd);
            }
        }
        assertEquals(20, cache.size());
    }

    @Test
    void equalKeysAreEqual() {
        assertEquals(new LapKey(44, 7), new LapKey(44, 7));
        assertEquals(new LapKey(44, 7).hashCode(), new LapKey(44, 7).hashCode());
    }
}
```

Each test states what *must not* accumulate: a closed session leaves the listener count where it was, and ten sessions watching the same 20 laps leave 20 cache entries, not 200. Run all the tests: 11 green. If you want to see them catch the bugs, undo one fix and run them again.

> [!KEY] A leak test asserts what's left behind
> Both leaks passed every existing test. Counting listeners and cache entries after the sessions close turns a slow leak into a fast, exact failure.

```quiz
? You put the old `LapKey`, without `equals` and `hashCode`, back. What does `theSameLapIsOnlyCachedOnce` do?
- It passes: `computeIfAbsent` never adds a key twice
- It throws `OutOfMemoryError`, because the test leaks too
+ It fails: the ten sessions leave 200 cache entries, not 20
> Each session's keys are new objects, so each of the ten sessions adds its own 20 entries.
```

## Step 9: Prove it in the pit lane

Rebuild and run the pit lane for 20 seconds with the same 256 MB heap:

```console
$ ./mvnw -q -B package
$ java -Xmx256m -jar target/pitwall.jar pitlane --seconds 20
🏁 PitWall · pitlane · JDK 25.0.5.1+2-LTS · G1 GC · max heap 256 MB · 11 CPUs · pid 90355
🛠  Pit lane open. Reports every 2 s; Ctrl+C to stop.
⏱  00:02  sessions     100 · heap used   11 MB · heap after last GC    0 MB · GCs 0
...
⏱  00:12  sessions     580 · heap used   43 MB · heap after last GC    0 MB · GCs 0
⏱  00:14  sessions     675 · heap used    3 MB · heap after last GC    1 MB · GCs 1
⏱  00:16  sessions     770 · heap used    9 MB · heap after last GC    1 MB · GCs 1
⏱  00:18  sessions     865 · heap used   16 MB · heap after last GC    1 MB · GCs 1
⏱  00:20  sessions     965 · heap used   22 MB · heap after last GC    1 MB · GCs 1
🏁 Pit lane closed after 965 sessions (9)
```

The first collection now frees almost everything: **1 MB** survives, where the leaking version kept 45 MB at the same point. "Heap used" goes back to its sawtooth. Run it without `--seconds` and leave it: the heap after GC stays flat for as long as you care to watch.

## ✅ Done when

- [ ] You've seen the pit lane die with `OutOfMemoryError` and found `lap5.hprof`
- [ ] You can explain why "heap after last GC" climbing at every collection means a leak, and "heap used" climbing doesn't
- [ ] You've compared two class histograms and can say what the 1:1:1 and 20:20 ratios told you
- [ ] You can draw the reference chain from a leaked `double[]` to `RaceControl.INSTANCE`
- [ ] `LapKey` is a record, and `PitWallSession.close()` unsubscribes the listener it subscribed
- [ ] `./mvnw -B package` is green with 11 tests, and the pit lane's heap after GC stays at about 1 MB

## 🟣 Purple Sector challenges

Optional, and harder. Work on a copy of your finished lab or of `checkpoints/05-slow-puncture`.

> [!CHALLENGE] The fix that doesn't fix
> A teammate reviews your fix and "simplifies" it: they delete the `flagListener` field and write `RaceControl.get().subscribe(this::onFlag)` in the constructor and `RaceControl.get().unsubscribe(this::onFlag)` in `close()`. It reads well, and it compiles. Predict what happens, then prove it two ways: with the tests, and with 40 seconds of pit lane. You're done when you can quote both and explain the cause.
>
> > [!HINT] What does `this::onFlag` evaluate to?
> > A method reference is an expression that produces an object, a fresh `Consumer` each time it's evaluated. How does `ArrayList.remove(Object)` decide which element to remove?
>
> > [!HINT] Equality of lambdas
> > Lambda and method-reference objects don't override `equals`, so two of them are equal only if they're the same object.
>
> > [!ANSWER]
> > ```console
> > $ ./mvnw -q -B test
> > [ERROR] Failures: 
> > [ERROR]   PitLaneLeakTest.aClosedSessionStopsListeningToRaceControl:18 expected: <10> but was: <11>
> > [ERROR] Tests run: 11, Failures: 1, Errors: 0, Skipped: 0
> > $ ./mvnw -q -B package -DskipTests
> > $ java -Xmx256m -jar target/pitwall.jar pitlane --seconds 40
> > ⏱  00:14  sessions     670 · heap used   46 MB · heap after last GC   45 MB · GCs 1
> > ...
> > ⏱  00:38  sessions   1,825 · heap used  123 MB · heap after last GC  117 MB · GCs 2
> > ⏱  00:40  sessions   1,920 · heap used  129 MB · heap after last GC  117 MB · GCs 2
> > 🏁 Pit lane closed after 1,920 sessions (3)
> > ```
> >
> > The staircase is back. `unsubscribe(this::onFlag)` creates a *new* `Consumer`, and `ArrayList.remove` uses `equals`, which for a lambda object is identity. The new object isn't in the list, so nothing is removed, and no error tells you so. The cache fix still works (the other two tests pass), but every session is kept alive by its listener again. This is the most common listener leak in Java, and the reason the solution keeps the listener in a field.

> [!CHALLENGE] Read the leak from a GC log
> In production you often have a GC log and nothing else. Run the leaking version (checkpoint 02) and the fixed version (checkpoint 05) with `-Xmx256m -Xlog:gc:file=pitlane-gc.log` for about 30 to 50 seconds each, and decide from the two logs alone which one leaks. You're done when you can point to the numbers in each log that prove it.
>
> > [!HINT] Which number matters
> > Each `Pause Young` line ends with `before->after(committed) time`. Compare the *after* numbers from one collection to the next.
>
> > [!HINT] And one more clue
> > Look at the pause times too. A young collection copies everything that's still alive. What happens to its cost when much of eden is still alive?
>
> > [!ANSWER]
> > The leaking version (50 seconds):
> >
> > ```text
> > [0.004s][info][gc] Using G1
> > [13.675s][info][gc] GC(0) Pause Young (Normal) (G1 Evacuation Pause) 48M->45M(256M) 59.542ms
> > [35.869s][info][gc] GC(1) Pause Young (Normal) (G1 Evacuation Pause) 117M->117M(256M) 56.924ms
> > [48.968s][info][gc] GC(2) Pause Young (Normal) (G1 Evacuation Pause) 159M->160M(256M) 31.808ms
> > ```
> >
> > The fixed version (30 seconds):
> >
> > ```text
> > [13.472s][info][gc] GC(0) Pause Young (Normal) (G1 Evacuation Pause) 48M->1M(256M) 6.895ms
> > [25.556s][info][gc] GC(1) Pause Young (Normal) (G1 Evacuation Pause) 40M->1M(256M) 0.996ms
> > ```
> >
> > In the leaking log, almost nothing is freed (`117M->117M`, and even `159M->160M`), and the *after* figure climbs at every collection. In the fixed log, each collection gets back to 1 MB. The pause times tell the same story from the other side: copying 45 to 117 MB of live sessions took 30 to 60 ms per young collection, while the fixed version's collections took 7 ms and then 1 ms, because there was almost nothing left to copy. A leak makes every GC slower, long before it causes an `OutOfMemoryError`.

> [!TAKEAWAYS]
> - **A leak shows as the heap *after* GC climbing from one collection to the next**; "heap used" climbing between collections is just garbage waiting to be collected.
> - **Run every production service with `-XX:+HeapDumpOnOutOfMemoryError`**, so the first `OutOfMemoryError` leaves a heap dump behind instead of only a stack trace.
> - **Two `GC.class_histogram`s taken a while apart show what's accumulating, and the ratios between growing classes point at the cause**: one leaked `PitWallSession` per session, and 20 `LapKey`s per session from a cache that never hit.
> - **Every leaked object is kept alive by a chain of references from a GC root**, and in PitWall that chain ran from the static `RaceControl.INSTANCE` through its listener list to each session's 64 KB array.
> - **A `HashMap` key without `equals` and `hashCode` makes the map grow forever**, because equal keys are treated as different; a record supplies both from its components.
> - **To unsubscribe a listener you must pass the same object you subscribed**, so keep a method reference such as `this::onFlag` in a field: each evaluation creates a new object, and `unsubscribe(this::onFlag)` silently removes nothing.

```quiz
? A service's dashboard shows "heap used" climbing from 200 MB to 1.8 GB and dropping back to 200 MB every few minutes. Is it leaking?
+ Not from this evidence: that's the normal sawtooth of garbage being collected; a leak shows as the heap *after* GC climbing
- Yes: the heap grows to 1.8 GB, so something is being kept
- Yes: a healthy service's heap stays flat
> Every Java service's "heap used" climbs between collections. What matters is what's left after each collection. Here it returns to 200 MB every time.

? Two class histograms, 30 seconds apart, show `PitWallSession` going from 470 to 1,895 instances while the pit lane opened and closed about 1,425 sessions in between. What does that tell you?
- The JVM hasn't run a GC yet, so the histograms include garbage
+ Every session created in those 30 seconds is still alive, so something keeps a reference to each one after it's closed
- The pit lane keeps the last 1,895 sessions in a cache on purpose
> `GC.class_histogram` collects first, so it counts only live objects. A 1:1 growth with sessions opened means none of them are ever freed.

? `LapKey` has fields `car` and `lap`, but no `equals` or `hashCode`. What happens in `cache.computeIfAbsent(new LapKey(44, 7), ...)` the second time it's called for car 44, lap 7?
- It finds the first entry, because the fields are equal
- It throws, because `HashMap` requires keys that implement `Comparable`
+ It computes the stats again and adds a second entry, because the new key is a different object and `Object.equals` compares identity
> Without `equals` and `hashCode`, every new key object is a new key, so a cache keyed on them never hits and never stops growing. A record fixes both at once.

? Why does `unsubscribe(this::onFlag)` fail to remove the listener that `subscribe(this::onFlag)` added?
+ Each evaluation of `this::onFlag` creates a new object, and lambda objects are only equal to themselves, so `List.remove` finds no match
- `onFlag` isn't public, so the method reference can't be resolved twice
- `ArrayList.remove` only removes elements added by the same thread
> Keep the listener in a field and pass that same object to both `subscribe` and `unsubscribe`.
```
