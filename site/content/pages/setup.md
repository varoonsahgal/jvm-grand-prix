---
title: Garage Setup
eyebrow: Before the weekend
summary: Install JDK 25, your IDE and the profiling tools, clone PitWall and build everything once. About 30 minutes, best done the day before the course.
---

Every lap runs on your own machine, so the one thing that can lose you a morning is a missing JDK or a blocked download. Do this page the day before the course. If every step ends the way it says it should, you're cleared to race.

> [!IMPORTANT]
> Run [step 5](#5-warm-the-tyres-build-everything-once) on a good network before Day 1. It downloads every library the course needs, including the Spring Boot and JMH ones, so slow class Wi-Fi can't hold you up.

## Your toolkit

| Tool | Version | Needed for |
|---|---|---|
| **JDK 25** (Eclipse Temurin) | 25.0.x | Everything |
| **Git** | any recent | Cloning the course |
| **VS Code** with the Extension Pack for Java and VisualVM for VS Code, *or* **IntelliJ IDEA** (the free tier is enough) | current | Editing and running the labs |
| **async-profiler** | 4.x | Flame graphs in Laps 2, 6 and 11 (macOS and Linux) |
| **JDK Mission Control** | 9.x | Opening JFR recordings in a desktop app (optional: `jfr view` covers every lab) |
| **VisualVM** | 2.2 | Heap dumps and live graphs in Lap 5 (the VS Code extension uses it too) |
| **Docker** (or Podman, Rancher Desktop) | any recent | Lap 10, the container lab (it has a no-Docker path) |
| JDK 21 and JDK 27 | optional | Two Purple Sector challenges compare them with 25 |

You don't need to install Maven: every project has the Maven Wrapper.

## 1. Install the JDK and the tools

Pick your operating system.

**macOS (Homebrew):**

```console
$ brew install --cask temurin@25
$ brew install async-profiler
$ brew install --cask jdk-mission-control visualvm
```

**Linux:** install Temurin 25 from your package manager (Adoptium publishes `apt` and `yum` repositories at `adoptium.net/installation/linux`) or with SDKMAN: run `sdk list java` and `sdk install java` with the newest `25.*-tem` version it lists. Download async-profiler from its GitHub releases page and put its `bin` folder on your `PATH`. JDK Mission Control is at `jdk.java.net/jmc`, VisualVM at `visualvm.github.io`.

**Windows:** install Temurin 25 with `winget install EclipseAdoptium.Temurin.25.JDK` or the MSI from `adoptium.net`, and tick **Set JAVA_HOME** in the installer. async-profiler doesn't run on Windows: in Laps 2, 6 and 11 you'll use JFR and JDK Mission Control instead, and every lab says how. VisualVM and JDK Mission Control have Windows downloads.

Then check that the JDK 25 is the one your terminal finds:

```console
$ java -version
openjdk version "25.0.5.1" 2026-11-17 LTS
OpenJDK Runtime Environment Temurin-25.0.5.1+2 (build 25.0.5.1+2-LTS)
OpenJDK 64-Bit Server VM Temurin-25.0.5.1+2 (build 25.0.5.1+2-LTS, mixed mode, sharing)
```

Any 25.0.x is fine. If it shows an older version, see [Troubleshooting](#troubleshooting).

> [!NOTE]
> The first time VisualVM starts, it shows its license agreement. Read it, and accept it yourself if you're happy with it. Nothing in the course depends on VisualVM alone: every lab that uses it also shows the `jcmd` way.

## 2. Install your IDE

Use whichever you prefer. Every lab gives the steps for both, and the run configurations for both are already in the repository.

**VS Code:** install VS Code, then two extensions from the Extensions view: **Extension Pack for Java** (by Microsoft) and **VisualVM for VS Code** (by Oracle Labs). VS Code also offers them when you open the starter, because the project recommends them. The first time you use the VisualVM view, the extension asks where VisualVM is: point it at the VisualVM you installed in step 1.

**IntelliJ IDEA:** download it from `jetbrains.com/idea`. The free tier covers everything in the course. If IntelliJ offers a trial of the paid features, you can decline: the only paid feature that would help this week is IntelliJ's own profiler, and the course uses JFR, async-profiler and VisualVM instead, which are free and work everywhere.

## 3. Clone the course and run scrutineering

```console
$ git clone {{repo-url}}.git
$ cd {{repo-name}}
$ scripts/preflight.sh
🏁 JVM Grand Prix · scrutineering
  ✅ java 25 (~/Library/Java/JavaVirtualMachines/temurin-25.0.5.1/Contents/Home/bin/java)
  ✅ jcmd
  ✅ jfr
  ✅ jstat
  ✅ async-profiler (Async-profiler 4.6 built on Oct 12 2026)
  ✅ JDK Mission Control
  ✅ docker (daemon running)
  ✅ VS Code CLI
  ✅ git

🟢 Cleared to race.
```

Fix every ❌. A 🟡 names the lap that needs the tool, so you can decide whether to install it now. On Windows, run the script from Git Bash.

## 4. Build and run the starter

```console
$ cd starter
$ ./mvnw -B package
...
[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
$ java -jar target/pitwall.jar race
```

The race ends with `checksum 3209155712bf0a69`. If yours does, your machine computes exactly what everyone else's does, and you're ready for [Lap 0](lesson:shakedown).

## 5. Warm the tyres: build everything once

The script below builds and tests every project in the repository: the starter, every checkpoint, the JMH benchmarks, the Spring Boot API and the capstone. The first run downloads all their libraries.

```console
$ cd ..
$ scripts/verify-all.sh
starter                         ✅ 6 tests
checkpoints/02-telemetry        ✅ 8 tests
checkpoints/05-slow-puncture    ✅ 11 tests
checkpoints/06-tyre-wear        ✅ 13 tests
checkpoints/08-pit-crew         ✅ 15 tests
grandprix                       ✅ 6 tests
checkpoints/99-grand-prix       ✅ 6 tests
dyno                            ✅ 0 tests
pitwall-api                     ✅ 2 tests
```

Each line should end with ✅. The dyno has no tests: it's a set of benchmarks you'll run in Lap 3. If you'll do Lap 10 with Docker, also pull the two base images it uses: `docker pull eclipse-temurin:25-jdk` and `docker pull eclipse-temurin:25-jre`.

## 6. Open the starter in your IDE

Open the **`starter`** folder itself, not the repository's top folder: each lap has its own project folder, and the run configurations live inside it.

- **VS Code:** {{menu:File > Open Folder…}}, then wait for **Java: Ready** in the status bar. The Run and Debug view ({{key:vsc-run-view}}) lists every lab's configuration.
- **IntelliJ IDEA:** {{menu:File > Open…}}, trust the project, then check {{menu:File > Project Structure…}}: **SDK** must be a JDK 25 and **Language level** 25. The run configurations appear in the toolbar, filed under Day 1, Day 2 and Day 3.

[Lap 0](lesson:shakedown) walks through both, with screenshots.

## ✅ Ready when

- [ ] `java -version` says 25
- [ ] `scripts/preflight.sh` shows no ❌
- [ ] `./mvnw -B package` in `starter` ends with 6 tests and `BUILD SUCCESS`
- [ ] `scripts/verify-all.sh` shows ✅ on every line
- [ ] The starter opens in your IDE without errors

## Troubleshooting

> [!HINT] `java -version` shows 21 (or 17, or 11) after installing 25
> Another JDK comes first on your `PATH`. On macOS, add `export JAVA_HOME=$(/usr/libexec/java_home -v 25)` and `export PATH="$JAVA_HOME/bin:$PATH"` to `~/.zshrc` and open a new terminal. On Windows, move JDK 25's `bin` folder to the top of `Path` in **Edit the system environment variables**. On Linux, `sudo update-alternatives --config java` or `sdk default java …`.

> [!HINT] `./mvnw: Permission denied`
> Git on Windows can lose the executable bit. Run `chmod +x mvnw` once (in Git Bash, or on macOS and Linux), or call `sh mvnw` instead.

> [!HINT] IntelliJ: "Cannot compile module 'pitwall' configured for JVM target 25"
> The project SDK is an older JDK. Set it to JDK 25 in {{menu:File > Project Structure…}} › **Project** › **SDK**. If JDK 25 isn't listed, choose **Add SDK › JDK…** and select its home folder (on macOS, `/Library/Java/JavaVirtualMachines/…/Contents/Home`).

> [!HINT] VS Code: "ConfigError: The project … is not a valid java project"
> A `projectName` in `launch.json` doesn't match the name the Java extension gave the project. Remove the `projectName` line (the course's configurations don't have one), wait for **Java: Ready** and run the configuration again.

> [!HINT] Corporate network: Maven can't download anything
> Ask for your company's Maven mirror and put it in `~/.m2/settings.xml`, or run step 5 on another network once: after that, everything the course needs is in `~/.m2/repository`.
