---
title: "Lap 9 · The Formation Lap: Start Twice as Fast with an AOT Cache"
short: Formation Lap
number: "3.3"
day: 3
kind: lab
minutes: 45
summary: PitWall's live-timing API is a Spring Boot service that takes most of a second to start, and almost all of that is loading and linking 7,700 classes. Record a training run, build a Project Leyden AOT cache from it, and start the same service in half the time. Then see what happens when the cache doesn't match, and how to make that fail loudly.
objectives:
  - Measure a Spring Boot service's startup and say where the time goes
  - Create an AOT cache with a training run, in one step, on JDK 25
  - Start the service with the cache and prove the classes came from it
  - Recognise a cache that doesn't match, and use `-XX:AOTMode=on` to make that an error
start: pitwall-api
---

Before a Grand Prix, the cars do a formation lap: one slow lap to get the tyres and brakes up to temperature, so that when the lights go out, they're ready. Startup is a JVM's formation lap. In Lap 7 you watched the JIT warm up code that was already loaded. Before that, a service has to **load, verify and link** thousands of classes (read each one, check its bytecode, connect it to the classes it uses), and it does the same work on every start.

**Project Leyden** lets you do that work once. A **training run** records what the application loads and links. The JVM then stores the result in an **AOT cache** (ahead of time), and later runs map the cache into memory instead of repeating the work. JDK 24 introduced it (JEP 483), and JDK 25 made it a one-step command (JEP 514) and added the JIT's method profiles to the cache (JEP 515).

This lap uses `pitwall-api`, the live-timing service the fans' app calls: Spring Boot 4 with an embedded Tomcat, and PitWall's own telemetry parser and lap timer behind a REST endpoint. Open the `pitwall-api` folder in your IDE, or a terminal in it.

## Step 1: Start the service

Build it, then run it:

```console
$ ./mvnw -q -B package
$ java -jar target/pitwall-api.jar
```

Spring Boot logs a few dozen lines and ends with `Started PitwallApiApplication`. In a second terminal, ask for the standings after five laps:

```console
$ curl -s 'localhost:8080/api/standings?laps=5'
[{"position":1,"car":1,"laps":5,"raceTime":"7:30.802","bestLap":"1:29.938","vmax":323.9},{"position":2,"car":81,"laps":5,"raceTime":"7:31.479","bestLap":"1:30.046","vmax":333.9},...
```

Stop the service with Ctrl+C.

## Step 2: Extract the jar

`target/pitwall-api.jar` is a Spring Boot **fat jar**, with the application's 42 dependency jars nested inside it. That's convenient to ship, but the JVM can't map nested jars into an AOT cache. Spring Boot can unpack it into a plain layout that the JVM understands directly:

```console
$ java -Djarmode=tools -jar target/pitwall-api.jar extract --destination target/app
$ ls target/app
lib
pitwall-api.jar
```

`target/app/pitwall-api.jar` is now a small jar whose manifest lists the jars in `lib/` on its class path. You run it the same way: `java -jar target/app/pitwall-api.jar`. Every command from here on uses it.

## Step 3: Measure the baseline

Start the service three times, and each time note the `Started` line, then stop it:

```console
$ java -jar target/app/pitwall-api.jar
...
... : Started PitwallApiApplication in 0.86 seconds (process running for 1.014)
```

The first number is the time Spring took to create the application context. The second, in brackets, is the time since the JVM process started, which includes the JVM's own startup. That's the one to compare. Three runs on this laptop:

| Run | Started in | Process running for |
|---|---|---|
| 1 | 0.943 s | 1.065 s |
| 2 | 0.811 s | 0.937 s |
| 3 | 0.860 s | 1.014 s |

> [!NOTE] Noisy numbers
> Startup times move around with whatever else the machine is doing. Run each configuration several times and compare medians, not your single best run.

Where does the time go? Ask the JVM to log every class it loads, and stop right after startup with a Spring property made for this purpose:

