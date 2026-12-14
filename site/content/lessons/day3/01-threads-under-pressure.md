---
title: "Threads Under Pressure: Platform, Virtual, and the Locks Between Them"
short: Threads Under Pressure
number: "3.1"
day: 3
kind: handout
minutes: 35
summary: What a platform thread costs and what a virtual thread saves, when virtual threads pin their carrier (and why JDK 24 mostly fixed it), how locks, atomics and LongAdder behave when many threads fight over one value, how a deadlock forms, and how to read a thread dump to find a hot thread or a stuck one.
objectives:
  - Explain the difference between a platform thread and a virtual thread, and choose between them for a given workload
  - Explain pinning, what JDK 24 changed, and how to detect pinning with JFR
  - Compare `synchronized`, `AtomicLong` and `LongAdder` under contention
  - Name the conditions for a deadlock and the usual way to prevent one
  - Read a thread dump: states, locks, CPU time, and the JVM's deadlock report
---

Race day. On Day 2 you made PitWall allocate less and warm up faster, one thread at a time. Today the whole crew works at once: dozens of threads, thousands of virtual threads, and the shared state between them. Concurrency problems are the hardest performance problems to see, because the code looks fine and the profiler shows a thread that's simply *waiting*.

## Platform threads

Every `Thread` you've written before JDK 21 is a **platform thread**: a thin Java wrapper around an operating-system thread. The OS schedules it, and it gets its own native stack. You saw the cost in [the engine bay](lesson:inside-the-engine-bay#the-memory-map): on this Mac each platform thread reserves 2 MB of stack (`ThreadStackSize = 2048`), and the garage's 227 threads reserved 463,832 KB.

Platform threads are a good fit for CPU work, but expensive to keep around just for waiting. A server that gives each request its own platform thread, and each request spends most of its time waiting for a database, runs out of threads long before it runs out of CPU. That's why such servers use **thread pools**, and why a fixed pool of 100 threads can serve at most 100 waiting requests at a time. Lap 8 measures it.

## Virtual threads

A **virtual thread** (final since JDK 21) is a Java thread that the JVM schedules, not the OS. While it runs, it's **mounted** on a platform thread called its **carrier**. When it blocks, on `Thread.sleep`, a socket read, a lock or a `BlockingQueue`, the JVM copies its stack frames to the heap and **unmounts** it, and the carrier is free to run another virtual thread. When the virtual thread can continue, it's mounted again, possibly on a different carrier.

- **They're cheap.** A virtual thread's stack lives on the heap and grows as needed, so a waiting one costs a few hundred bytes to a few kilobytes. You can have millions.
- **The carriers are a `ForkJoinPool`** with one thread per CPU by default. For a few blocking operations that can't unmount, such as most file I/O, the scheduler temporarily adds a carrier to make up for the blocked one.
- **Don't pool them.** Create one per task, with `Executors.newVirtualThreadPerTaskExecutor()` or `Thread.ofVirtual().start(...)`. To limit concurrency, for example to protect a database, use a `Semaphore`, not a small pool.

> [!KEY] Virtual threads make waiting cheap, not computing fast
> A CPU-bound task gets nothing from a virtual thread: there are still only as many carriers as CPUs.

```quiz
? Thousands of virtual threads call a database that takes only a few connections. How do you limit them?
- Run them on a small fixed pool of virtual threads
+ One virtual thread per task, each acquiring a `Semaphore` before the call
- Use platform threads, because virtual threads can't be limited
> A pool throws away what makes virtual threads cheap. A `Semaphore` caps the calls, and the rest wait almost for free.
```

## Pinning, then and now

Sometimes a virtual thread can't unmount when it blocks. It **pins** its carrier: the carrier stays blocked too, and with one carrier per CPU, a few pinned threads can stop all the others.

| JDK | Blocking inside `synchronized` | Blocking inside a native method or foreign function |
|---|---|---|
| 21 to 23 | Pins the carrier | Pins the carrier |
| **24 and later (JEP 491)** | **Unmounts normally** | Pins the carrier |

On JDK 21, the advice was to replace `synchronized` with `ReentrantLock` around any code that could block. Lap 8 checks JDK 25, and its first Purple Sector challenge compares JDK 21.

