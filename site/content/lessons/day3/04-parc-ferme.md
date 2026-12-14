---
title: "Lap 10 · Parc Fermé: The JVM in a Container"
short: Parc Fermé
number: "3.4"
day: 3
kind: lab
minutes: 50
summary: After a race the cars go into parc fermé, where nothing changes without the stewards seeing it. A container is the same, with fixed CPUs, fixed memory and a kernel that kills whatever goes over. See what the JVM detects inside a container, ship PitWall API in an image with its AOT cache, and find the native memory that got a container killed when heap plus off-heap looked like it fit.
objectives:
  - Read what the JVM detects in a container, and predict the collector and heap size it will choose
  - Size the heap from the container's limit with MaxRAMPercentage
  - Build an image that trains its AOT cache in the same image that runs it
  - Tell a container's OOM kill from a Java OutOfMemoryError
  - Account for a container's memory beyond the heap, including memory that NMT can't see
start: pitwall-api
---

After the race, the cars are wheeled into **parc fermé**: a fenced-off area where nobody may touch them unless the stewards are watching. A container is parc fermé for a JVM. It gets a fixed share of CPU and a fixed amount of memory, and if it goes over the memory limit, the kernel doesn't ask questions: it kills the process.

This lap needs Docker (or Podman or Rancher Desktop) and the two images from [Setup](page:setup): `eclipse-temurin:25-jdk` and `eclipse-temurin:25-jre`. Kubernetes uses the same Linux mechanism, **cgroups**, so `--cpus=1 --memory=512m` here behaves like `limits: {cpu: 1, memory: 512Mi}` in a pod spec.

> [!NOTE] No Docker? Use JDK 25 to pretend
> You can do Steps 1 and 2 without Docker: `-XX:ActiveProcessorCount=1 -XX:MaxRAM=1g` makes JDK 25 size itself as if it were in a 1-CPU, 1 GB container (we checked that it picks the same collector and heap). JDK 27 removed `MaxRAM` ("Ignoring option MaxRAM; support was removed in 27.0"), so use JDK 25 for this. For Steps 3 to 7, read along with our output; Step 7 is about Linux's C library, so a Mac or Windows JVM outside a container won't show it.

## Step 1: What the JVM sees

Ask a JVM in a 1-CPU, 512 MB container what it found:

```console
$ docker run --rm --cpus=1 --memory=512m eclipse-temurin:25-jre java -XshowSettings:system -version
Operating System Metrics:
    Provider: cgroupv2
    Effective CPU Count: 1
    CPU Period: 100000us
    CPU Quota: 100000us
    CPU Shares: -1
    List of Processors: N/A
    List of Effective Processors, 11 total: 
    0 1 2 3 4 5 6 7 8 9 10 
    List of Memory Nodes: N/A
    List of Available Memory Nodes, 1 total: 
    0 
    Memory Limit: 512.00M
    Memory Soft Limit: 0.00K
    Memory & Swap Limit: 1.00G
    Maximum Processes Limit: Unlimited
...
```

The container can run on all 11 of our laptop's processors, but its **quota** is 100 ms of CPU time per 100 ms period: one CPU's worth. The JVM reads the quota from the cgroup files, so `Runtime.availableProcessors()` returns 1, and every pool that's sized from it (GC threads, JIT compiler threads, the common `ForkJoinPool`, the virtual-thread scheduler) is sized for one CPU.

```quiz
? In this `--cpus=1` container on an 11-CPU laptop, how many carrier threads does the virtual-thread scheduler start with?
- 11, one for each processor in the container's list
+ 1, because it's sized from `availableProcessors()`, which reads the quota
- None: carriers are only added as virtual threads block
> Like every pool sized from `availableProcessors()`, the scheduler is sized for one CPU: the JVM counts the quota, not the processors the container may run on.
```

Now predict what the JVM's **ergonomics** will choose. [The collectors handout](lesson:garbage-collectors) has the rule. Then check:

