---
title: "Inside the Engine Bay: What a Running JVM Is Made Of"
short: Inside the Engine Bay
number: "1.3"
day: 1
kind: handout
minutes: 35
summary: The parts of a running JVM (heap, metaspace, code cache, thread stacks, GC bookkeeping, off-heap memory), what an object really costs, and why a process with -Xmx512m can use far more than 512 MB.
objectives:
  - Name the JVM's memory areas and the flag that limits each one
  - Tell reserved, committed and resident memory apart in a Native Memory Tracking report
  - Work out the size of an object from its fields, with and without compact object headers
  - Explain how stack size and the JIT decide how deep a recursion can go
  - Read the choices the JVM made for you (ergonomics) with `-XX:+PrintFlagsFinal`
---

You give a service `-Xmx512m`, and the container still gets killed for using too much memory. Or the dashboard says the process uses 380 MB when the heap holds 205 MB. Neither is a bug. The heap is the biggest part of a JVM, but it's only one part, and you can't tune what you can't name.

This handout opens the engine bay; in the next lab you'll look at each part of a running PitWall yourself.

## What happens when you type `java`

The `java` launcher starts the **JVM** (the Java Virtual Machine, here HotSpot, the JVM inside every OpenJDK build). Before `main` runs, the JVM sizes its memory areas, picks a garbage collector, and loads the first classes, many of them straight from a pre-built archive of the JDK's own classes (the CDS archive) instead of from the class files.

Then your code runs, in three stages that overlap all the time:

1. **The interpreter** runs your bytecode one instruction at a time. It starts instantly and is slow.
2. **The C1 compiler** compiles methods that get called often into machine code, quickly, with light optimisation and with counters that record how the code behaves.
3. **The C2 compiler** recompiles the hottest methods using those counters, with heavy optimisation: inlining, escape analysis, loop unrolling, vectorisation.

That's **tiered compilation**, and it's why Java programs get faster as they run. Day 2's Lap 7 watches it happen. For now, notice that the compiled code has to live somewhere, and so do the compilers.

```quiz
? Why does a Java program get faster as it runs?
+ Hot methods move from the interpreter to C1's machine code, and the hottest to C2's
- The JVM caches and reuses the results of methods it has already called
- The garbage collector frees memory, so later code has more room
> That's tiered compilation: C2 uses the counters C1 collected to optimise the code that runs most.
```

## The memory map

A running JVM uses memory in at least seven places. Only the first one is limited by `-Xmx`.

| Area | What lives there | Limited by |
|---|---|---|
| **Java heap** | Every object and array your code creates | `-Xmx`, or `-XX:MaxRAMPercentage` (25% of RAM by default) |
| **Metaspace** and class space | Class metadata: methods, fields, bytecode, constant pools | `-XX:MaxMetaspaceSize` (unlimited by default) |
| **Code cache** | Machine code produced by the JIT compilers | `-XX:ReservedCodeCacheSize` (240 MB here) |
| **Thread stacks** | One stack per platform thread: its call frames and locals | `-Xss` per thread, times the number of threads |
| **GC bookkeeping** | The collector's own data: remembered sets, mark bitmaps, card tables | Grows with the heap and the collector |
| **Off-heap memory** | Direct `ByteBuffer`s and FFM memory segments | `-XX:MaxDirectMemorySize` (by default, the same as the max heap size) |
| **Everything else** | Symbols, JIT compiler arenas, JFR buffers, native libraries | Mostly not limited |

**Native Memory Tracking (NMT)** reports every area except the native libraries' own allocations. You switch it on at startup with `-XX:NativeMemoryTracking=summary` and read it with `jcmd <pid> VM.native_memory summary`. Here's PitWall's garage session, with 1,000,000 telemetry samples and 4,000,000 sector splits on the heap and 200 threads standing by (trimmed):

