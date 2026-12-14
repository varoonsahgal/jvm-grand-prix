---
title: "Lap 1 · The Engine Bay: Look Inside a Running JVM"
short: The Engine Bay
number: "1.4"
day: 1
kind: lab
minutes: 50
summary: Start PitWall's garage, then use jcmd to read its flags, heap, class histogram, threads and native memory; measure what compact object headers save; and find out how deep a recursion can go.
objectives:
  - Find a running JVM's process id and send it diagnostic commands with `jcmd`
  - Read the final flags, heap layout and class histogram of a running JVM
  - Account for a process's RSS with a Native Memory Tracking summary
  - Measure the heap and RSS saved by compact object headers on real data
  - Show how `-Xss` and the JIT set the maximum depth of a recursion
start: starter
---

In the last handout you met the parts of a running JVM on paper. Now you'll look at them in a live one. PitWall's `garage` session loads a million telemetry samples and four million sector splits, sends 200 pit-crew threads to stand by, then idles so you can look around. You won't change any code in this lap: the point is to learn the tools you'll use in every lap after it.

## Step 1: Start the garage

Run the **Lap 1 · Garage (512 MB heap, NMT)** configuration from your IDE (VS Code's Run and Debug view, or IntelliJ's **Day 1** folder). Its JVM flags are `-Xmx512m -XX:NativeMemoryTracking=summary`. Or start it from a terminal in the `starter` folder:

```console
$ java -Xmx512m -XX:NativeMemoryTracking=summary -jar target/pitwall.jar garage
🏁 PitWall · garage · JDK 25.0.5.1+2-LTS · G1 GC · max heap 512 MB · 11 CPUs · pid 86958
🧰 Heap: 1,000,000 telemetry samples + 4,000,000 sector splits loaded · 205 MB used after GC
🧑‍🔧 Pit crew: 200 platform threads standing by
📏 Process RSS: 374 MB   (max heap is 512 MB)

🔧 Engine idling. Look inside from another terminal:
     jcmd 86958 VM.native_memory summary
     jcmd 86958 GC.class_histogram | head -8
   Press Enter here to stop.
```

Leave it running. Write down the two numbers that matter: **205 MB used after GC** and **RSS 374 MB**. By the end of this lap you'll know where the other 169 MB went.

## Step 2: Find the JVM with `jcmd`

