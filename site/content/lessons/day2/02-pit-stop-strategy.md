---
title: "Lap 4 · Pit-Stop Strategy: Race the Five Collectors"
short: Pit-Stop Strategy
number: "2.2"
day: 2
kind: lab
minutes: 60
summary: Run the same long stint under Serial, Parallel, G1, ZGC and generational Shenandoah, read each collector's GC log, and compare throughput and tail latency to choose the right one for PitWall.
objectives:
  - Switch collectors with one flag and confirm the switch in the banner and the GC log
  - Read GC logs from Serial, Parallel, G1, ZGC and Shenandoah
  - Compare collectors on GC throughput and on p99, p99.9 and maximum latency
  - Explain why repeated runs disagree most in the tail
  - Read pause statistics from a JFR recording
start: checkpoints/02-telemetry
---

A pit stop costs time whatever you do; strategy is about *when* you pay and how much. Garbage collection is the same: every collector pays for the memory it reclaims, but some pay in a few long stops, some in many short ones, and some by running alongside the race. Today you'll run the same stint five times, once per collector, and see the bill.

This lap doesn't change any code. Use your Lap 2 folder or `checkpoints/02-telemetry`.

## Step 1: Know the stint

The `endurance` session streams 40 million telemetry samples. For every sample it does two things that put pressure on the collector:

- It keeps a **rolling window** of the latest 5 million samples, a quarter of a million per car. That's a large **live set**: about 480 MB of `TelemetrySample`s that stay alive for a while and then die, which is the hardest pattern for a generational collector.
- It formats every sample as a radio line for the archive: 4.5 GB of short-lived `String`s, pure garbage.

It times every batch of 10,000 samples, skips the first 50 batches (the **formation lap**, while classes load and the JIT warms up), and reports the percentiles of the rest. A long GC pause lands inside some batch and shows up in the tail: p99, p99.9 and the maximum.

## Step 2: Run G1

Run the **Lap 4 · Endurance (G1)** configuration. Its JVM flags are `-Xmx768m -XX:+UseG1GC -Xlog:gc:file=gc-g1.log`. Or from the terminal:

```console
$ java -Xmx768m -XX:+UseG1GC -Xlog:gc:file=gc-g1.log -jar target/pitwall.jar endurance
🏁 PitWall · endurance · JDK 25.0.5.1+2-LTS · G1 GC · max heap 768 MB · 11 CPUs · pid 27393
🏎️  40,000,000 samples · live window 5,000,000 · archived 4,576 MB of radio lines
⏱  wall 10,822 ms · 3,696,259 samples/s
🛞 GC pauses 174 · total pause 296 ms · GC throughput 97.3%
📊 batch latency after the formation lap (10,000 samples): p50 2.54 ms · p99 5.82 ms · p99.9 9.98 ms · max 12.65 ms
```

Read it line by line:

- **Wall** is the total time; **samples/s** is throughput as the application sees it.
- **GC pauses** counts the stop-the-world pauses and adds up their time. **GC throughput** is the share of wall time *not* spent in pauses: 97.3% here.
- **Batch latency** is the distribution of the 10,000-sample batches. The median batch took 2.54 ms; one in a thousand took 9.98 ms or more; the slowest took 12.65 ms.

```quiz
? What does G1's `GC throughput 97.3%` measure?
+ The share of wall time not spent in stop-the-world pauses
- The share of allocated memory that G1 reclaimed
- The share of CPU left over after all GC work, concurrent work included
> It counts only pauses: 296 ms of them in a 10,822 ms run. Concurrent GC work doesn't show up in it.
```

Open `gc-g1.log`. You'll recognise the lines from the [handout](lesson:garbage-collectors#g1-the-default):

```text
[0.946s][info][gc] GC(8) Pause Remark 168M->81M(264M) 0.257ms
[0.948s][info][gc] GC(8) Pause Cleanup 83M->83M(264M) 0.007ms
[0.948s][info][gc] GC(8) Concurrent Mark Cycle 6.811ms
[1.015s][info][gc] GC(9) Pause Young (Prepare Mixed) (G1 Evacuation Pause) 147M->90M(264M) 1.772ms
[1.128s][info][gc] GC(10) Pause Young (Mixed) (G1 Evacuation Pause) 199M->92M(264M) 2.331ms
```