```console
$ java -Xlog:class+load:file=classload.txt -Dspring.context.exit=onRefresh -jar target/app/pitwall-api.jar
$ wc -l < classload.txt
    7735
```

To start an embedded web server and a REST controller, the JVM loaded **7,735 classes**. Each log line ends with `source:`, where the class came from. Group them:

| Source | Classes | What it is |
|---|---|---|
| `file:` (a jar in `target/app/lib`) | 3,877 | Spring, Tomcat, Jackson and the app: read from a jar, parsed, verified, linked |
| `shared objects file` | 1,419 | JDK classes from the **CDS archive** that ships with the JDK, already parsed |
| `jrt:/` | 916 | JDK classes that aren't in that archive, read from the JDK's modules file |
| Generated at run time | 1,523 | Lambdas, dynamic proxies and other classes the application creates as it runs |

The JDK already gives its own most-used classes a head start: that's **class data sharing** (CDS), on by default. Your application's classes get none, and there are more of them.

```quiz
? Which of PitWall API's classes get a head start from the CDS archive that ships with the JDK?
- All of them: CDS covers every class on the class path by default
+ Only the 1,419 JDK classes in the `shared objects file`
- Any class the service loaded the last time it started
> The JDK's archive holds only the JDK's own most-used classes, and it doesn't learn from your runs. The 3,877 from Spring, Tomcat, Jackson and the app are read from jars on every start.
```

## Step 4: The training run

On JDK 25, one command does the training run and writes the cache:

```console
$ java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar target/app/pitwall-api.jar
...
Temporary AOTConfiguration recorded: app.aot.config
Launching child process ~/Library/Java/JavaVirtualMachines/temurin-25.0.5.1/Contents/Home/bin/java to assemble AOT cache app.aot using configuration app.aot.config
Picked up JAVA_TOOL_OPTIONS: -Djava.class.path=target/app/pitwall-api.jar -Dspring.context.exit=onRefresh -XX:AOTCacheOutput=app.aot -XX:AOTConfiguration=app.aot.config -XX:AOTMode=create
Reading AOTConfiguration app.aot.config and writing AOTCache app.aot
...
AOTCache creation is complete: app.aot 58572800 bytes
Removed temporary AOT configuration file app.aot.config
```

Read the output from the top. The application started, as far as `-Dspring.context.exit=onRefresh` let it, while the JVM recorded what it loaded and linked into `app.aot.config`. At exit, the JVM launched a second JVM (`-XX:AOTMode=create`) to assemble the cache from that recording, and deleted the recording. The whole thing took about 3 seconds and produced a **59 MB** file. (On JDK 24, these are two separate commands, with `-XX:AOTMode=record` and then `-XX:AOTMode=create`.)

The output also has about a hundred warnings like these:

```text
[1.271s][warning][aot] Skipping jdk/proxy2/$Proxy15: Unsupported location
[0.327s][warning][aot] Skipping org/springframework/core/ReactiveAdapterRegistry$ReactorAdapter: Unlinked class not supported by AOTClassLinking
```

They're expected. Classes generated at run time, such as Spring's dynamic proxies, can't be cached, and a few Spring classes refer to optional libraries that PitWall doesn't use (Reactor, Log4j 2, FreeMarker), so they can't be linked. Those classes are simply loaded the normal way.

```quiz
? The training run prints about a hundred `Skipping ...` warnings. What should you do about them?
- Fix them, or the JVM won't use the cache
- Add Reactor, Log4j 2 and FreeMarker to the pom, so those classes can be linked
+ Nothing: those classes are loaded the normal way, and the rest come from the cache
> Classes generated at run time can't be cached, and a few Spring classes refer to optional libraries that PitWall doesn't use.
```

> [!KEY] Train with the same everything
> The cache is only valid for the same JDK build, the same class path with the same jar files, and the same garbage collector family as the training run. Train in the place you'll run: on the same JDK, from the same extracted layout. In Lap 10 you'll do it inside the container image.