Open a second terminal (the IDE's own terminal is fine). `jcmd` with no arguments lists every JVM you can talk to, with its process id:

```console
$ jcmd
12436 target/pitwall.jar garage
12558 jdk.jcmd/sun.tools.jcmd.JCmd
```

(Trimmed: your IDE's own JVMs are in the list too.) The second line is `jcmd` itself, which is also a Java program. Every run gets a new pid, so use your garage's pid in every command below. The outputs on this page come from several runs, which is why their pids differ; this one was started with `--seconds 12`, an option that stops the garage by itself.

`jcmd <pid> help` lists every command the JVM accepts. You'll use a handful of them all week. Start with two easy ones:

```console
$ jcmd 12436 VM.version
12436:
OpenJDK 64-Bit Server VM version 25.0.5.1+2-LTS
JDK 25.0.5.1
$ jcmd 12436 VM.command_line
12436:
VM Arguments:
jvm_args: -Xmx512m -XX:NativeMemoryTracking=summary 
java_command: target/pitwall.jar garage --seconds 12
java_class_path (initial): target/pitwall.jar
Launcher Type: SUN_STANDARD
```

`VM.command_line` is the fastest way to answer "which flags is production *actually* running with?" It shows what was passed, whoever started the process.

> [!HINT] `jcmd` says "AttachNotSupportedException" or doesn't list the garage
> `jcmd` can only attach to JVMs started by the same operating-system user, with a JDK of the same or a newer version. Check that `jcmd` comes from your JDK 25 (`jcmd -h` works, and `which jcmd` points into the same JDK as `java`). In a container, run `jcmd` inside the container.

## Step 3: Read the flags the JVM settled on

`VM.flags` prints every flag that isn't at its built-in default, including the ones ergonomics chose:

```console
$ jcmd 86958 VM.flags
```

The output is one long line. Find these in it (the pid is the garage from Step 1, 86958):

| Flag | Value | Who chose it |
|---|---|---|
| `-XX:MaxHeapSize` | `536870912` (512 MB) | You, with `-Xmx512m` |
| `-XX:+UseG1GC` | | Ergonomics: this machine counts as a "server class" machine |
| `-XX:G1HeapRegionSize` | `1048576` (1 MB) | Ergonomics, from the heap size |
| `-XX:InitialHeapSize` | `301989888` (288 MB) | Ergonomics: a share of the machine's memory |
| `-XX:CICompilerCount` | `4` | Ergonomics, from the CPU count |
| `-XX:NativeMemoryTracking` | `summary` | You |

`-XX:+PrintFlagsFinal` shows the same values before a program starts; `VM.flags` shows them in a running one.

> [!KEY] Ask the running JVM, not the deploy script
> `VM.command_line` shows what the process was started with, and `VM.flags` the values after ergonomics. Neither needs a restart.

## Step 4: Look at the heap

`GC.heap_info` shows the heap's size and how G1 has divided it:

```console
$ jcmd 86958 GC.heap_info
86958:
garbage-first heap   total reserved 524288K, committed 353280K, used 216257K [0x0000000460000000, 0x0000000480000000)
 region size 1024K, 8 young (8192K), 2 survivors (2048K)
```

512 MB is reserved (your `-Xmx`), 345 MB is committed so far, and 211 MB is in use. G1 splits the heap into 1 MB **regions**; right now 8 of them are young regions, where new objects go. Day 2 is about what G1 does with them.

```quiz
? `GC.heap_info` says `committed 353280K, used 216257K`. What fills the difference?
- Garbage waiting for the next collection
+ Empty space G1 has committed, ready for new objects
- Memory the JVM has leaked and can't use again
> Committed is what the heap has taken from the operating system; used is what objects occupy. The rest is empty space, ready for new ones.
```

## Step 5: Weigh the objects

Before you run the next command, predict. `SectorSplit` is `record SectorSplit(int car, int millis)`, and `TelemetrySample` holds four `int`s, a `long` and seven `double`s. How many bytes does each instance take? (The [last handout](lesson:inside-the-engine-bay#what-an-object-costs) has the rule.)

Now check with a **class histogram**, which counts the live objects of each class:

```console
$ jcmd 86958 GC.class_histogram | head -8
86958:
 num     #instances         #bytes  class name (module)
-------------------------------------------------------
   1:       4000000       96000000  dev.pitwall.garage.SectorSplit
   2:       1000000       96000000  dev.pitwall.telemetry.TelemetrySample
   3:             1       16000016  [Ldev.pitwall.garage.SectorSplit;
   4:          1269        4156480  [Ljava.lang.Object; (java.base@25.0.5.1)
   5:         10754         468160  [B (java.base@25.0.5.1)
```

Divide bytes by instances: 24 bytes per `SectorSplit` and 96 per `TelemetrySample`. Line 3 is the one array that holds all the splits, and `[B` is `byte[]`, mostly the contents of `String`s.

> [!WARNING]
> `GC.class_histogram` runs a full garbage collection first, so it counts only live objects, and it pauses the application while it does. On a large production heap that pause can take seconds. Use it on purpose, not in a loop.

## Step 6: Account for every megabyte

Now the main event. Ask for the native memory summary:

```console
$ jcmd 86958 VM.native_memory summary
86958:

Native Memory Tracking:

(Omitting categories weighting less than 1KB)

Total: reserved=2441837KB, committed=463997KB
       malloc: 31133KB #20177, peak=47019KB #13716
       mmap:   reserved=2410704KB, committed=432864KB

-                 Java Heap (reserved=524288KB, committed=353280KB)
                            (mmap: reserved=524288KB, committed=353280KB, at peak)

-                     Class (reserved=1048736KB, committed=352KB)
                            (classes #1374)
...
-                    Thread (reserved=463832KB, committed=17368KB)
                            (threads #227)
                            (stack: reserved=463056KB, committed=16592KB, peak=16592KB)
...
-                      Code (reserved=249919KB, committed=7903KB)
...
-                        GC (reserved=62258KB, committed=58946KB)
...
```

(Trimmed: the full report has about twenty categories.) Fill in this table from your own output, in committed MB:

| Area | Committed | What it is |
|---|---|---|
| Java Heap | 345 MB | Your objects, plus empty space G1 has committed for new ones |
| GC | 58 MB | G1's bookkeeping for that heap |
| Thread | 17 MB | 227 thread stacks: your 200 crew, plus the JVM's own threads |
| Shared class space | 14 MB | The CDS archive of the JDK's own classes |
| Code | 8 MB | Machine code from the JIT, and the interpreter |
| Everything else | about 12 MB | Class metadata, symbols, compiler arenas, NMT itself |

Count the threads: 227 is 200 crew threads plus 27 of the JVM's own (compiler threads, GC threads, the reference handler and a few more). `jcmd 86958 Thread.print` lists them all, with the CPU time each has used. Day 3 uses it to catch a runaway thread.

The table adds up to 453 MB committed, more than the 374 MB RSS, because committed pages only become resident once they're touched. The heap committed 345 MB but holds only 211 MB of objects.

> [!KEY] NMT accounts for every megabyte above the heap
> The RSS above the heap isn't a mystery: it's the GC, the threads, the shared classes and the code cache. When a process outgrows its heap, NMT shows where the rest went.

```quiz
? NMT's committed total is 453 MB, but the RSS is only 374 MB. How can that be?
- NMT counts reserved memory as committed
- RSS leaves out the Java heap
+ Committed pages only become resident once they're touched
> Committed memory is promised by the operating system; RSS counts only the pages in RAM right now.
```

## Step 7: Try the VisualVM view (VS Code)

If you use VS Code, open the **VisualVM** view in the activity bar. When you start a configuration from Run and Debug, the view picks up the new process as **Process: starter (pid …)** and offers **Thread dump**, **Heap dump**, **CPU sampler**, **Memory sampler** and **JFR**. Each one does its job on the running process and opens the result in VisualVM.

For a JVM started outside VS Code, click **Process** and select it from the list. Take a thread dump and find one of the `crew-` threads:

```text
"crew-0" #31 [34563] daemon prio=5 os_prio=31 cpu=0.13ms elapsed=6.17s tid=0x000000081923c010 nid=34563 waiting on condition  [0x0000000170fb6000]
   java.lang.Thread.State: WAITING (parking)
	at jdk.internal.misc.Unsafe.park(java.base@25.0.5.1/Native Method)
	- parking to wait for  <0x0000000472c64cb0> (a java.util.concurrent.CountDownLatch$Sync)
```

The crew member has used 0.13 ms of CPU in six seconds: it's waiting on a `CountDownLatch` for the car to come in. In IntelliJ, run `jcmd <pid> Thread.print` in the built-in terminal ({{key:terminal}}) to see the same thing.

> [!NOTE]
> The first time the VisualVM extension starts VisualVM, VisualVM asks you to accept its license. Read it and accept it yourself if you're happy to; nothing in the course depends on it, because every step also works with `jcmd`.

Press **Enter** in the garage's terminal to stop it. It prints `🏁 Garage closed.`

## Step 8: Shrink every object

Run the **Lap 1 · Garage (compact headers)** configuration, which adds `-XX:+UseCompactObjectHeaders`. Or from the terminal:

```console
$ java -Xmx512m -XX:+UseCompactObjectHeaders -jar target/pitwall.jar garage
🏁 PitWall · garage · JDK 25.0.5.1+2-LTS · G1 GC · max heap 512 MB · 11 CPUs · pid 87380
🧰 Heap: 1,000,000 telemetry samples + 4,000,000 sector splits loaded · 166 MB used after GC
🧑‍🔧 Pit crew: 200 platform threads standing by
📏 Process RSS: 317 MB   (max heap is 512 MB)
```

Take the class histogram again:

```console
$ jcmd 87380 GC.class_histogram | head -6
87380:
 num     #instances         #bytes  class name (module)
-------------------------------------------------------
   1:       1000000       88000000  dev.pitwall.telemetry.TelemetrySample
   2:       4000000       64000000  dev.pitwall.garage.SectorSplit
   3:             1       16000016  [Ldev.pitwall.garage.SectorSplit;
```

Fill in the comparison:

| | Standard headers | Compact headers | Saved |
|---|---|---|---|
| `SectorSplit` | 24 bytes | 16 bytes | 33% |
| `TelemetrySample` | 96 bytes | 88 bytes | 8% |
| Heap used after GC | 205 MB | 166 MB | 19% |
| Process RSS | 374 MB | 317 MB | 15% |

The array of references didn't change: compact headers shrink object headers, not references. Stop the garage with **Enter**.

> [!KEY] One flag shrank every object
> `-XX:+UseCompactObjectHeaders` cut the garage from 205 MB to 166 MB of live heap, with no code change. Small objects like `SectorSplit` gain the most.

```quiz
? Each `SectorSplit` shrank from 24 to 16 bytes, yet the `SectorSplit[]` line stayed at 16,000,016 bytes. Why?
- Compact headers apply only to your own classes, not to arrays
+ The array is almost all references, and compact headers don't shrink references
- References grew to hold the class pointer that the header gave up
> The array holds one reference per split, and references keep their size. Only the 4,000,000 objects themselves got smaller.
```

## Step 9: How deep can a lap go?

The `replay` session replays a lap recursively, one stack frame per corner, until the stack runs out. Run it three times: with the default stack, with the **Lap 1 · Replay (256k stack)** configuration, and with an 8 MB stack from the terminal:

```console
$ java -jar target/pitwall.jar replay
🏁 PitWall · replay · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 87564
💥 StackOverflowError after 19,609 corners
$ java -Xss256k -jar target/pitwall.jar replay
🏁 PitWall · replay · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 87565
💥 StackOverflowError after 804 corners
$ java -Xss8m -jar target/pitwall.jar replay
🏁 PitWall · replay · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 87566
💥 StackOverflowError after 85,005 corners
```

An eighth of the default stack would suggest about 2,450 corners at 256 KB, and you got 804. The [handout](lesson:inside-the-engine-bay#stacks-and-recursion) explains why: at that depth, `replay` is still running in the interpreter, whose frames are much bigger than the JIT's. Run the default once more and you may see a slightly different number, because it depends on when the JIT finishes compiling `replay`.

```quiz
? Why can the default stack give a slightly different number of corners each time?
+ Frames are big until the JIT compiles `replay` and small after, and when it finishes varies from run to run
- The operating system gives each thread a slightly different stack
- A garbage collection can move some frames off the stack
> The sooner `replay` is compiled, the sooner the frames get small, and the deeper the recursion goes before the stack runs out.
```

## ✅ Done when

- [ ] You've found the garage's pid with `jcmd` and read its `VM.command_line` and `VM.flags`
- [ ] You can say how many bytes a `SectorSplit` and a `TelemetrySample` take, and you predicted them before the histogram told you
- [ ] You've filled in the native memory table and can explain the gap between the heap and the RSS
- [ ] You've measured the heap and RSS with and without compact object headers
- [ ] You've seen `replay` overflow at three different stack sizes

## 🟣 Purple Sector challenges

Optional, and harder than the lap. None of them changes the code.

> [!CHALLENGE] Two hundred crew, no stacks
> The 200 crew threads are platform threads, each with its own 2 MB stack reservation. Run the garage again with its virtual-thread crew instead, and use Native Memory Tracking to show what changed. You're done when you can quote the `Thread` section of both reports and explain why the thread count and the stack memory changed as they did.
>
> > [!HINT] There's an option for that
> > Look at the garage's line in the session list: `garage [--crew 200] [--virtual] [--offheap 0]`.
>
> > [!HINT] Where do virtual threads keep their stacks?
> > A virtual thread isn't an operating-system thread. When it's waiting, its stack frames are copied to the Java heap, and it needs a platform thread (a **carrier**) only while it's running.
>
> > [!ANSWER]
> > ```console
> > $ java -Xmx512m -XX:NativeMemoryTracking=summary -jar target/pitwall.jar garage --virtual
> > 🧑‍🔧 Pit crew: 200 virtual threads standing by
> > 📏 Process RSS: 351 MB   (max heap is 512 MB)
> > $ jcmd <pid> VM.native_memory summary
> > ...
> > -                    Thread (reserved=74050KB, committed=1666KB)
> >                             (threads #37)
> >                             (stack: reserved=73936KB, committed=1552KB, peak=1552KB)
> > ```
> >
> > The same run with platform threads reported `Thread (reserved=463832KB, committed=17368KB)` and `(threads #227)`, with an RSS of 365 MB. With virtual threads, NMT counts only 37 operating-system threads: the JVM's own, plus a few carrier threads. The 200 waiting crew members are small objects on the heap, so thread stacks reserve about a sixth of the address space and commit a tenth of the memory. That's why a service can run a hundred thousand virtual threads and couldn't run a hundred thousand platform threads.

> [!CHALLENGE] The radio buffers nobody counted
> The team stores radio audio outside the Java heap, in memory segments from the Foreign Function & Memory API. Run the garage with 256 MB of them and find out: what does the RSS say now, compared with `-Xmx512m`? Which line of the NMT report holds the buffers? And what does `GC.heap_info` say about them?
>
> > [!HINT] The option
> > `--offheap 256` allocates 256 one-megabyte segments with `Arena.global().allocate(...)` and fills each one, so every page is really in memory.
>
> > [!HINT] It's not "Java Heap"
> > Look for the category whose committed size grew by about 262,000 KB.
>
> > [!ANSWER]
> > ```console
> > $ java -Xmx512m -XX:NativeMemoryTracking=summary -jar target/pitwall.jar garage --offheap 256
> > 🧑‍🔧 Pit crew: 200 platform threads standing by
> > 📻 Off-heap: 256 MB of radio ring buffers (FFM memory segments)
> > 📏 Process RSS: 635 MB   (max heap is 512 MB)
> > $ jcmd <pid> VM.native_memory summary
> > Total: reserved=2706162KB, committed=728722KB
> > ...
> > -                     Other (reserved=262146KB, committed=262146KB)
> >                             (malloc=262146KB tag=Other #257) (at peak)
> > ```
> >
> > The process is now bigger than its own `-Xmx`: 635 MB of RSS against a 512 MB heap limit. The buffers are 257 `malloc` calls in the **Other** category, which was 2 KB without them. The heap didn't change at all (205 MB used after GC), so `GC.heap_info` and every heap graph would show nothing. This is the classic "the heap looks fine but the container got killed" case. Off-heap memory is limited by `-XX:MaxDirectMemorySize`, not `-Xmx`, and only NMT or the RSS shows it.

> [!TAKEAWAYS]
> - **`jcmd` lists the JVMs you can attach to and sends diagnostic commands to a running one**: `VM.command_line` and `VM.flags` show its real settings, `GC.heap_info` its heap, and `Thread.print` its threads.
> - **`GC.class_histogram` counts live objects and bytes per class**, so dividing bytes by instances gives the real size of an object, but it triggers a full GC and pauses the application while it runs.
> - **A Native Memory Tracking summary accounts for a JVM's memory above the heap**: in PitWall's garage, G1's bookkeeping, 227 thread stacks, the shared class archive and the code cache explain the gap between 205 MB of objects and 374 MB of RSS.
> - **Compact object headers cut PitWall's garage from 205 MB to 166 MB of live heap and from 374 MB to 317 MB of RSS** with one flag, because `SectorSplit` shrinks from 24 to 16 bytes.
> - **Virtual threads don't need an operating-system thread or a native stack while they wait**, so 200 waiting virtual threads leave NMT's thread count at 37 instead of 227.
> - **Off-heap memory, such as FFM memory segments, adds to the RSS but never shows in heap tools**; only NMT (the "Other" category) or the RSS reveals it.

```quiz
? Production runs PitWall with "the usual flags", but nobody is sure which. What's the quickest way to see them on the running process?
- Read the deployment script
+ `jcmd <pid> VM.command_line` (or `VM.flags` for the final values)
- Restart it with `-XX:+PrintFlagsFinal`
> `VM.command_line` shows exactly what the process was started with, and `VM.flags` shows the values after ergonomics. Neither needs a restart, and both beat trusting a script that may have changed since.

? The class histogram shows `4000000  64000000  dev.pitwall.garage.SectorSplit`. Which flag is the JVM running with?
- `-Xmx512m`
- `-XX:+UseCompressedOops`
+ `-XX:+UseCompactObjectHeaders`
> 64,000,000 bytes over 4,000,000 instances is 16 bytes each: an 8-byte compact header and two `int`s. With the standard 12-byte header, the same record takes 24 bytes.

? Native Memory Tracking reports `Thread (reserved=463832KB, committed=17368KB)` for 227 threads. How much RAM are the thread stacks really using?
+ At most about 17 MB, the committed amount, and possibly less if not every committed page has been touched
- About 453 MB, the reserved amount
- Nothing: thread stacks are part of the Java heap
> Reserved memory is address space only. Committed memory is backed by the OS and becomes resident once touched. Stacks live outside the heap, which is why they appear as their own NMT category.

? You run the garage with `--offheap 256` and the RSS jumps from 374 MB to 635 MB. Where does `GC.heap_info` show the extra memory?
- In the committed size of the heap
- In the old generation, because the buffers live for the whole session
+ Nowhere: FFM memory segments live outside the Java heap
> Off-heap memory isn't part of the heap, so heap tools can't see it. NMT shows it in the "Other" category, and `-XX:MaxDirectMemorySize` limits it.
```