JFR records an event, `jdk.VirtualThreadPinned`, when a virtual thread blocks while pinned, and `jfr view pinned-threads` summarises it by method. Use it to check an application that must still run on JDK 21, and to find native-code pinning.

> [!KEY] On JDK 24 and later, `synchronized` is fine
> Blocking inside `synchronized` no longer pins the carrier; native methods and foreign functions still do.

## Shared state under contention

When several threads update the same value, they need some kind of coordination, or updates get lost. The JDK gives you three common ways to count:

| | How it works | Under heavy contention |
|---|---|---|
| `synchronized` | One thread at a time holds the object's lock; the others wait, spinning briefly, then parking | Correct, but the threads take turns |
| `AtomicLong` | A hardware compare-and-swap: read, compute, and write only if nobody changed it in between; otherwise retry | Correct, no lock, but all threads fight over one memory location, and failed attempts retry |
| `LongAdder` | Each thread adds to its own cell when there's contention; `sum()` adds the cells up | Correct and fast: threads mostly touch different memory |

The real cost is moving memory between cores. A CPU core can only write to memory it holds exclusively, in units of a 64-byte **cache line**. When eight cores all write to the same `long`, that cache line moves from core to core on every write, and each move takes far longer than the addition.

`LongAdder` spreads the writes over several cache lines, so the cores stop fighting. The price is that reading the total is slower and isn't an atomic snapshot, which is fine for counters and statistics.

> [!KEY] Under contention, the cache line is the cost
> Cores writing one variable spend their time passing its cache line around, not adding. `LongAdder` gives each thread its own place to write.

Lap 8 races all three. One of them surprises most people.

```quiz
? What do you give up when you replace an `AtomicLong` counter with a `LongAdder`?
- Correctness: some increments are lost when threads collide
- Speed on each increment, because every one takes a lock
+ A cheap, exact read: `sum()` adds up the cells, and isn't an atomic snapshot
> Every increment still counts, with no lock; the cost moves to the read.
```

## Deadlock

A **deadlock** needs four things at once: locks that only one thread can hold; a thread holding one lock while waiting for another; no way to take a lock away from a thread; and a **cycle** of threads, each waiting for a lock that the next one holds. Remove any one of them and deadlock is impossible.

The usual fix removes the cycle: **always take locks in the same global order**. If every thread that needs both the jack and the wheel gun takes the jack first, no thread can hold the wheel gun while waiting for the jack. When a global order isn't practical, `ReentrantLock.tryLock(timeout)` lets a thread give up and retry instead of waiting forever.

A deadlocked program doesn't crash or use CPU. It simply stops making progress, which is why you need a thread dump to see it.

## Reading a thread dump

`jcmd <pid> Thread.print` prints every platform thread's stack. For each thread you get a header line and its state:

```text
"tyre-blanket-heater" #29 [33539] daemon prio=5 os_prio=31 cpu=4131.28ms elapsed=4.24s tid=0x00000008fb153000 nid=33539 runnable  [0x000000016e28e000]
   java.lang.Thread.State: RUNNABLE
	at dev.pitwall.crew.CpuSpike.heatBlankets(CpuSpike.java:41)
```

- **`cpu=`** is how much CPU time the thread has used and **`elapsed=`** how long it has existed. Here a thread 4.24 seconds old has used 4.13 seconds of CPU: one core, flat out. Take two dumps a few seconds apart and compare `cpu=` to find the thread that's burning CPU *now*.
- **`nid=`** is the operating system's id for the thread, the same number `top -H` shows on Linux. Use it to match an OS tool's hot thread to a Java stack.
- **The state** says what the thread is doing:

| State | Meaning |
|---|---|
| `RUNNABLE` | Running, or ready to run. Also used for threads blocked in native I/O |
| `BLOCKED` | Waiting to enter a `synchronized` block that another thread holds |
| `WAITING`, `TIMED_WAITING` | Parked: `wait()`, `join()`, `LockSupport.park`, `sleep`, a `ReentrantLock` or a queue |

Under a thread's stack, `- locked <0x...>` and `- waiting to lock <0x...>` show which monitors it holds and wants. If those form a cycle, the JVM finds it for you and prints `Found one Java-level deadlock:` at the end of the dump, with the threads and the lines involved.

> [!NOTE] Virtual threads in thread dumps
> `Thread.print` shows only platform threads, including carriers. To see virtual threads too, use `jcmd <pid> Thread.dump_to_file -format=json threads.json`, which groups them by executor.