## Step 5: Start with the cache

```console
$ java -XX:AOTCache=app.aot -jar target/app/pitwall-api.jar
...
... : Started PitwallApiApplication in 0.409 seconds (process running for 0.493)
```

| Run | Without cache: process running for | With `app.aot` |
|---|---|---|
| 1 | 1.065 s | 0.521 s |
| 2 | 0.937 s | 0.493 s |
| 3 | 1.014 s | 0.500 s |

**Twice as fast**, with no change to the code. Later, with the laptop busier and five interleaved runs of each, the medians were 1.42 s and 0.60 s: both moved, and the cache's advantage held.

> [!KEY] Same code, half the startup
> Each start maps the classes the training run loaded and linked, instead of reading them from jar files again.

Prove where the classes came from now:

```console
$ java -XX:AOTCache=app.aot -Xlog:class+load:file=classload-aot.txt -Dspring.context.exit=onRefresh -jar target/app/pitwall-api.jar
$ wc -l < classload-aot.txt
    8087
$ grep -c 'source: shared objects file' classload-aot.txt
7786
$ grep -c 'source: file:' classload-aot.txt
12
```

**7,786 classes came from the cache**, and only 12 from the jar files, against 3,877 before. The total is a little higher than before, because the cache loads and links every class from the training run when the JVM starts, whether or not this run gets to it.

To check at any time that a cache was used, add `-Xlog:aot`:

```console
$ java -XX:AOTCache=app.aot -Xlog:aot -jar target/app/pitwall-api.jar
[0.004s][info][aot] trying to map app.aot
[0.004s][info][aot] Opened AOT cache app.aot.
...
```

```quiz
? How can you tell that a service really started from its AOT cache?
- It started faster, so it must have used the cache
- The JVM won't start at all without its cache
+ `-Xlog:aot` prints "Opened AOT cache", and `-Xlog:class+load` shows classes from `shared objects file`
> Startup times are noisy, so a faster start proves little. The logs say where the classes came from.
```

## Step 6: When the cache doesn't match

What if someone deploys a cache with the wrong jar? Start the **fat** jar, which wasn't used in training, with the cache:

```console
$ java -XX:AOTCache=app.aot -jar target/pitwall-api.jar
[0.010s][warning][aot] This file is not the one used while building the AOT cache: 'target/pitwall-api.jar', size has changed
[0.010s][error  ][aot] An error has occurred while processing the AOT cache. Run with -Xlog:aot for details.
[0.010s][error  ][aot] shared class paths mismatch (hint: enable -Xlog:class+path=info to diagnose the failure)
[0.010s][error  ][aot] Unable to map shared spaces
...
```

And then the service **starts anyway**, without the cache, at full cold-start speed. Three lines in a log that nobody reads, and a fast start silently becomes a slow one. In a test or a deployment check, make it an error instead:

```console
$ java -XX:AOTCache=app.aot -XX:AOTMode=on -jar target/pitwall-api.jar
[0.010s][warning][aot] This file is not the one used while building the AOT cache: 'target/pitwall-api.jar', size has changed
[0.010s][error  ][aot] shared class paths mismatch (hint: enable -Xlog:class+path=info to diagnose the failure)
[0.010s][error  ][aot] An error has occurred while processing the AOT cache. Run with -Xlog:aot for details.
[0.010s][error  ][aot] unrecoverable error
Unable to use AOT cache.
$ echo $?
1
```

`-XX:AOTMode=on` means "use the cache or don't start".

> [!KEY] A mismatched cache fails quietly: make it loud
> Without `-XX:AOTMode=on`, the JVM warns and starts cold. Run your smoke test with it, so a stale cache fails the build instead of slowing down production.

## ✅ Done when