```text
Total: reserved=2441837KB, committed=463997KB

-                 Java Heap (reserved=524288KB, committed=353280KB)
-                     Class (reserved=1048736KB, committed=352KB)
                            (classes #1374)
-                    Thread (reserved=463832KB, committed=17368KB)
                            (threads #227)
-                      Code (reserved=249919KB, committed=7903KB)
-                        GC (reserved=62258KB, committed=58946KB)
-                    Symbol (reserved=1172KB, committed=1172KB)
```

The heap is the biggest committed area, but not the only one: the collector's own bookkeeping takes 58,946 KB, about a sixth of the heap's committed size, and 227 threads take 17,368 KB.

> [!KEY] `-Xmx` limits the heap, not the process
> Metaspace, the code cache, thread stacks, GC bookkeeping and off-heap memory all sit outside it, so a JVM always uses more than its heap.

## Reserved, committed, resident

Three words describe how much memory a JVM "uses", and they're very different numbers.

- **Reserved:** address space the JVM has set aside. It costs no RAM. The garage reserved 2.4 GB in total, including 1 GB of class space it will never touch.
- **Committed:** memory the operating system has promised to back. This is what NMT's `committed=` shows, and what counts towards a container's limit once it's touched.
- **Resident (RSS):** pages that are in RAM right now. That's what `ps`, `top` and most dashboards call memory use.

Thread stacks show the difference best. In NMT's `stack` line (part of the Thread category), the garage's 227 threads reserved 463,056 KB of stack, about 2 MB each, because the default stack size on this Mac is 2 MB. Only 16,592 KB was committed, about 73 KB per thread, because a thread that's just waiting never uses more than the top of its stack.

The garage reported `Process RSS: 374 MB` with 205 MB of live objects on the heap. The difference isn't a leak. It's the heap's empty-but-touched space, the GC's bookkeeping, the code cache, the stacks and the class metadata.

> [!KEY] Size a container from RSS, not `-Xmx`
> A JVM with `-Xmx512m` needs headroom for everything in the memory map above. Lap 10 shows what happens without it.

```quiz
? The garage reserved 2.4 GB in total. Does all of that count against a container's memory limit?
- Yes: a container must allow for everything the JVM reserves
- No: only the Java heap counts against a container's limit
+ No: reserved memory is only address space; memory counts once it's committed and touched
> Reserved costs no RAM. Committed memory counts once it's touched, in every area, not just the heap.
```

## What an object costs

Every object on the heap starts with a **header**, then its fields, then padding up to the next multiple of 8 bytes. On a 64-bit JVM the header is 12 bytes: an 8-byte **mark word** (the identity hash code, GC age and lock state) and a 4-byte compressed pointer to the object's class. With a heap under 32 GB, references to other objects are 4 bytes too (**compressed oops**); above 32 GB they grow to 8 bytes, but the header stays 12.

Here's PitWall's smallest object, one split time through a sector:

```java title="SectorSplit.java"
/** A tiny object: which car, and how many milliseconds it took through a sector. */
public record SectorSplit(int car, int millis) {
}
```

Two `int`s are 8 bytes of data. With the 12-byte header that's 20 bytes, padded to **24**. `TelemetrySample` has four `int`s, one `long` and seven `double`s, 80 bytes of data: 12 + 80 = 92, padded to **96**.

The class histogram from the garage agrees to the byte:

```text
 num     #instances         #bytes  class name (module)
-------------------------------------------------------
   1:       4000000       96000000  dev.pitwall.garage.SectorSplit
   2:       1000000       96000000  dev.pitwall.telemetry.TelemetrySample
   3:             1       16000016  [Ldev.pitwall.garage.SectorSplit;
```

4,000,000 × 24 = 96,000,000, and 1,000,000 × 96 = 96,000,000. The third line is the array that holds the splits: a 16-byte array header plus 4,000,000 four-byte references.

> [!KEY] A small object is mostly header and padding
> A `SectorSplit` holds 8 bytes of data and takes 24 on the heap. To size an object, add the header to the fields and round up to a multiple of 8.

