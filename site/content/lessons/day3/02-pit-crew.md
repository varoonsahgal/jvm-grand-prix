---
title: "Lap 8 · The Pit Crew: Hot Threads, Deadlocks and Contention"
short: Pit Crew
number: "3.2"
day: 3
kind: lab
minutes: 75
summary: Five things go wrong with the pit crew's threads. Find a thread that's burning a CPU core, a deadlock that stops two crews dead, a thread pool that makes 10,000 radio checks wait in line, and eight threads fighting over one counter. Diagnose each one from the outside with thread dumps and JFR, then fix it and pin the fixes with tests.
objectives:
  - Find a thread that's burning CPU by comparing two thread dumps, and confirm it with JFR
  - Diagnose a deadlock from the JVM's report and fix it with a global lock order
  - Replace a fixed thread pool with virtual threads for work that's mostly waiting
  - Check whether virtual threads pin their carrier inside `synchronized`
  - Find a contended lock with a thread dump and JFR, and replace it with `LongAdder`
start: checkpoints/06-tyre-wear
solution: checkpoints/08-pit-crew
---

A pit stop takes about two seconds and needs twenty people moving at once. When one of them is in the wrong place, the whole stop is slow, and from the pit wall all you see is a car that isn't leaving. Thread problems look the same: the program is slow or stuck, and nothing in the logs says why.

The `crew` session has five scenarios. For each one, diagnose the problem **from the outside first**, with the tools you'd have in production, before you read the code. Start from your Lap 6 or Lap 7 folder, or `checkpoints/06-tyre-wear`:

```console
$ java -jar target/pitwall.jar crew
🏁 PitWall · crew help · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 88277
Scenarios: spike | deadlock | radio [--virtual] | pinning | contention
```