- [ ] You've measured the service's startup at least three times, without a cache
- [ ] You can say how many classes the service loads and where most of them come from
- [ ] You've created `app.aot` with one training run and can explain the two JVMs in its output
- [ ] The service starts in about half the time with `-XX:AOTCache=app.aot`, and `-Xlog:class+load` shows the classes coming from the cache
- [ ] You've seen a mismatched cache ignored with a warning, and rejected with `-XX:AOTMode=on`

## 🟣 Purple Sector challenges

Optional, and harder.

> [!CHALLENGE] Train with traffic
> The cache made startup faster. Does it make the **first request** faster? Measure the time of the first three requests to `/api/standings?laps=25` after a start without a cache and with `app.aot`. Then build a second cache from a training run that serves real requests, and measure again. You're done when you have the three sets of times and can explain the difference.
>
> > [!HINT] Timing a request
> > `curl -s -o /dev/null -w '%{time_total}\n' 'localhost:8080/api/standings?laps=25'` prints the time in seconds. Start the service, wait for `Started`, then send the same request three times.
>
> > [!HINT] What did the training run see?
> > `-Dspring.context.exit=onRefresh` stops the training run before it serves a single request. Leave it out, send some requests while the training run is up, then stop it with Ctrl+C. The JVM writes the cache when it exits.
>
> > [!ANSWER]
> > Start a training run with `-XX:AOTCacheOutput=apptraffic.aot` and without `onRefresh`:
> >
> > ```console
> > $ java -XX:AOTCacheOutput=apptraffic.aot -jar target/app/pitwall-api.jar
> > ```
> >
> > In another terminal, request the standings for a range of lap counts (1, 5, 10 and so on up to 70) and a few cars with `/api/cars/44`, then stop the service. As it exits, the JVM builds the cache:
> >
> > ```console
> > ...
> > AOTCache creation is complete: apptraffic.aot 64520192 bytes
> > ```
> >
> > Three starts of each, interleaved, with the first three requests' times in seconds:
> >
> > | Cache | Started in | Request 1 | Request 2 | Request 3 |
> > |---|---|---|---|---|
> > | None | 0.882 to 1.185 s | 0.172 to 0.193 | 0.003 | 0.002 to 0.003 |
> > | `app.aot` (trained to startup) | 0.446 to 0.521 s | 0.219 to 0.253 | 0.003 to 0.004 | 0.002 to 0.005 |
> > | `apptraffic.aot` (trained with requests) | 0.404 to 0.571 s | **0.116 to 0.142** | 0.003 to 0.004 | 0.002 |
> >
> > Every first request is slow compared with the next ones, because it's the first time the request path runs: the `DispatcherServlet`, Jackson's serialisers for the response, the parser and the lap timer all load and initialise on demand. The startup-only cache doesn't contain them, so it doesn't help the first request; here it was even a little slower. The traffic-trained cache does: it's 6 MB bigger, because it holds the request-path classes too, and the first request took about 30% less time. Since JDK 25 (JEP 515), the cache also holds the method profiles the training run collected, so the JIT can compile hot methods sooner. The rule: **train with a workload that looks like production**, not just with startup.