Count the kinds of pause: `grep -c "Pause Young" gc-g1.log` and `grep -c "Pause Full" gc-g1.log`. In our run it was 108 young pauses and **no** full GCs. `Pause Young` also matches the mixed collections (`Pause Young (Mixed)`), so all 108 are young-generation collections of some kind; remark and cleanup pauses make up the rest of the 174.

## Step 3: Run ZGC

Run the **Lap 4 · Endurance (ZGC)** configuration (`-XX:+UseZGC`, logging to `gc-zgc.log`):

```console
$ java -Xmx768m -XX:+UseZGC -Xlog:gc:file=gc-zgc.log -jar target/pitwall.jar endurance
🏁 PitWall · endurance · JDK 25.0.5.1+2-LTS · ZGC · max heap 768 MB · 11 CPUs · pid 27580
...
⏱  wall 10,620 ms · 3,766,432 samples/s
🛞 GC pauses 141 · total pause 0 ms · GC throughput 100.0%
📊 batch latency after the formation lap (10,000 samples): p50 2.52 ms · p99 4.55 ms · p99.9 15.20 ms · max 18.91 ms
```

`total pause 0 ms` isn't a typo. PitWall reads pause times from the JVM's management beans, which count whole milliseconds, and ZGC's pauses are measured in microseconds. ZGC's log looks different, because there's almost nothing to report about pauses:

```text
[0.004s][info][gc] Using The Z Garbage Collector
[0.194s][info][gc] GC(0) Major Collection (Warmup)
[0.200s][info][gc] GC(0) Major Collection (Warmup) 78M(10%)->50M(7%) 0.007s
[1.136s][info][gc] GC(3) Minor Collection (Allocation Rate)
[1.190s][info][gc] GC(3) Minor Collection (Allocation Rate) 670M(87%)->108M(14%) 0.054s
[2.657s][info][gc] GC(6) Major Collection (Allocation Rate)
[2.720s][info][gc] GC(6) Major Collection (Allocation Rate) 578M(75%)->208M(27%) 0.063s
```

A **Minor Collection** collects the young generation, a **Major Collection** the whole heap, and the reason is in brackets: `Allocation Rate` means ZGC predicted the heap would fill up and started early. The time at the end (54 ms, 63 ms) is how long the *concurrent* cycle took, while PitWall kept running.

If a cycle ever can't keep up, the log says `Allocation Stall`, and the application thread that wanted memory waits. Check: `grep -c "Allocation Stall" gc-zgc.log`. Ours had none.

```quiz
? GC(3) ends with `0.054s`. How long did PitWall stop for that collection?
- 54 ms: the time at the end of the line is the pause
- Not at all: ZGC never stops the application's threads
+ Microseconds: the 54 ms is the concurrent cycle, which ran while PitWall kept going
> ZGC's log times the whole concurrent cycle. Its pauses are microseconds long, which is why PitWall's whole-millisecond counter shows `total pause 0 ms`.
```

## Step 4: Run the other three

The remaining collectors don't have run configurations, so use the terminal:

```console
$ java -Xmx768m -XX:+UseSerialGC -Xlog:gc:file=gc-serial.log -jar target/pitwall.jar endurance
$ java -Xmx768m -XX:+UseParallelGC -Xlog:gc:file=gc-parallel.log -jar target/pitwall.jar endurance
$ java -Xmx768m -XX:+UseShenandoahGC -XX:ShenandoahGCMode=generational -Xlog:gc:file=gc-shen.log -jar target/pitwall.jar endurance
```

(In an IDE, duplicate the G1 configuration and change the collector flag.) Look at the first lines of the Serial log:

```text
[0.011s][info][gc] Using Serial
[0.227s][info][gc] GC(0) Pause Young (Allocation Failure) 77M->25M(278M) 12.785ms
[0.311s][info][gc] GC(1) Pause Young (Allocation Failure) 102M->40M(278M) 7.121ms
```

`Allocation Failure` sounds alarming, but it's just Serial's and Parallel's name for "eden is full". Shenandoah's log is the chattiest: it lists every concurrent phase, between short pauses such as `Pause Init Mark (Young) 0.011ms` and `Pause Final Mark (Young) 0.223ms`.

## Step 5: Compare the five

Fill in a table like this one with your own numbers. Ours, from one run of each on the same laptop:

| Collector | Wall | Pauses | Total pause | GC throughput | p99 | p99.9 | Max |
|---|---|---|---|---|---|---|---|
| Serial | 11,425 ms | 70 | 1,211 ms | 89.4% | 8.76 ms | 118.03 ms | 197.04 ms |
| Parallel | 10,897 ms | 64 | 606 ms | 94.4% | 9.65 ms | 34.02 ms | 104.79 ms |
| G1 | 10,822 ms | 174 | 296 ms | 97.3% | 5.82 ms | 9.98 ms | 12.65 ms |
| ZGC | 10,620 ms | 141 | 0 ms | 100.0% | 4.55 ms | 15.20 ms | 18.91 ms |
| Shenandoah (generational) | 11,126 ms | 165 | 13 ms | 99.9% | 5.95 ms | 15.79 ms | 23.08 ms |

What the table says:

- **The wall times are within 8% of each other.** For this workload, the choice of collector barely changes how much work gets done.
- **The tails are where they differ, by a factor of ten.** Serial's slowest batch took 197 ms, because it stops the world for every collection with one thread, including **six full GCs** of up to 194 ms. Parallel does the same work with nine threads, so its full GCs are shorter, but they're still there.
- **G1 had the best p99.9 and maximum in this run**, with no full GC at all: its concurrent marking and mixed collections kept the old generation under control.
- **ZGC and Shenandoah paused almost not at all**, yet their p99.9 wasn't the lowest. A batch can be slow for reasons other than a pause: GC threads running alongside PitWall take CPU, and barriers add a little to every reference load.

> [!KEY] Collectors differ in the tail, not the total
> All five finished within 8% of each other, but their slowest batches were ten times apart. Compare collectors on tail latency as well as throughput.

```quiz
? Parallel had full GCs in this stint and G1 had none. Why?
- G1's 200 ms pause-time goal doesn't allow full GCs
- G1 runs more GC threads than Parallel
+ G1 marks the old generation concurrently and reclaims it a few regions at a time in mixed collections
> Parallel cleans the old generation only by stopping everything. G1 finds the garbage while PitWall runs and takes old regions a few at a time, which kept the old generation under control.
```

## Step 6: Run it again

Run G1 and ZGC once more each. Here's our second run, a few minutes after the first:

| Collector | Run | p99 | p99.9 | Max |
|---|---|---|---|---|
| G1 | 1 | 5.82 ms | 9.98 ms | 12.65 ms |
| G1 | 2 | 5.92 ms | 12.07 ms | 19.16 ms |
| ZGC | 1 | 4.55 ms | 15.20 ms | 18.91 ms |
| ZGC | 2 | 9.45 ms | 38.07 ms | 99.81 ms |

The medians hardly moved, but ZGC's maximum went from 19 ms to 100 ms. Tail latency is the noisiest number you'll ever measure: one background process waking up, one burst from the IDE, and a concurrent collector that needed a spare core doesn't have one. On another day, on a busier laptop, ZGC's p99.9 in the same stint was 24.52 ms and G1's 17.88 ms.

> [!KEY] Never choose a collector from one run
> Run each candidate several times, on hardware like production's, under production-like load, and compare the distributions. If the tail is what matters, look at p99.9 and the maximum across *all* the runs, not the best one.

## Step 7: Ask JFR for the pauses

The GC log gives one line per collection; JFR can summarise them. Record a G1 run and ask for the pause statistics:

```console
$ java -Xmx768m -XX:+UseG1GC -XX:StartFlightRecording=filename=endurance.jfr -jar target/pitwall.jar endurance
$ jfr view gc-pauses endurance.jfr

GC Pauses
---------

Total Pause Time: 402 ms

Number of Pauses: 171

Minimum Pause Time: 0.00883 ms

Median Pause Time: 2.16 ms

Average Pause Time: 2.35 ms

P90 Pause Time: 5.02 ms

P95 Pause Time: 5.92 ms

P99 Pause Time: 15.2 ms

P99.9% Pause Time: 16.1 ms

Maximum Pause Time: 16.1 ms
```

These are percentiles of the *pauses* themselves, not of PitWall's batches. Notice that this recorded run had 402 ms of pauses where the unrecorded ones had about 300: recording costs a little, and so does every other measurement. `jfr view gc-configuration endurance.jfr` tells you which collector and how many GC threads the run used (`Parallel GC Threads: 9`, `Concurrent GC Threads: 2` on this 11-CPU laptop).