```quiz
? Why is the `SectorSplit[]` array 16,000,016 bytes, not 4,000,000 × 24?
- The JVM stores records inside an array without their headers
+ The array holds 4-byte references to the splits, not the splits themselves
- Arrays get compact headers even when objects don't
> An array of objects holds references; the splits themselves are counted on their own line.
```

## Compact object headers

JDK 25 can shrink the header to **8 bytes** by packing the class pointer into the mark word. That's **compact object headers** (JEP 519), switched on with `-XX:+UseCompactObjectHeaders`. JDK 27 turns them on by default (JEP 534).

The same garage with compact headers:

```text
 num     #instances         #bytes  class name (module)
-------------------------------------------------------
   1:       1000000       88000000  dev.pitwall.telemetry.TelemetrySample
   2:       4000000       64000000  dev.pitwall.garage.SectorSplit
```

`SectorSplit` drops from 24 to **16** bytes (8 + 8, no padding needed), a third less. `TelemetrySample` drops from 96 to **88** bytes (8 + 80). The heap went from 205 MB to 166 MB of live data after GC, and the process's RSS from 374 MB to 317 MB, without changing a line of code. Small objects gain the most, and most Java heaps are full of small objects.

> [!NOTE]
> The JDK team measured compact headers before making them a product feature: on one benchmark suite, 22% less heap and 8% less CPU time. Your saving depends on how many small objects you keep. Lap 1 lets you measure PitWall's.

## Stacks and recursion

Every method call pushes a **frame** onto the thread's stack, and the frame is popped when the method returns. Recursion that goes too deep runs out of stack and throws `StackOverflowError`. PitWall's `replay` session replays a lap one corner at a time, recursively:

```java title="LapReplay.java"
/** One frame per corner: a few locals, then the rest of the lap. */
static double replay(int corner, int corners, double grip) {
    deepest = corner;
    if (corner == corners) return grip;
    double entrySpeed = 80 + corner % 200;
    double apex = entrySpeed * 0.62;
    double exit = apex * 1.35;
    return replay(corner + 1, corners, grip * 0.999_999 + (exit - entrySpeed) * 1e-9);
}
```

How deep it gets depends on the stack size, set with `-Xss`:

| Stack size | Corners before `StackOverflowError` |
|---|---|
| `-Xss256k` | 804 |
| default (2 MB on this Mac) | 19,609 |
| `-Xss8m` | 85,005 |

The relationship isn't proportional, and the JIT is why. Interpreted frames are much bigger than compiled ones. With a 256 KB stack, the recursion overflows while `replay` is still being interpreted, so an eighth of the stack gives only a twenty-fourth of the depth. With a bigger stack, the JIT compiles `replay` partway down and the remaining frames are small.

> [!WARNING]
> Raising `-Xss` raises it for **every** platform thread. A service with 2,000 threads and `-Xss8m` reserves 16 GB of address space for stacks. Fix runaway recursion in the code, and raise `-Xss` only for a thread that needs it, with the `Thread` constructor that takes a stack size.

## Ergonomics: what the JVM chose for you

When you don't set a flag, the JVM picks a value from the machine it's on. That's called **ergonomics**, and it explains most surprises in the banner. `-XX:+PrintFlagsFinal` prints every flag with its final value and where it came from:

```console
$ java -XX:+PrintFlagsFinal -version | grep -E " ThreadStackSize | UseCompactObjectHeaders | UseG1GC | MaxRAMPercentage | CICompilerCount "
     intx CICompilerCount                          = 4                                         {product} {ergonomic}
   double MaxRAMPercentage                         = 25.000000                                 {product} {default}
     intx ThreadStackSize                          = 2048                                   {pd product} {default}
     bool UseCompactObjectHeaders                  = false                          {product lp64_product} {default}
     bool UseG1GC                                  = true                                      {product} {ergonomic}
```