> [!CHALLENGE] Bring your own collector
> The AOT cache is tied to the collector it was trained with. Run the service with `-XX:+UseZGC` and the G1-trained `app.aot`, then train a ZGC cache and compare. If you have JDK 27 installed, repeat both on it. You're done when you can explain what happened to the G1 cache under ZGC, and compare startup with ZGC, with and without a matching cache, on both JDKs.
>
> > [!HINT] Look for warnings
> > Start with `-Dspring.context.exit=onRefresh` so the JVM exits after startup, and read the first lines of the output.
>
> > [!HINT] What changed in JDK 26
> > JEP 516 lets the AOT cache store Java objects in a form that any collector can load, ZGC included. Compare the sizes of the ZGC caches from JDK 25 and JDK 27.
>
> > [!ANSWER]
> > The G1 cache under ZGC on JDK 25:
> >
> > ```console
> > $ java -XX:+UseZGC -XX:AOTCache=app.aot -Dspring.context.exit=onRefresh -jar target/app/pitwall-api.jar
> > [0.005s][warning][aot] Unable to use AOT cache.
> > [0.005s][error  ][aot] An error has occurred while processing the AOT cache. Run with -Xlog:aot for details.
> > [0.005s][error  ][aot] Loading static archive failed.
> > [0.005s][error  ][aot] Unable to map shared spaces
> > ```
> >
> > Ignored, like a mismatched jar, and the service started cold (`Started ... in` 0.988 and 1.192 s). Train with the collector you run:
> >
> > | JDK, collector | No cache: process running for | ZGC-trained cache | Cache size |
> > |---|---|---|---|
> > | 25, ZGC | 0.990 to 1.015 s | 0.711 to 0.712 s | 48,168,960 bytes |
> > | 27, ZGC | 1.011 to 1.249 s | 0.665 to 0.690 s | 62,636,032 bytes |
> > | 25, G1 (Step 5) | 0.937 to 1.065 s | 0.493 to 0.521 s | 58,572,800 bytes |
> >
> > With a matching cache, ZGC starts faster on both JDKs, but not as fast as G1 with its cache. On JDK 25, the ZGC cache is the smallest: it holds the loaded and linked classes, but none of the Java objects that a G1 cache can include, such as the interned strings and other objects the JVM creates during startup. JDK 26's JEP 516 added a format for those objects that any collector can load, which is why the JDK 27 ZGC cache is 14 MB bigger and starts a little faster. If you run ZGC, train with ZGC, and if you can, run JDK 26 or later.

> [!TAKEAWAYS]
> - **Most of a Spring Boot service's startup is loading and linking classes**: PitWall API loaded 7,735, almost 3,900 of them from jar files.
> - **On JDK 25, one training run with `-XX:AOTCacheOutput` creates an AOT cache**, and `-XX:AOTCache` uses it: here startup went from about 1.0 s to 0.5 s with no code change.
> - **The cache only works with the same JDK, the same class path and the same collector family as the training run**, so extract the fat jar and train where you'll run.
> - **A cache that doesn't match is ignored with a warning, not an error**; `-XX:AOTMode=on` turns that into a failed start, which belongs in your smoke test.
> - **A training run that stops at startup only speeds up startup; train with realistic requests to speed up the first requests too.**

```quiz
? Where did most of the time go in PitWall API's 1-second startup?
- Garbage collection of the startup objects
- The JIT compiling Spring's methods with C2
+ Loading, verifying and linking about 7,700 classes, nearly 3,900 of them from jar files
> That's the work the AOT cache does ahead of time. JDK classes already had a head start from the JDK's own CDS archive.

? A team ships a container whose AOT cache was trained against `app-1.4.jar`, but the image now contains `app-1.5.jar`. What happens at startup?
+ The JVM prints a warning that the class path doesn't match, ignores the cache and starts slowly
- The JVM refuses to start
- The JVM uses the cache for the classes that didn't change
> Unless `-XX:AOTMode=on` is set, a mismatched cache is ignored. That's why a smoke test with `AOTMode=on` is worth having.

? Why does the lab extract the Spring Boot fat jar before training?
+ The JVM can only cache classes from plain jars on the class path, not from jars nested inside another jar
- Extracted jars are smaller
- Spring Boot doesn't run from a fat jar on JDK 25
> `java -Djarmode=tools -jar app.jar extract` produces a small launcher jar and a `lib/` folder that the JVM can map directly.

? A training run with `-Dspring.context.exit=onRefresh` made startup twice as fast, but the first request is no faster. Why?
- The cache expires after startup
+ The training run never served a request, so the classes and profiles for the request path aren't in the cache
- The first request always runs in the interpreter, whatever the cache holds
> Train with a workload that exercises the code you want to be fast at startup, including the first requests.
```