```console
$ docker run --rm --cpus=1 --memory=1g eclipse-temurin:25-jre java -XX:+PrintFlagsFinal -version | grep -wE 'UseSerialGC|UseG1GC|MaxHeapSize'
   size_t MaxHeapSize                              = 268435456                                 {product} {ergonomic}
     bool UseG1GC                                  = false                                     {product} {default}
     bool UseSerialGC                              = true                                      {product} {ergonomic}
```

We ran the same check with three container sizes on JDK 25 and JDK 27:

| Container | JDK 25 | JDK 27 |
|---|---|---|
| No limits (Docker's VM: 11 CPUs, about 7.7 GB) | G1, 1,960 MB heap | G1, 1,960 MB heap |
| `--cpus=1 --memory=1g` | **Serial**, 256 MB heap | **G1**, 256 MB heap |
| `--cpus=2 --memory=2g` | G1, 512 MB heap | G1, 512 MB heap |

Two things to notice:

- **The default heap is a quarter of the container's memory.** In a 1 GB container, three quarters of the memory you're paying for is never used for Java objects.
- **On JDK 25, a container with fewer than 2 CPUs or less than about 1.8 GB gets the Serial collector**, which stops the application for every collection, on one thread. JDK 27 makes G1 the default everywhere (JEP 523). If you run JDK 21 or 25 in small containers, choose the collector yourself rather than let the size choose it.

## Step 2: Size the heap from the limit

The default of 25% leaves most of a small container unused:

```console
$ docker run --rm --cpus=1 --memory=512m eclipse-temurin:25-jre java -XshowSettings:vm -version
VM settings:
    Max. Heap Size (Estimated): 123.75M
    Using VM: OpenJDK 64-Bit Server VM
...
$ docker run --rm --cpus=1 --memory=512m eclipse-temurin:25-jre java -XX:MaxRAMPercentage=75 -XshowSettings:vm -version
VM settings:
    Max. Heap Size (Estimated): 371.25M
    Using VM: OpenJDK 64-Bit Server VM
...
```

Use `-XX:MaxRAMPercentage` rather than `-Xmx` in containers. When someone raises the pod's memory limit from 512 MB to 1 GB, a percentage follows it; an `-Xmx` baked into the image doesn't.

Why 75% and not 100%? Because the heap isn't the only memory a JVM uses: [the memory map from Day 1](lesson:inside-the-engine-bay#the-memory-map) lists the rest (class metadata, the code cache, thread stacks, GC structures, direct buffers). 75% is a common starting point for a service with a modest number of threads. Steps 6 and 7 show what happens when the rest is bigger than you thought.

> [!KEY] Set the heap as a share, and leave room
> `-XX:MaxRAMPercentage` follows the container's limit when it changes. The rest of the limit is for the memory that isn't heap.

## Step 3: Build the image

Open `pitwall-api/Dockerfile`. It has two stages:

```dockerfile
# --- Build: compile, package, and extract the jar (the AOT cache needs a plain classpath, not a fat jar) ---
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN ./mvnw -q dependency:go-offline
COPY src src
RUN ./mvnw -q -DskipTests package \
 && java -Djarmode=tools -jar target/pitwall-api.jar extract --destination /app

# --- Run: a JRE and the extracted app. Train the AOT cache HERE, in the image that will use it ---
FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /app /app
# Training run: start the app, record what it loads and links, write the cache, exit
RUN java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar pitwall-api.jar
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
ENTRYPOINT ["java", "-XX:AOTCache=app.aot", "-jar", "pitwall-api.jar"]
```

- **The build stage** has the JDK and Maven, compiles the service and extracts the fat jar, exactly as you did by hand in [Lap 9](lesson:formation-lap). Copying `pom.xml` and downloading the dependencies before copying `src` means a code change doesn't download the dependencies again.
- **The run stage** starts from the smaller JRE image, copies in only the extracted application, and runs the **training run during the build**, so the cache is made by the same JDK, with the same class path, as every container that will start from this image.
- `JAVA_TOOL_OPTIONS` is read by every JVM that starts in the container, so the heap setting also applies if someone overrides the entry point.

Build it from the `pitwall-api` folder:

```console
$ docker build -t pitwall-api .
```

The first build downloads PitWall API's dependencies into the build stage, so it takes a few minutes; later builds reuse that layer. Our image was 437 MB.

## Step 4: Start it in parc fermé

```console
$ docker run --rm -p 8080:8080 --cpus=1 --memory=512m pitwall-api
Picked up JAVA_TOOL_OPTIONS: -XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError
...
Started PitwallApiApplication in 1.565 seconds (process running for 2.305)
```

There are no AOT warnings, so the cache was accepted. (The first start after a build is a little slower than later ones; the table below has three later starts.) From a second terminal, ask the service about itself through Spring Boot Actuator:

```console
$ curl -s 'localhost:8080/api/standings?laps=20' > /dev/null
$ curl -s 'localhost:8080/actuator/metrics/jvm.memory.max?tag=area:heap'
{"availableTags":[{"tag":"id","values":["Survivor Space","Eden Space","Tenured Gen"]}],"baseUnit":"bytes","description":"The maximum amount of memory in bytes that can be used for memory management","measurements":[{"statistic":"VALUE","value":3.8928384E8}],"name":"jvm.memory.max"}
$ curl -s 'localhost:8080/actuator/metrics/jvm.gc.pause'
{"availableTags":[{"tag":"cause","values":["Allocation Failure"]},{"tag":"action","values":["end of minor GC"]},{"tag":"gc","values":["Copy"]}],"baseUnit":"seconds","description":"Time spent in GC pause","measurements":[{"statistic":"COUNT","value":47.0},{"statistic":"TOTAL_TIME","value":0.097},{"statistic":"MAX","value":0.061}],"name":"jvm.gc.pause"}
```

389,283,840 bytes is the 371.25 MB from Step 2. The heap's pools are "Eden Space" and "Tenured Gen", and the young collector is "Copy": names that only the **Serial** collector uses, as Step 1 predicted for one CPU. The dashboards your operations team watches can tell you which collector production is really running.

`docker stats --no-stream` showed the container using **190.8MiB / 512MiB**.

Now measure what the AOT cache is worth with one CPU. Override the entry point to start the same image without the cache, and compare three starts of each:

```console
$ docker run --rm --cpus=1 --memory=512m --entrypoint java pitwall-api -jar pitwall-api.jar
```

| Image's entry point | Started in | Process running for |
|---|---|---|
| With `-XX:AOTCache=app.aot` | 1.287 to 1.384 s | 1.595 to 1.680 s |
| Without the cache | 2.357 to 2.661 s | 2.823 to 3.037 s |

The cache saves about 1.2 seconds here, more than twice what it saved on the 11-CPU laptop in Lap 9: with one CPU, class loading, the JIT and the GC all queue for the same core. Startup in a small container is where the cache pays the most.

```quiz
? Why did the AOT cache save more time in the 1-CPU container than on the 11-CPU laptop?
- The training run in the image recorded more classes
- Containers can't use the JDK's CDS archive, so the cache replaces more
+ With one CPU, class loading, the JIT and the GC all queue for the same core
> The cache removes work that would otherwise wait in line for the only CPU.
```

## Step 5: Two ways to run out of memory

Steps 5 to 7 use the PitWall garage from Lap 1, so open a terminal in your PitWall folder: your Lap 8 folder, or `checkpoints/08-pit-crew`. Mount its `target` folder into a JRE container. First, a heap that's too small:

```console
$ docker run --rm --memory=400m -v "$PWD/target:/pw" eclipse-temurin:25-jre java -Xmx64m -XX:+ExitOnOutOfMemoryError -jar /pw/pitwall.jar garage --seconds 5
🏁 PitWall · garage · JDK 25.0.5.1+2-LTS · Serial GC · max heap 61 MB · 11 CPUs · pid 1
Terminating due to java.lang.OutOfMemoryError: Java heap space
$ echo $?
3
```

That's a **Java** out-of-memory error: the JVM itself ran out of heap, so it knows, and it says so. `-XX:+ExitOnOutOfMemoryError` makes it exit at once with code 3 instead of limping on with some threads dead, so the orchestrator restarts it.

Now give the garage a 256 MB heap and 250 MB of off-heap radio buffers in a 400 MB container. (`--memory-swap` set to the same value stops the container from using swap, as most Kubernetes nodes do.)

```console
$ docker run --name garage --memory=400m --memory-swap=400m -v "$PWD/target:/pw" eclipse-temurin:25-jre java -Xmx256m -jar /pw/pitwall.jar garage --samples 200000 --splits 0 --offheap 250 --seconds 10
🏁 PitWall · garage · JDK 25.0.5.1+2-LTS · Serial GC · max heap 247 MB · 11 CPUs · pid 1
🧰 Heap: 200,000 telemetry samples + 0 sector splits loaded · 20 MB used after GC
🧑‍🔧 Pit crew: 200 platform threads standing by
$ echo $?
137
$ docker inspect garage --format 'OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}}'
OOMKilled=true ExitCode=137
$ docker rm garage
```

The output just stops. That's the **kernel's OOM killer**: the container went over its limit, and the kernel sent `SIGKILL` (137 is 128 + 9, the signal's number). The JVM got no warning, so there's no error, no stack trace and no heap dump, and even `ExitOnOutOfMemoryError` couldn't have run.

In Kubernetes, the pod's status says `OOMKilled`. If your service sometimes vanishes without a word in its log, look there.

```quiz
? Why is there no stack trace or heap dump after exit code 137?
- The JVM was too short of heap to write one
+ The kernel killed the process with `SIGKILL`, so the JVM never got the chance
- Docker throws away a killed container's output
> 137 is 128 + 9, the kernel's `SIGKILL`. The JVM gets no warning, so nothing in it runs.
```

> [!KEY] Exit 3 is the JVM; 137 is the kernel
> **3** with "Terminating due to java.lang.OutOfMemoryError" means the heap is too small for the data: make the heap bigger or the data smaller (Day 2). **137** with `OOMKilled=true` means the whole process was bigger than the container: the heap plus everything else didn't fit.

## Step 6: A budget that looks fine

That one was obviously too big. Here's one that looks like it fits: a heap of 40% of 400 MB (154 MB) and 150 MB off-heap, which comes to 304 MB, with nearly 100 MB to spare.

```console
$ docker run --name garage --memory=400m --memory-swap=400m -v "$PWD/target:/pw" eclipse-temurin:25-jre java -XX:MaxRAMPercentage=40 -jar /pw/pitwall.jar garage --samples 200000 --splits 0 --offheap 150 --seconds 10
🏁 PitWall · garage · JDK 25.0.5.1+2-LTS · Serial GC · max heap 154 MB · 11 CPUs · pid 1
🧰 Heap: 200,000 telemetry samples + 0 sector splits loaded · 20 MB used after GC
🧑‍🔧 Pit crew: 200 platform threads standing by
$ docker inspect garage --format 'OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}}'
OOMKilled=true ExitCode=137
$ docker rm garage
```

Killed. Something else is using about 100 MB more than the budget allows. Ask the JVM where its memory goes, with only 100 MB off-heap so that it survives. The JRE image has no `jcmd`, so ask Native Memory Tracking (NMT) to print its summary when the JVM exits:

```console
$ docker run --rm --memory=400m --memory-swap=400m -v "$PWD/target:/pw" eclipse-temurin:25-jre java -XX:MaxRAMPercentage=40 -XX:NativeMemoryTracking=summary -XX:+UnlockDiagnosticVMOptions -XX:+PrintNMTStatistics -jar /pw/pitwall.jar garage --samples 200000 --splits 0 --offheap 100 --seconds 10
...
📏 Process RSS: 370 MB   (max heap is 154 MB)
...
Native Memory Tracking:
Total: reserved=1712529073, committed=184696497
...
-                 Java Heap (reserved=167772160, committed=52977664)
...
-                      Code (reserved=255876008, committed=8063912)
...
-                     Other (reserved=104857600, committed=104857600)
...
-        Shared class space (reserved=16777312, committed=13303904, readonly=0)
```

NMT accounts for 176 MB committed (184,696,497 bytes): 51 MB of heap, the 100 MB of radio buffers (FFM allocations are counted as **Other**), 13 MB of CDS archive, 8 MB of compiled code and a few MB of everything else. The process's resident set (RSS) is 370 MB. **Half of the memory is something the JVM doesn't know about.**

> [!KEY] The container limit counts RSS, not your budget
> Heap plus off-heap looked like it fitted, but the kernel counts everything the process holds, including memory the JVM never sees.

## Step 7: Find the memory nobody counted

Start the garage in the background, so you can look inside the container while it runs:

```console
$ docker run -d --name garage --memory=400m --memory-swap=400m -v "$PWD/target:/pw" eclipse-temurin:25-jre java -XX:MaxRAMPercentage=40 -jar /pw/pitwall.jar garage --samples 200000 --splits 0 --offheap 100 --seconds 30
$ docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}' garage
NAME      MEM USAGE / LIMIT
garage    357.1MiB / 400MiB
$ docker exec garage grep -E 'VmRSS|Threads' /proc/1/status
VmRSS:	  379728 kB
Threads:	214
```

214 threads: the garage's crew of 200 platform threads, and the JVM's own. Linux's `/proc/1/smaps` lists every memory mapping in the process with how much of it is resident. Count the mappings with exactly 2 MB resident:

```console
$ docker exec garage grep -c -E '^Rss: +20[0-9]{2} kB' /proc/1/smaps
89
$ docker exec garage cat /sys/kernel/mm/transparent_hugepage/enabled
[always] madvise never
$ docker rm -f garage
```

Those are **glibc malloc arenas**. When many threads call `malloc` at once, glibc gives them separate arenas (pools of memory) so they don't contend for one lock, up to 8 arenas per CPU. It counts the CPUs it can run on, not the container's quota (we got the same 89 with `--cpus=1`), so on our 11-CPU laptop that's up to 88.

Each arena is a 64 MB-aligned block of address space, and with transparent huge pages set to `always`, the kernel backs the first page each arena touches with a whole **2 MB huge page**. The JVM's threads each `malloc` a little when they start, so 200 threads open 87 arenas plus the main one, at 2 MB each: about 175 MB that NMT doesn't count, because NMT tracks what the JVM asks `malloc` for, not what `malloc` keeps.

Two fixes, both measured with the budget from Step 6 (154 MB heap, 150 MB off-heap) that was killed:

| Change | Result | `docker stats` | Process RSS |
|---|---|---|---|
| None | Killed, exit 137 | | |
| `-e MALLOC_ARENA_MAX=2` | **Survives**, exit 0 | 236.7MiB / 400MiB | 250 MB |
| `--virtual` (a crew of virtual threads) | **Survives**, exit 0 | 250MiB / 400MiB | 266 MB |

`MALLOC_ARENA_MAX=2` caps glibc at two arenas. Repeating the 100 MB run above with it brought the count of 2 MB mappings from 89 to 3, and `VmRSS` from 379,728 kB to 206,324 kB. It's a common setting in JVM container images, because the JVM does most of its own allocation and gains little from extra arenas. A crew of virtual threads needs only a few OS threads to carry it, so far fewer threads call `malloc` in the first place.

```quiz
? Why did a crew of virtual threads also keep the garage alive?
- Virtual threads' stacks live on the heap, which the container doesn't count
+ A few OS threads carry them, so far fewer threads call `malloc` and open arenas
- Virtual threads never allocate native memory
> The arenas grew with the number of OS threads calling `malloc`. Fewer OS threads, fewer 2 MB arenas.
```

> [!NOTE] Your host may differ
> Our numbers come from Docker Desktop on a Mac, whose Linux VM sets transparent huge pages to `always`. Many Linux servers use `madvise`, where an arena costs far less than 2 MB and the Step 6 budget may survive without any change. Check yours with the `cat` command above, and measure your real service the same way before you set a memory limit: RSS from `docker stats` or `/proc`, not the heap size.

## ✅ Done when

- [ ] You can predict the collector and maximum heap for a container from its CPU and memory limits, on JDK 25 and on JDK 27.
- [ ] PitWall API runs in a 1-CPU, 512 MB container with a 371 MB heap, and starts with its AOT cache with no warnings, in about half the time it takes without the cache.
- [ ] You can tell exit code 3 (a Java `OutOfMemoryError`) from exit code 137 with `OOMKilled=true` (the kernel), and say which one needs a bigger heap.
- [ ] The garage survives in 400 MB with a 154 MB heap and 150 MB off-heap, and you can explain where the rest of its memory went.

## 🟣 Purple Sector challenges

> [!CHALLENGE] Train in the JDK stage
> The build stage already has a JDK, the application and all its jars. It's tempting to run the training there and copy `app.aot` into the JRE image with everything else. Try it, and find out whether the cache works. You're done when you can say what happened and why the Dockerfile trains in the run stage.
>
> > [!HINT] Move one line
> > Copy the Dockerfile to `Dockerfile.jdktrain`, move the `RUN java -XX:AOTCacheOutput=...` line into the build stage after the extract (with `WORKDIR /app` before it), and build with `docker build -f Dockerfile.jdktrain -t pitwall-api:jdktrain .`
>
> > [!HINT] Same JDK?
> > Both images contain Temurin 25.0.5.1. Are they the same files? Read the first lines the container prints.
>
> > [!ANSWER]
> > The build stage of `Dockerfile.jdktrain` ends with:
> >
> > ```dockerfile
> > RUN ./mvnw -q -DskipTests package \
> >  && java -Djarmode=tools -jar target/pitwall-api.jar extract --destination /app
> > WORKDIR /app
> > RUN java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar pitwall-api.jar
> > ```
> >
> > and the run stage has no training run. The image builds, and the container starts slowly:
> >
> > ```console
> > $ docker run --rm --cpus=1 --memory=512m pitwall-api:jdktrain
> > Picked up JAVA_TOOL_OPTIONS: -XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError
> > [0.241s][warning][aot] This file is not the one used while building the AOT cache: '/opt/java/openjdk/lib/modules', size has changed
> > [0.242s][error  ][aot] An error has occurred while processing the AOT cache. Run with -Xlog:aot for details.
> > [0.242s][error  ][aot] Unable to map shared spaces
> > ...
> > Started PitwallApiApplication in 2.791 seconds (process running for 3.471)
> > ```
> >
> > `lib/modules` holds the JDK's own classes. The JRE image is built from a smaller set of modules than the JDK image, so its `lib/modules` is a different file, even though the version is the same. The cache records which file it was built against, and the JVM rejects it: a startup as slow as no cache at all, with only a warning to show for it. That's why the Dockerfile trains in the run stage, and why `-XX:AOTMode=on` from Lap 9 belongs in a smoke test of the image: it would have turned this into a failed start.

> [!CHALLENGE] Would MaxDirectMemorySize have saved you?
> `-XX:MaxDirectMemorySize` limits the JVM's direct memory, and a JVM that hits the limit throws an `OutOfMemoryError` instead of being killed. Add `-XX:MaxDirectMemorySize=64m` to the run that was killed in Step 6, with 250 MB of off-heap. Predict what happens, then run it. You're done when you can say which allocations the limit covers.
>
> > [!HINT] How does the garage allocate?
> > Look at `Garage.java`, step 3: the radio buffers come from `Arena.global().allocate(...)`, the Foreign Function & Memory API, not from `ByteBuffer.allocateDirect`.
>
> > [!HINT] Read the JDK's source
> > The JDK ships its source in `lib/src.zip`. Look in `java.base/jdk/internal/foreign/ArenaImpl.java` for a field that decides whether an allocation is reserved against the limit:
> >
> > ```console
> > $ unzip -p "$JAVA_HOME/lib/src.zip" java.base/jdk/internal/foreign/ArenaImpl.java | grep -n -i reserve
> > ```
>
> > [!ANSWER]
> > It didn't help:
> >
> > ```console
> > $ docker run --name garage --memory=400m --memory-swap=400m -v "$PWD/target:/pw" eclipse-temurin:25-jre java -XX:MaxRAMPercentage=40 -XX:MaxDirectMemorySize=64m -jar /pw/pitwall.jar garage --samples 200000 --splits 0 --offheap 250 --seconds 10
> > 🏁 PitWall · garage · JDK 25.0.5.1+2-LTS · Serial GC · max heap 154 MB · 11 CPUs · pid 1
> > 🧰 Heap: 200,000 telemetry samples + 0 sector splits loaded · 20 MB used after GC
> > 🧑‍🔧 Pit crew: 200 platform threads standing by
> > $ docker inspect garage --format 'OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}}'
> > OOMKilled=true ExitCode=137
> > ```
> >
> > In JDK 25's `ArenaImpl`, the decision is one line: `shouldReserveMemory = session instanceof ImplicitSession`, and only `Arena.ofAuto()` creates an `ImplicitSession`. So only an automatic arena reserves its allocations against `MaxDirectMemorySize`, along with `ByteBuffer.allocateDirect`. `Arena.global()`, `Arena.ofConfined()` and `Arena.ofShared()` allocate with no limit at all, so 250 MB went past a 64 MB limit straight to the kernel. Off-heap memory needs its own budget, enforced by your code; NMT's **Other** line is where you see it.

> [!TAKEAWAYS]
> - **The JVM reads the container's CPU quota and memory limit**, and sizes its heap, its threads and (on JDK 25) its collector from them: one CPU means the Serial collector before JDK 27.
> - **Size the heap with `-XX:MaxRAMPercentage`**, which follows the limit, and leave room for everything else; the default of 25% wastes most of a small container.
> - **Train the AOT cache in the image that will run it**: in a 1-CPU container it cut PitWall API's startup from about 2.4 s to 1.3 s.
> - **Exit code 137 with `OOMKilled=true` is the kernel, not the JVM**: there's no Java error to log, and the fix is a smaller process or a bigger limit, not a bigger heap.
> - **NMT only counts what the JVM allocates**: with 200 platform threads, glibc's malloc arenas added about 175 MB that only RSS showed, and `MALLOC_ARENA_MAX=2` or fewer OS threads cut it.

```quiz
? A JDK 25 service runs in a pod with `limits: {cpu: 1, memory: 2Gi}` and no JVM flags. Which collector and maximum heap does it get?
+ Serial, with a 512 MB heap
- G1, with a 512 MB heap
- G1, with a 1.5 GB heap
> Fewer than 2 CPUs means a client-class machine to JDK 25's ergonomics, so Serial; the default heap is 25% of the limit. JDK 27 would choose G1.

? A container exits with code 137 and `docker inspect` shows `OOMKilled=true`. The heap is 50% of the limit. What's the first thing to check?
- Whether the heap is too small for the live data
+ The process's resident memory outside the heap: off-heap buffers, threads, native allocations
- Whether `-XX:+ExitOnOutOfMemoryError` is set
> The kernel killed the whole process for going over the limit. A heap that was too small would have ended with a Java `OutOfMemoryError` instead.

? NMT says a JVM has 185 MB committed, but its RSS is 370 MB. Which explanation fits what you found in Step 7?
- NMT doesn't count the Java heap
+ Memory that the C library's `malloc` keeps for itself, such as per-thread arenas, isn't tracked by NMT
- RSS counts the AOT cache twice
> NMT tracks what the JVM requests. glibc's arenas, backed by 2 MB huge pages, were the difference.

? Why does the Dockerfile run the AOT training in the JRE stage rather than in the JDK build stage?
- The JDK image can't run Spring Boot
+ The cache is tied to the exact JDK files it was built with, and the JRE image's `lib/modules` is a different file
- Training in the build stage makes the image bigger
> A cache trained against the JDK image is rejected by the JRE image with "size has changed", and the service starts cold.
```