Other ways to get the same information: VisualVM's **Threads** tab draws each thread's state over time and takes dumps with one click, JFR records `jdk.JavaMonitorEnter` events for lock waits (`jfr view contention-by-site`), and `ThreadMXBean.findDeadlockedThreads()` lets an application check itself.

```quiz
? A thread in a dump is `RUNNABLE`. Is it using CPU?
- Yes: `RUNNABLE` means it's on a core right now
- No: `RUNNABLE` means it's queuing for a CPU
+ Not necessarily: a thread blocked in native I/O is `RUNNABLE` too
> The state can't tell running from waiting on I/O. Compare `cpu=` across two dumps: if it grows as fast as the clock, the thread is busy.
```

## New in JDK 25: scoped values

**Scoped values** (JEP 506, final in JDK 25) are the virtual-thread-friendly replacement for many uses of `ThreadLocal`. A `ScopedValue` is bound for the duration of a call and is visible to everything that call runs, including child threads in **structured concurrency** (JEP 505, a preview in JDK 25 that runs related subtasks as one unit). Unlike a `ThreadLocal`, it can't be changed by the code that reads it and is released when the call ends, so a million virtual threads don't each carry a copy of a mutable map. If you're moving request context or security information from `ThreadLocal`s to virtual threads, look at scoped values first.

> [!TAKEAWAYS]
> - **A platform thread is an OS thread with its own native stack; a virtual thread is scheduled by the JVM and keeps its stack on the heap**, so waiting virtual threads are almost free and you can have millions.
> - **Use virtual threads for tasks that wait, not tasks that compute**, create one per task instead of pooling them, and limit concurrency with a `Semaphore`.
> - **Until JDK 24, blocking inside `synchronized` pinned a virtual thread to its carrier; JEP 491 fixed that**, and JFR's `jfr view pinned-threads` finds any pinning that remains.
> - **Contended updates to one variable are limited by the cache line moving between cores**; `LongAdder` spreads them out and is the right tool for hot counters.
> - **A deadlock needs a cycle of threads waiting for each other's locks**: one global lock order prevents it, and `jcmd <pid> Thread.print` reports it.
> - **A thread dump's `cpu=` and `elapsed=` fields find a hot thread**: take two dumps and compare.

```quiz
? A service handles 5,000 concurrent requests, each spending 200 ms waiting for a downstream API and 1 ms computing. Which threading model fits best?
+ One virtual thread per request
- A fixed pool of 11 platform threads, one per CPU
- One platform thread per request, with a 2 MB stack each
> The work is almost all waiting. Virtual threads make waiting cheap; a small pool would queue the requests, and 5,000 platform threads would cost a lot of memory and scheduling.

? On JDK 21, 1,000 virtual threads each call a `synchronized` method that sleeps for 10 ms. The locks never contend. Why does it take much longer than 10 ms in total?
+ Blocking inside `synchronized` pins each virtual thread to its carrier, so only as many can sleep at once as there are carriers
- The JVM runs virtual threads one at a time
- `Thread.sleep` doesn't work in virtual threads
> On JDK 21 to 23, a virtual thread that blocks while holding a monitor can't unmount. JDK 24's JEP 491 removed that limit.

? Eight threads increment one shared counter as fast as they can. Which is likely to be fastest?
- `synchronized` methods
- `AtomicLong.incrementAndGet()`
+ `LongAdder.increment()`
> `LongAdder` gives each contending thread its own cell, so the cores stop fighting over one cache line. Lap 8 measures all three.

? Two threads each need locks A and B. Thread 1 takes A then B; thread 2 takes B then A. What's the simplest fix that makes a deadlock impossible?
- Make both locks `volatile`
- Give thread 1 a higher priority
+ Make both threads take A first, then B
> With one global order there can be no cycle. Priorities and `volatile` don't affect locking.

? A thread dump shows a thread with `cpu=58210.33ms elapsed=60.12s`. What does that tell you?
+ It has been using about one CPU core continuously for the whole minute it has existed
- It has been blocked for 58 seconds
- The JVM has spent 58 seconds compiling it
> CPU time close to elapsed time means the thread has been running non-stop. Compare two dumps to confirm it's still going.
```