`{ergonomic}` means the JVM worked the value out: G1 because this machine has enough CPUs and memory, four JIT compiler threads because it has 11 CPUs. `{default}` is the built-in value, and `{pd product}` marks a default that depends on the platform: `ThreadStackSize` is 2048 KB on macOS on Apple silicon and 1024 KB on Linux x64. The max heap is `MaxRAMPercentage` of physical memory, which is how an 18 GB laptop ended up with `max heap 4,608 MB`.

Run the same command with JDK 27 and `UseCompactObjectHeaders` says `true`. A JDK upgrade changes ergonomics, so read the flags again after every upgrade.

> [!TAKEAWAYS]
> - **The Java heap is only one of the JVM's memory areas**: metaspace, the code cache, thread stacks, GC bookkeeping and off-heap memory all sit outside `-Xmx`, so a process always uses more than its heap.
> - **Native Memory Tracking (`-XX:NativeMemoryTracking=summary` plus `jcmd <pid> VM.native_memory summary`) shows reserved and committed memory for every JVM area**, which is how you account for RSS above the heap size.
> - **Reserved memory is address space, committed memory is promised by the OS, and resident memory (RSS) is in RAM now**; PitWall's 227 garage threads reserved about 2 MB of stack each but committed only about 73 KB each.
> - **An object costs a header plus its fields, padded to 8 bytes**, so a record of two `int`s takes 24 bytes with the standard 12-byte header and 16 bytes with compact object headers.
> - **Compact object headers (`-XX:+UseCompactObjectHeaders`, a product feature in JDK 25 and the default in JDK 27) shrink every header to 8 bytes**, which cut PitWall's garage from 205 MB to 166 MB of live heap without a code change.
> - **`-XX:+PrintFlagsFinal` shows every flag's final value and whether the JVM chose it ergonomically**, which is the quickest way to see why a JVM behaves differently on another machine or JDK.

```quiz
? A service runs with `-Xmx512m`, and `ps` reports an RSS of 700 MB. What's the most likely explanation?
- The heap limit isn't working and the heap has grown to 700 MB
+ The other JVM areas (metaspace, code cache, thread stacks, GC bookkeeping, off-heap memory) live outside the heap
- RSS counts the reserved address space, which is always larger than what's used
> `-Xmx` limits only the Java heap. RSS counts every resident page in the process, and NMT shows which area each one belongs to. Reserved space doesn't count towards RSS.

? A record has three `int` fields. How big is each instance with standard headers on a 64-bit JVM with compressed class pointers?
- 12 bytes
+ 24 bytes
- 28 bytes
> 12 bytes of header plus 12 bytes of fields is 24, which is already a multiple of 8, so there's no padding.

? With `-XX:+UseCompactObjectHeaders`, which of PitWall's objects shrinks by the biggest *percentage*?
+ `SectorSplit` (two `int`s), from 24 to 16 bytes
- `TelemetrySample` (80 bytes of fields), from 96 to 88 bytes
- Neither: both lose exactly 4 bytes
> Both headers shrink by 4 bytes, but `SectorSplit` also loses 4 bytes of padding. Small objects carry the most header overhead, so they gain the most.

? With `-Xss256k`, `replay` overflows after 804 corners; with the default 2 MB stack it reaches 19,609. Why isn't it eight times 804?
- The default stack is really 4 MB on macOS
+ With the small stack, the recursion overflows while `replay` is still interpreted, and interpreted frames are much bigger than compiled ones
- `StackOverflowError` is thrown at a random depth to stop programs relying on it
> The JIT compiles `replay` once it's been called often enough. Frames pushed after that are small, so a larger stack gives disproportionately more depth.

? `-XX:+PrintFlagsFinal` shows `bool UseG1GC = true {product} {ergonomic}`. What does `{ergonomic}` tell you?
- Someone set the flag on the command line
+ The JVM chose the value itself, based on the machine it's running on
- The flag is experimental and may change
> Flags set on the command line show `{command line}`. `{ergonomic}` means the JVM worked the value out at startup, which is why the same jar can behave differently on a laptop and in a small container.
```