```quiz
? `jfr view gc-pauses` reports `P99 Pause Time: 15.2 ms`. Is that PitWall's p99 batch latency?
+ No: it's the 99th percentile of the 171 GC pauses, not of PitWall's batches
- Yes: JFR measures the same batches, only more precisely
- No: it's the p99 of the concurrent marking cycles
> PitWall times its own batches, and a batch can be slow for reasons other than a pause. JFR's view summarises only the pauses.
```

## Step 8: Choose

For PitWall's pit wall, a person is watching live timing, so a 200 ms freeze is visible and the tail matters more than the last 3% of throughput. On this evidence, **G1 with a sensible `-Xmx`** is the choice: the best worst case in our runs, no full GCs and no tuning.

ZGC is the one to evaluate next if the heap grows to many gigabytes, on a machine with spare cores. Serial is out: its full GCs are exactly the freezes the engineers would notice.

> [!KEY] Choose from your own measurements
> G1 is right for PitWall because of PitWall's own numbers. On another workload the ranking can change completely.

## ✅ Done when

- [ ] You've run the endurance stint under all five collectors and confirmed each one in the banner or the log's first line
- [ ] You've filled in a comparison table with wall time, pauses, GC throughput, p99, p99.9 and max
- [ ] You can point to the `Pause Full` lines that explain Serial's worst batches
- [ ] You've run at least two collectors twice and can say which numbers moved most between runs
- [ ] You've read pause percentiles with `jfr view gc-pauses`
- [ ] You can argue for one collector for PitWall from your own numbers

## 🟣 Purple Sector challenges

Optional, and harder. No code changes: only flags and logs.

> [!CHALLENGE] Ask G1 for shorter pauses
> G1's pause-time goal, `-XX:MaxGCPauseMillis`, is 200 ms by default. Lower it to 5 ms, and predict before you run: will the pauses get shorter? Will the tail latency improve? Will throughput change? You're done when you've run both settings back to back, compared pause count, total pause, GC throughput and p99/p99.9, and can explain the result.
>
> > [!HINT] How G1 meets a pause goal
> > The main lever G1 has is the size of the young generation. A smaller eden means less to copy in each young pause. What else does a smaller eden mean?
>
> > [!HINT] Back to back
> > Run the two settings one after the other, and ideally twice each, so they see the same machine conditions.
>
> > [!ANSWER]
> > ```console
> > $ java -Xmx768m -XX:MaxGCPauseMillis=5 -jar target/pitwall.jar endurance
> > ⏱  wall 12,413 ms · 3,222,309 samples/s
> > 🛞 GC pauses 196 · total pause 528 ms · GC throughput 95.7%
> > 📊 batch latency after the formation lap (10,000 samples): p50 2.60 ms · p99 10.81 ms · p99.9 36.07 ms · max 52.15 ms
> > $ java -Xmx768m -jar target/pitwall.jar endurance
> > ⏱  wall 11,083 ms · 3,609,102 samples/s
> > 🛞 GC pauses 180 · total pause 310 ms · GC throughput 97.2%
> > 📊 batch latency after the formation lap (10,000 samples): p50 2.58 ms · p99 6.06 ms · p99.9 20.82 ms · max 58.43 ms
> > ```
> >
> > Asking for 5 ms made almost everything worse: more pauses (196 against 180), 70% more total pause time, lower throughput, and a p99 and p99.9 nearly twice as high. To aim at 5 ms, G1 shrank the young generation, so it collected more often. But each young pause has to copy whatever is still alive, and with a 480 MB live window that isn't 5 ms of work, so the goal was missed anyway and the pauses just came more often. A pause goal is a request, not a guarantee: set it to what your latency target really needs, and measure.

