# 🏁 JVM Grand Prix

**Measure. Tune. Go faster.** A three-day, hands-on JVM performance course on JDK 25 LTS. You'll spend it making one deliberately slow race-telemetry app fast, and every number on the course site comes from a real run.

**Course site: <https://varoonsahgal.github.io/jvm-grand-prix/>**

<!-- generated:totals -->
**3 days · 19 sessions · 11 hands-on labs · about 16 hours of class time.** Every lab ends with a checklist and Purple Sector challenges, and every session ends with a quiz and its key takeaways.
<!-- /generated:totals -->

| Day | Session | You'll learn |
|---|---|---|
| 1 | 🟢 **Free Practice:** know your engine | What lives inside a running JVM, `jcmd`, JFR and async-profiler flame graphs, and honest benchmarks with JMH |
| 2 | 🟣 **Qualifying:** memory, GC and the JIT | Five garbage collectors raced on one workload, a memory leak found through a heap dump, allocation cut 22 times, and the JIT warming up and throwing code away |
| 3 | 🔴 **Race Day:** threads, startup and containers | Hot threads, deadlocks and contention, virtual threads, startup in half the time with an AOT cache, the JVM in a container, and a capstone race against the clock |

Every lab works in **VS Code** (with the Extension Pack for Java) and in **IntelliJ IDEA** (the free tier is enough): each project ships run configurations for both.

## Quick start

You need JDK 25 or later and Git. The [setup guide](https://varoonsahgal.github.io/jvm-grand-prix/setup/) has the full list, including the optional profilers and Docker.

```console
$ git clone https://github.com/varoonsahgal/jvm-grand-prix.git
$ cd jvm-grand-prix
$ scripts/preflight.sh
$ scripts/verify-all.sh
```

`preflight.sh` checks your tools; `verify-all.sh` builds and tests every project and downloads everything the labs need. Then open [Lap 0](https://varoonsahgal.github.io/jvm-grand-prix/lessons/shakedown/).

## What's in the repository

<!-- generated:projects -->
| Folder | Used in | Tests |
|---|---|---|
| [`starter`](starter/) | Lap 1, Lap 2 | 6 |
| [`checkpoints/02-telemetry`](checkpoints/02-telemetry/) | Lap 2, Lap 4, Lap 5 | 8 |
| [`dyno`](dyno/) | Lap 3 | 0 |
| [`checkpoints/05-slow-puncture`](checkpoints/05-slow-puncture/) | Lap 5, Lap 6 | 11 |
| [`checkpoints/06-tyre-wear`](checkpoints/06-tyre-wear/) | Lap 6, Lap 7, Lap 8 | 13 |
| [`checkpoints/08-pit-crew`](checkpoints/08-pit-crew/) | Lap 8 | 15 |
| [`pitwall-api`](pitwall-api/) | Lap 9, Lap 10 | 2 |
| [`grandprix`](grandprix/) | Lap 11 | 6 |
| [`checkpoints/99-grand-prix`](checkpoints/99-grand-prix/) | Lap 11 | 6 |
<!-- /generated:projects -->

| Folder | Contents |
|---|---|
| [`scripts/`](scripts/) | `preflight.sh` (checks your machine) and `verify-all.sh` (builds and tests every project) |
| [`extras/`](extras/) | Single-file programs that some challenges run directly, such as `PinningCheck.java` |
| [`site/`](site/) | The course site: Markdown lessons, slide decks and the static-site builder |

## For instructors

The [Race Engineer's Guide](https://varoonsahgal.github.io/jvm-grand-prix/instructor/) has the timetable, what to prepare, and where each lab tends to go wrong. There's one [slide deck per day](https://varoonsahgal.github.io/jvm-grand-prix/slides/), with speaker notes.

## Working on the site

```console
$ cd site
$ npm ci
$ npm run dev        # build and serve at http://localhost:4000, rebuilding on change
$ npm run check      # fail on broken links, missing takeaways or challenges
$ npm test           # unit tests for the builder and the content rules
```

Lessons live in `site/content/`, and [`site/CONTENT_GUIDE.md`](site/CONTENT_GUIDE.md) explains the conventions. The READMEs in each project folder, and the generated tables above, come from the lessons: after changing a lesson's front matter, run `cd site && node scripts/checkpoint-readmes.mjs`. Every push to `main` rebuilds and publishes the site with GitHub Actions.