Keep [the threads handout](lesson:threads-under-pressure) open, especially [Reading a thread dump](lesson:threads-under-pressure#reading-a-thread-dump).

## Step 1: Someone is burning a CPU core

Run **Lap 8 · Crew: CPU spike**, or from a terminal:

```console
$ java -jar target/pitwall.jar crew spike
🏁 PitWall · crew spike · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 51110
🔥 One of the crew is burning a CPU core. Find them: jcmd 51110 Thread.print
   Running for 2 minutes (Ctrl+C to stop sooner).
```

Eight helper threads, and your laptop's fan suggests one of them is busy. Which one? In a **second** terminal, take a thread dump, wait five seconds, and take another. Use your own pid:

```console
$ jcmd 51110 Thread.print > dump1.txt
$ jcmd 51110 Thread.print > dump2.txt
$ grep -h -E '^"(radio|weather|timing|fuel|tyre|camera|steward|garage)' dump1.txt dump2.txt | sed 's/ tid=.*//'
"radio-relay" #25 [32771] daemon prio=5 os_prio=31 cpu=0.72ms elapsed=6.00s
"weather-feed" #26 [43011] daemon prio=5 os_prio=31 cpu=0.71ms elapsed=6.00s
"timing-sync" #27 [33283] daemon prio=5 os_prio=31 cpu=0.62ms elapsed=6.00s
"fuel-calc" #28 [33795] daemon prio=5 os_prio=31 cpu=0.62ms elapsed=6.00s
"tyre-blanket-heater" #29 [42755] daemon prio=5 os_prio=31 cpu=5963.94ms elapsed=6.00s
"camera-uplink" #30 [42243] daemon prio=5 os_prio=31 cpu=0.71ms elapsed=6.00s
"steward-inbox" #31 [41987] daemon prio=5 os_prio=31 cpu=0.65ms elapsed=6.00s
"garage-door" #32 [41731] daemon prio=5 os_prio=31 cpu=0.63ms elapsed=6.00s
"radio-relay" #25 [32771] daemon prio=5 os_prio=31 cpu=1.33ms elapsed=11.07s
"weather-feed" #26 [43011] daemon prio=5 os_prio=31 cpu=1.31ms elapsed=11.07s
"timing-sync" #27 [33283] daemon prio=5 os_prio=31 cpu=1.20ms elapsed=11.07s
"fuel-calc" #28 [33795] daemon prio=5 os_prio=31 cpu=1.23ms elapsed=11.07s
"tyre-blanket-heater" #29 [42755] daemon prio=5 os_prio=31 cpu=10925.01ms elapsed=11.07s
"camera-uplink" #30 [42243] daemon prio=5 os_prio=31 cpu=1.37ms elapsed=11.07s
"steward-inbox" #31 [41987] daemon prio=5 os_prio=31 cpu=1.25ms elapsed=11.07s
"garage-door" #32 [41731] daemon prio=5 os_prio=31 cpu=1.21ms elapsed=11.07s
```

Between the two dumps, 5.07 seconds passed. `tyre-blanket-heater` used **4,961 ms** of CPU in that time: a whole core, all the time. The other seven used well under a millisecond each.

```quiz
? The first dump alone shows `tyre-blanket-heater` at `cpu=5963.94ms`. What does that number tell you on its own?
- How much CPU it used in the last second
+ How much CPU it has used since it started, not whether it's busy now
- How long it has been waiting for a lock
> `cpu=` is a running total. Only the difference between two dumps, here 4,961 ms in 5.07 seconds, shows a thread that's busy now.
```

Now look at what the hot thread was doing in the second dump:

```text
"tyre-blanket-heater" #29 [42755] daemon prio=5 os_prio=31 cpu=10925.01ms elapsed=11.07s tid=0x000000099ee16000 nid=42755 runnable  [0x00000001724fe000]
   java.lang.Thread.State: RUNNABLE
	at dev.pitwall.crew.CpuSpike.heatBlankets(CpuSpike.java:41)
	at dev.pitwall.crew.CpuSpike$$Lambda/0x00000ffc01043c38.run(Unknown Source)
	at java.lang.Thread.runWith(java.base@25.0.5.1/Thread.java:1487)
```

`RUNNABLE` at `CpuSpike.java:41`. One dump can catch a thread at any line; a hot thread is at the same place in dump after dump. JFR can confirm it without guessing. Start a five-second recording on the running process and ask for its hot methods:

```console
$ jcmd 51110 JFR.start name=spike duration=5s filename=spike.jfr settings=profile
$ jfr view hot-methods spike.jfr
                                 Java Methods that Execute the Most

Method                                                         Samples Percent
-------------------------------------------------------------- ------- -------
dev.pitwall.crew.CpuSpike.heatBlankets()                           432 100.00%
```

(Wait for the five seconds before running `jfr view`.) Now read the code in `CpuSpike`:

```java
/** Keeps the tyre blankets at exactly 80 °C by checking constantly. Never sleeps. */
static void heatBlankets() {
    while (running) {
        double target = 80;
        blanketTemp += (target - blanketTemp) * 1e-9 + Math.sin(blanketTemp) * 1e-12;
    }
}
```

A **busy loop**: it checks the temperature as fast as the CPU allows, billions of times a second, for blankets that take minutes to warm up. Twenty checks a second is plenty. Fix it to move a twentieth of the way to the target and then sleep for 50 ms:

```java
/** Keeps the tyre blankets at 80 °C. Blankets warm up over minutes, so checking 20 times a second is plenty. */
static void heatBlankets() {
    while (running) {
        double target = 80;
        blanketTemp += (target - blanketTemp) * 0.05;
        LockSupport.parkNanos(50_000_000);
    }
}
```

Rebuild with `./mvnw -q -B package -DskipTests`, run the spike again, and take a dump after a few seconds:

```text
"tyre-blanket-heater" #29 [33539] daemon prio=5 os_prio=31 cpu=4.26ms elapsed=8.16s tid=0x0000000958ee1000 nid=33539 waiting on condition  [0x0000000172a82000]
   java.lang.Thread.State: TIMED_WAITING (parking)
	at jdk.internal.misc.Unsafe.park(java.base@25.0.5.1/Native Method)
	at java.util.concurrent.locks.LockSupport.parkNanos(java.base@25.0.5.1/LockSupport.java:408)
```

4 ms of CPU in 8 seconds, `TIMED_WAITING`. The heater sleeps between checks like the rest of the crew. Stop the session with Ctrl+C or the IDE's stop button.

> [!TIP] Thread dumps from the IDE
> In VS Code, the **VisualVM** view lists processes started from VS Code; its **Thread dump** action takes a dump and opens it in VisualVM, whose **Threads** tab also draws every thread's state over time. In IntelliJ IDEA, the Run tool window has a **Dump Threads** button. On Linux, `top -H -p <pid>` lists the hottest threads by their `nid`.

## Step 2: The pit stop that never ends

Run **Lap 8 · Crew: deadlock**:

```console
$ java -jar target/pitwall.jar crew deadlock
🏁 PitWall · crew deadlock · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 51425
🔧 Pit stops in progress (pid 51425)...
```

And that's all. No error, no CPU, no progress. Take a thread dump:

```console
$ jcmd 51425 Thread.print
...
"front-crew" #25 [32771] prio=5 os_prio=31 cpu=0.24ms elapsed=4.17s tid=0x0000000c12e64000 nid=32771 waiting for monitor entry  [0x0000000170296000]
   java.lang.Thread.State: BLOCKED (on object monitor)
	at dev.pitwall.crew.WheelGunDeadlock.lambda$run$0(WheelGunDeadlock.java:20)
	- waiting to lock <0x00000003c1e7e628> (a java.lang.Object)
...
Found one Java-level deadlock:
=============================
"front-crew":
  waiting to lock monitor 0x0000000c13083560 (object 0x00000003c1e7e628, a java.lang.Object),
  which is held by "rear-crew"

"rear-crew":
  waiting to lock monitor 0x0000000c13083480 (object 0x00000003c1e7e618, a java.lang.Object),
  which is held by "front-crew"

Java stack information for the threads listed above:
===================================================
"front-crew":
	at dev.pitwall.crew.WheelGunDeadlock.lambda$run$0(WheelGunDeadlock.java:20)
	- waiting to lock <0x00000003c1e7e628> (a java.lang.Object)
	- locked <0x00000003c1e7e618> (a java.lang.Object)
	at dev.pitwall.crew.WheelGunDeadlock$$Lambda/0x000000f801043a10.run(Unknown Source)
	at java.lang.Thread.runWith(java.base@25.0.5.1/Thread.java:1487)
	at java.lang.Thread.run(java.base@25.0.5.1/Thread.java:1474)
"rear-crew":
	at dev.pitwall.crew.WheelGunDeadlock.lambda$run$1(WheelGunDeadlock.java:29)
	- waiting to lock <0x00000003c1e7e618> (a java.lang.Object)
	- locked <0x00000003c1e7e628> (a java.lang.Object)
	at dev.pitwall.crew.WheelGunDeadlock$$Lambda/0x000000f801043c38.run(Unknown Source)
	at java.lang.Thread.runWith(java.base@25.0.5.1/Thread.java:1487)
	at java.lang.Thread.run(java.base@25.0.5.1/Thread.java:1474)

Found 1 deadlock.
```

The JVM did the detective work. `front-crew` holds object `...618` and wants `...628`; `rear-crew` holds `...628` and wants `...618`. A cycle of two. The lines are 20 and 29 of `WheelGunDeadlock.java`:

```java
var front = Thread.ofPlatform().name("front-crew").start(() -> {
    for (int i = 0; i < 1_000_000; i++) {
        synchronized (JACK) {
            synchronized (WHEEL_GUN) {
                stops++;
            }
        }
    }
});
var rear = Thread.ofPlatform().name("rear-crew").start(() -> {
    for (int i = 0; i < 1_000_000; i++) {
        synchronized (WHEEL_GUN) {
            synchronized (JACK) {
                stops++;
            }
        }
    }
});
```

The front crew takes the jack, then the wheel gun; the rear crew takes them the other way round. Usually one crew gets both before the other starts, so the code passes a quick test. Sooner or later each crew grabs its first tool at the same moment, and both wait forever.

```quiz
? Why can code with this lock-order bug pass a quick test?
- The JVM breaks a deadlock after a timeout, so a short test recovers
+ The deadlock needs both crews to grab their first tool at the same moment, and a short run may never hit it
- A deadlock needs more than two threads, so two crews rarely hit one
> A deadlock depends on timing. That's why the fix is a lock order that makes the cycle impossible, not a test that happens to pass.
```

Stop the process (Ctrl+C), then fix it the way the handout recommends: **one global lock order**. Make the rear crew take the jack first too:

```java
var rear = Thread.ofPlatform().name("rear-crew").start(() -> {
    for (int i = 0; i < 1_000_000; i++) {
        synchronized (JACK) {          // same order as the front crew
            synchronized (WHEEL_GUN) {
                stops++;
            }
        }
    }
});
```

Update the class comment to say why, so nobody "tidies" it back. Then pin it with a test. Create `src/test/java/dev/pitwall/crew/PitCrewTest.java`:

```java
package dev.pitwall.crew;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import dev.pitwall.util.Args;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/** The pit crew's two concurrency fixes from Lap 8, kept honest by tests. */
class PitCrewTest {

    @Test
    void bothCrewsFinishTheirPitStops() {
        WheelGunDeadlock.stops = 0;
        assertTimeoutPreemptively(Duration.ofSeconds(20),
                () -> WheelGunDeadlock.run(Args.parse(new String[0], 0)));
        assertEquals(2_000_000, WheelGunDeadlock.stops);
    }
}
```

`assertTimeoutPreemptively` runs the code on another thread and fails the test if it hasn't finished in 20 seconds, so a deadlock fails the build instead of hanging it. The `stops` count checks that both crews finished every stop. Rebuild and run it:

```console
$ ./mvnw -q -B package -DskipTests
$ time java -jar target/pitwall.jar crew deadlock
🏁 PitWall · crew deadlock · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 51855
🔧 Pit stops in progress (pid 51855)...
✅ 2,000,000 pit stops done

real	0m0.153s
```

> [!KEY] Prevent deadlock with one lock order
> If every thread takes the jack before the wheel gun, no cycle can form. A test with `assertTimeoutPreemptively` fails the build if one comes back.

## Step 3: Ten thousand radio checks

Before the race, the pit wall radio-checks 10,000 sensors. Each check waits 20 ms for a reply and uses almost no CPU. Run **Lap 8 · Crew: radio (platform pool)**, then **Lap 8 · Crew: radio (virtual threads)**:

```console
$ java -jar target/pitwall.jar crew radio
📻 10,000 radio checks answered (9,896 OK) in 2,337 ms using a pool of 100 platform threads
$ java -jar target/pitwall.jar crew radio --virtual
📻 10,000 radio checks answered (9,896 OK) in 50 ms using virtual threads
```

Work it out before you read on: 10,000 checks of 20 ms each, 100 at a time, is 100 rounds of 20 ms, so **at least 2,000 ms**, however fast the CPU. The pool is the bottleneck, not the work. A bigger pool helps (`--pool 1000` took 268 ms here), but every platform thread costs a native stack and an OS thread.

With virtual threads, all 10,000 checks wait at the same time on 11 carrier threads, and the run takes **50 ms**: one 20 ms wait plus the time to start and finish 10,000 tasks. Forty-six times faster, with fewer OS threads than the pool had.

```quiz
? Why did 10,000 checks finish in 50 ms on only 11 carrier threads?
- Virtual threads run each check faster on the CPU
- The JVM quietly started one OS thread per check
+ A waiting virtual thread unmounts and frees its carrier, so all 10,000 can wait at the same time
> The work is waiting, not computing. With virtual threads the waits overlap, so the run costs one 20 ms wait plus starting and finishing the tasks.
```

Make virtual threads the default in `TeamRadio`, and keep the pool behind a flag for comparison:

```java
boolean virtual = !args.flag("platform"); // virtual threads by default since Lap 8
```

Then change the help text in `PitCrew` to say `radio [--platform]`.

> [!KEY] Virtual threads make waiting cheap, nothing else
> The contention scenario in Step 5 has eight threads that never wait for I/O: virtual threads would run them on the same CPUs, and add the cost of mounting and unmounting.

## Step 4: Does `synchronized` pin?

The `pinning` scenario starts 1,000 virtual threads. Each writes one message to its own car's log, inside a `synchronized` method that waits 10 ms for the disk:

```java
synchronized void write(String msg) throws InterruptedException {
    Thread.sleep(Duration.ofMillis(10)); // waiting for the disk, while holding this car's lock
    lines++;
}
```

Every thread has its own lock, so nobody waits for anybody. If the virtual threads can unmount while they sleep, all 1,000 sleep at once, and the run should take a little over 10 ms. If each sleeping thread **pins** its carrier, only 11 can sleep at a time: 1,000 × 10 ms ÷ 11 carriers is at least **909 ms**. Predict, then run it:

```console
$ java -jar target/pitwall.jar crew pinning
🏁 PitWall · crew pinning · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 51585
📝 1,000 messages logged by virtual threads in 18 ms (11 carrier threads available)
```

18 ms: no pinning. That's JEP 491, in JDK 24 and later. On JDK 21 the same code takes more than a second, which you can prove in the first Purple Sector challenge if you have a JDK 21.

```quiz
? What does the 18 ms tell you?
- The scheduler added extra carriers to make up for the sleeping threads
+ All 1,000 threads slept at once, so none of them pinned its carrier
- Only 11 threads slept at a time, one per carrier
> The output says 11 carriers. Pinned, they'd need at least 909 ms; 18 ms is little more than one 10 ms sleep, so every thread unmounted while it slept.
```

## Step 5: Eight threads, one counter

Eight timing loops each count 5 million sector crossings into one shared counter:

```java
static final class SectorCounter {
    private long crossings;

    synchronized void cross() {
        crossings++;
    }

    synchronized long total() {
        return crossings;
    }
}
```

The answer is always right: 40,000,000. Run **Lap 8 · Crew: contention** three or four times:

```console
$ java -jar target/pitwall.jar crew contention
⏱  40,000,000 sector crossings counted by 8 threads in 1,147 ms
```

Here, five runs took between 950 and 1,687 ms, and on a quieter day the same laptop did it in about 500 ms. A contended lock's speed depends on everything else the machine is doing. Your numbers will differ; the next steps won't.

Forty million increments of a `long` should take a few tens of milliseconds on one core. Where does the time go? Make the run long enough to catch in the act, and take a thread dump while it runs:

```console
$ java -jar target/pitwall.jar crew contention --crossings 60000000
$ jcmd 53242 Thread.print > contention.txt
$ grep -A1 '^"timing-loop' contention.txt | grep State | sort | uniq -c
   7    java.lang.Thread.State: BLOCKED (on object monitor)
   1    java.lang.Thread.State: RUNNABLE
$ grep -A4 '^"timing-loop-0' contention.txt
"timing-loop-0" #25 [26371] prio=5 os_prio=31 cpu=1042.86ms elapsed=4.13s tid=0x0000000b9ed7b000 nid=26371 waiting for monitor entry  [0x000000016f7c2000]
   java.lang.Thread.State: BLOCKED (on object monitor)
	at dev.pitwall.crew.Contention$SectorCounter.cross(Contention.java:17)
	- waiting to lock <0x00000006f1e803f0> (a dev.pitwall.crew.Contention$SectorCounter)
	at dev.pitwall.crew.Contention.lambda$run$0(Contention.java:33)
```

**Seven of eight threads are `BLOCKED`**, all waiting to lock the same `SectorCounter`, while one counts. And each thread has used about 1 second of CPU in 4.13 seconds: eight threads, but only about two cores' worth of work. The rest of the time they're queuing for the lock and handing it on. Stop the run with Ctrl+C.

JFR records each wait for a lock that lasts longer than a threshold, 20 ms by default. These waits are shorter, so lower the threshold for this one event:

```console
$ java -XX:StartFlightRecording:jdk.JavaMonitorEnter#threshold=1ms,filename=cont.jfr -jar target/pitwall.jar crew contention
⏱  40,000,000 sector crossings counted by 8 threads in 1,112 ms
$ jfr view contention-by-site cont.jfr
                                     Contention by Site

StackTrace                                                    Count    Avg.    Max.
------------------------------------------------------------- ----- ------- -------
dev.pitwall.crew.Contention$SectorCounter.cross()             1,408 2.86 ms 11.4 ms
jdk.jfr.internal.PlatformRecorder.periodicTask()                  1 1.74 ms 1.74 ms
```

(Columns narrowed.) 1,408 waits of over a millisecond in one second, all in `SectorCounter.cross()`. Two tools, one answer.

```quiz
? Why did the recording lower the `jdk.JavaMonitorEnter` threshold to 1 ms?
- A lower threshold makes contended locks faster
+ These waits are shorter than the 20 ms default, so JFR wouldn't have recorded them
- JFR records `synchronized` blocks only when you set a threshold
> At the default, `contention-by-site` would have found nothing, which is easy to mistake for "no contention".
```

The fix is the one from [the handout](lesson:threads-under-pressure#shared-state-under-contention): give each thread its own cell with `LongAdder`.

```java
/** Each thread adds to its own cell; only total() adds the cells up. No lock, no fight over one cache line. */
static final class SectorCounter {
    private final LongAdder crossings = new LongAdder();

    void cross() {
        crossings.increment();
    }

    long total() {
        return crossings.sum();
    }
}
```

Add a test to `PitCrewTest` that the counter still counts every crossing when eight threads share it:

```java
@Test
void theCounterCountsEveryCrossing() throws Exception {
    var counter = new Contention.SectorCounter();
    var threads = new Thread[8];
    for (int i = 0; i < threads.length; i++) {
        threads[i] = Thread.ofPlatform().start(() -> {
            for (int n = 0; n < 100_000; n++) counter.cross();
        });
    }
    for (Thread t : threads) t.join();
    assertEquals(800_000, counter.total());
}
```

Rebuild and race again:

```console
$ ./mvnw -q -B package
$ java -jar target/pitwall.jar crew contention
⏱  40,000,000 sector crossings counted by 8 threads in 58 ms
```

**58 ms** (57 to 61 in five runs), about 20 times faster than the lock, and far steadier.

> [!KEY] A hot counter wants `LongAdder`, not a lock
> Seven of eight threads were queuing for one lock while one counted. With a cell per thread, there's nothing to queue for.

## Step 6: Take the flag

Run the whole build. All 15 tests should pass, including both in `PitCrewTest`:

```console
$ ./mvnw -B package
...
[INFO] Tests run: 15, Failures: 0, Errors: 0, Skipped: 0
```

| Scenario | Symptom | Found with | Fix | Before → after |
|---|---|---|---|---|
| spike | One core at 100% | Two thread dumps (`cpu=`), JFR `hot-methods` | Sleep between checks | 4,961 ms of CPU per 5 s → 4 ms in 8 s |
| deadlock | Stuck, no CPU | `Thread.print`: "Found one Java-level deadlock" | One global lock order | Never finishes → 0.15 s |
| radio | Slow, CPU idle | Arithmetic: 10,000 × 20 ms ÷ 100 threads | Virtual threads | 2,337 ms → 50 ms |
| pinning | None on JDK 25 | Timing against a prediction | Nothing: JEP 491 | 18 ms |
| contention | Slow, CPU partly busy | `Thread.print`: 7 of 8 `BLOCKED`; JFR `contention-by-site` | `LongAdder` | 950 to 1,687 ms → 57 to 61 ms |

## ✅ Done when

- [ ] You found `tyre-blanket-heater` from two thread dumps before reading the code, and confirmed it with JFR
- [ ] You can read the JVM's deadlock report and say which thread holds which lock
- [ ] You can explain why the 100-thread pool needs at least 2,000 ms, and why virtual threads don't
- [ ] You predicted the pinning scenario's time on JDK 25 before running it
- [ ] You've seen seven `BLOCKED` timing loops in a thread dump and 1,408 waits in `contention-by-site`
- [ ] `./mvnw -B package` is green with 15 tests

## 🟣 Purple Sector challenges

Optional, and harder.

> [!CHALLENGE] Pinning, then and now
> The repository has a single-file version of the pinning scenario, `extras/PinningCheck.java`, that runs on any JDK from 21 without building. If you have a JDK 21 installed, run it on JDK 21 and on JDK 25, and prove with JFR that the difference is pinning. You're done when you can show both timings and both `pinned-threads` reports.
>
> > [!HINT] Running one file on two JDKs
> > `java SomeFile.java` compiles and runs a single source file. Use the full path to each JDK's `bin/java`, for example from `/usr/libexec/java_home -V` on macOS, or your SDKMAN candidates folder.
>
> > [!HINT] JFR's threshold
> > The `jdk.VirtualThreadPinned` event has a 20 ms threshold by default, and each pin here lasts about 10 ms. Lower it on the command line: `-XX:StartFlightRecording:jdk.VirtualThreadPinned#threshold=1ms,filename=pin21.jfr`. Use JDK 25's `jfr` tool to read both recordings.
>
> > [!ANSWER]
> > ```console
> > $ $JDK21/bin/java -XX:StartFlightRecording:jdk.VirtualThreadPinned#threshold=1ms,filename=pin21.jfr extras/PinningCheck.java
> > JDK 21: 1,000 messages logged by virtual threads in 1,093 ms (11 carrier threads)
> > $ jfr view pinned-threads pin21.jfr
> >                                    Pinned Virtual Threads
> >
> > Method                                     Pinned Count Longest Pinning Total Time Pinned
> > ------------------------------------------ ------------ --------------- -----------------
> > PinningCheck$CarLog.write(String)                 1,000         15.9 ms            11.9 s
> > $ $JDK25/bin/java -XX:StartFlightRecording:jdk.VirtualThreadPinned#threshold=1ms,filename=pin25.jfr extras/PinningCheck.java
> > JDK 25: 1,000 messages logged by virtual threads in 18 ms (11 carrier threads)
> > $ jfr view pinned-threads pin25.jfr
> >
> > No events found for 'Pinned Virtual Threads'.
> > ```
> >
> > (Columns narrowed.) On JDK 21, every one of the 1,000 writes pinned its carrier, for 11.9 seconds of pinned time in total, spread over 11 carriers: 1,093 ms, a little over the 909 ms you predicted. Without the threshold, JFR records almost none of these 10 ms pins, which is easy to mistake for "no pinning". On JDK 25, the same program has no pinned threads at all and takes 18 ms, 60 times faster. If your service must still run on JDK 21, replace `synchronized` with a `ReentrantLock` around blocking code; on JDK 24 and later, you don't need to.

> [!CHALLENGE] AtomicLong, the obvious fix
> A reviewer suggests `AtomicLong` instead of `LongAdder`: "it's lock-free, so it must be as fast, and `get()` is simpler than `sum()`". Before you try it, predict where it lands: near `LongAdder`, near `synchronized`, or somewhere else? Then make the change on a copy, and race all three, interleaved, five times each. You're done when you have the numbers and can explain the order.
>
> > [!HINT] What lock-free doesn't mean
> > `incrementAndGet()` doesn't take a lock, but it still writes to the one `long` that all eight threads write to. Which piece of hardware has to move every time a different core writes it?
>
> > [!HINT] Interleaved
> > The machine's load changes during a session, so run sync, atomic and adder in turn, five rounds, rather than five of one and then five of the next.
>
> > [!ANSWER]
> > ```java
> > private final AtomicLong crossings = new AtomicLong();
> >
> > void cross() {
> >     crossings.incrementAndGet();
> > }
> >
> > long total() {
> >     return crossings.get();
> > }
> > ```
> >
> > Five interleaved rounds on this laptop, in milliseconds:
> >
> > | Round | `synchronized` | `AtomicLong` | `LongAdder` |
> > |---|---|---|---|
> > | 1 | 950 | 1,341 | 57 |
> > | 2 | 1,147 | 1,247 | 58 |
> > | 3 | 1,167 | 1,395 | 58 |
> > | 4 | 1,091 | 1,310 | 61 |
> > | 5 | 1,687 | 1,332 | 59 |
> >
> > `AtomicLong` was **slower than `synchronized`** in four rounds out of five. Lock-free isn't contention-free. Every `incrementAndGet()` needs the cache line holding the counter in its core's cache, exclusively, so with eight cores incrementing, that line moves between cores on almost every increment, and that's what costs the time. A contended `synchronized` lock behaves differently: the threads that can't get it stop and wait, so at any moment fewer cores are fighting over the line, and the holder can increment several times in a row while it has it. `LongAdder` avoids the fight altogether: each thread increments its own cell, on its own cache line, and the cells are added up only when `sum()` is called. It's 20 times faster than either. `AtomicLong` is still the right tool for a value that's updated occasionally and read often, or when you need `compareAndSet`. For a hot counter, use `LongAdder`.

> [!TAKEAWAYS]
> - **Two thread dumps a few seconds apart find a hot thread**: compare each thread's `cpu=`, then read the stack of the one that grew.
> - **The JVM detects deadlocks among monitors for you**: `jcmd <pid> Thread.print` ends with "Found one Java-level deadlock" and the lines involved; one global lock order prevents them, and `assertTimeoutPreemptively` keeps them out of the build.
> - **A fixed pool of N threads can only wait for N things at once**: 10,000 checks of 20 ms took 2,337 ms on 100 platform threads and 50 ms on virtual threads.
> - **On JDK 24 and later, blocking inside `synchronized` doesn't pin a virtual thread**; predict the pinned and unpinned times before you measure, and lower JFR's threshold when you look for short pins.
> - **A contended lock shows up as many `BLOCKED` threads waiting on one object**, and in JFR's `contention-by-site` once you lower the `jdk.JavaMonitorEnter` threshold.
> - **For a counter that many threads update, `LongAdder` beats both `synchronized` and `AtomicLong`**, here by about 20 times.

```quiz
? Two thread dumps taken five seconds apart show a thread's `cpu=` going from 5,964 ms to 10,925 ms. What does that tell you?
+ It used almost 5 seconds of CPU in 5 seconds: it's running flat out on one core
- It has been blocked for 5 seconds
- It was created between the two dumps
> CPU time growing as fast as wall-clock time means the thread never waits. Its stack, in dump after dump, shows where.

? A process is stuck. Its thread dump ends with "Found one Java-level deadlock" listing threads A and B. What's the right long-term fix?
- Restart the process whenever it happens
- Add `Thread.sleep` before each `synchronized` block
+ Make every thread acquire the locks in the same order
> Restarting clears the symptom until the next time. With one global lock order, a cycle of waiting threads can't form.

? A fixed pool of 50 platform threads runs 5,000 tasks, each waiting 100 ms for a remote call. What's the shortest the run can take?
- 100 ms
+ 10 seconds: 5,000 × 100 ms ÷ 50 threads
- 5,000 × 100 ms = 500 seconds
> Only 50 tasks can wait at once, so the tasks run in 100 rounds of 100 ms. With virtual threads all 5,000 could wait together.

? A thread dump of a slow service shows 30 threads `BLOCKED`, all "waiting to lock" the same `MetricsRegistry` object. What's the likely problem?
+ Lock contention: one lock is guarding something that every request updates
- A deadlock between 30 threads
- The garbage collector has stopped those threads
> A deadlock needs a cycle; here everyone is waiting for one holder who's making progress. Shrink what the lock guards, or use a structure built for concurrency, such as `LongAdder` or `ConcurrentHashMap`.

? Why was `AtomicLong` slower than `synchronized` for eight threads incrementing one counter?
- `AtomicLong` takes a lock internally
- `AtomicLong` allocates an object per increment
+ Every increment needs exclusive ownership of the same cache line, so it moves between cores on almost every increment
> Lock-free isn't contention-free. `LongAdder` spreads the increments over separate cells and cache lines.
```