> [!CHALLENGE] Explain Serial's worst batch
> Serial's slowest batch took 197 ms and its p99.9 was 118 ms, while its typical young pause was a few milliseconds. Find the evidence in `gc-serial.log` that explains the tail, and say why the same thing didn't happen with G1. You're done when you can quote the lines and say what each number in them means.
>
> > [!HINT] Two kinds of pause
> > Count each kind: `grep -c "Pause Young" gc-serial.log` and `grep -c "Pause Full" gc-serial.log`. Then look at the full ones.
>
> > [!HINT] Before, after, committed
> > In `705M->356M(742M)`, which number tells you how full the heap was when the collection started, and which one how much was still alive?
>
> > [!ANSWER]
> > ```text
> > [2.770s][info][gc] GC(31) Pause Full (Allocation Failure) 575M->138M(708M) 97.581ms
> > [7.686s][info][gc] GC(54) Pause Full (Allocation Failure) 705M->356M(742M) 194.464ms
> > [9.652s][info][gc] GC(62) Pause Full (Allocation Failure) 708M->452M(742M) 129.719ms
> > [10.871s][info][gc] GC(67) Pause Full (Allocation Failure) 716M->487M(742M) 115.447ms
> > [11.160s][info][gc] GC(68) Pause Full (Allocation Failure) 692M->510M(742M) 90.075ms
> > [11.508s][info][gc] GC(69) Pause Full (Allocation Failure) 715M->503M(742M) 146.287ms
> > ```
> >
> > Our run had 64 young pauses and 6 full ones. Each full GC started with the heap nearly full (575 to 716 MB of 742 MB committed) and found 138 to 510 MB still alive: the rolling window, which keeps growing until it holds 5 million samples. Serial compacts the whole heap with one thread while PitWall waits, so these six pauses of 90 to 194 ms *are* the tail. G1 reclaims the old generation in small pieces instead: concurrent marking finds the garbage while PitWall runs, and mixed collections take a few old regions in each short pause. Its log has no `Pause Full` at all.

> [!TAKEAWAYS]
> - **Switching collectors is one flag (`-XX:+UseSerialGC`, `UseParallelGC`, `UseG1GC`, `UseZGC` or `UseShenandoahGC`)**, and the banner or the first line of `-Xlog:gc` (`Using …`) confirms which one is running.
> - **On PitWall's endurance stint, all five collectors finished within 8% of each other, but their slowest batches differed by more than ten times**, so compare collectors on tail latency as well as throughput.
> - **Serial's and Parallel's tails come from `Pause Full` collections of the whole heap**, while G1 reclaims the old generation with concurrent marking and mixed collections and avoided full GCs entirely.
> - **ZGC and Shenandoah pause for well under a millisecond, but their concurrent threads compete with the application for CPU**, so their tail latency depends on spare cores.
> - **Tail latency is the noisiest measurement there is**: ZGC's maximum batch went from 19 ms to 100 ms between two runs, so compare collectors over several runs on production-like hardware.
> - **Lowering G1's `-XX:MaxGCPauseMillis` below what the live set allows makes G1 collect more often without making pauses meet the goal**, which raised PitWall's total pause time by 70%.

```quiz
? Serial and G1 finish the endurance stint within 6% of each other in wall time. Why might you still refuse Serial for the pit-wall service?
- Serial uses more memory than G1
+ Serial's full collections stop the application for up to 200 ms, which shows up as its p99.9 and maximum latency
- Serial is deprecated in JDK 25
> Throughput was close; the tail wasn't. A person watching live timing notices a 200 ms freeze, not a 6% difference in total time.

? ZGC reports `total pause 0 ms` but its p99.9 batch latency was 15.20 ms. How can a batch be slow without a pause?
+ ZGC's concurrent threads take CPU from the application, and load barriers add work to reference loads, so batches can slow down without any stop-the-world pause
- PitWall measures ZGC's pauses wrongly, so the 0 is a bug
- ZGC stops the application while printing its log
> Concurrent collectors move work out of pauses, not out of the machine. With few spare cores, that work competes with the application.

? A G1 run and a ZGC run each give one p99.9 figure, and G1's is lower. What should you do before deciding?
- Choose G1: lower is better
- Choose ZGC anyway: its pauses are shorter
+ Run each several times under the same conditions, because tail latency varies a lot from run to run
> In this lab ZGC's maximum went from 19 to 100 ms between two runs. One run per collector can't tell you which one has the better tail.

? You set `-XX:MaxGCPauseMillis=5` for G1, and the total pause time goes *up*. Why?
- G1 ignores the flag below 10 ms and falls back to Serial
+ G1 shrinks the young generation to aim for short pauses, so it collects more often, but each pause still has to copy the live data, so the goal can't be met
- The flag turns on extra logging, which slows the pauses down
> A pause goal is a target G1 aims at by sizing the young generation. If the live data takes longer than the goal to copy, you get more pauses, not shorter ones.
```
