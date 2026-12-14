---
title: "Lap 0 · Shakedown: Build, Run, Test"
short: Shakedown
number: "1.2"
day: 1
kind: howto
minutes: 30
summary: Check your machine, build PitWall, run its tests and your first session from the terminal, VS Code and IntelliJ IDEA, and learn where JVM flags go in each.
objectives:
  - Run the scrutineering script and fix anything it reports
  - Build PitWall with the Maven Wrapper and run a session from the terminal
  - Run a session and the tests from VS Code's Run and Debug view and Testing view
  - Run a session from IntelliJ IDEA's run configurations, with the project SDK set to JDK 25
  - Say where JVM flags go in a terminal command, a VS Code `launch.json` and an IntelliJ run configuration
---

A shakedown is the first few laps a team runs in a new car: nothing fast, just checking that everything turns on and nothing falls off. That's this lap. By the end, PitWall builds, its six tests are green, and you've run a session from the terminal and from the IDE you'll use all week.

If you haven't installed the tools yet, follow [Garage Setup](page:setup) first, then come back.

## Step 1: Scrutineering

Before a race, scrutineers check every car. The repository has a script that checks your machine. Clone the repository and run it from the top folder:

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

Fix every ❌ before you go on: they're things every lab needs. A 🟡 is a tool only one or two labs use, and the line under it says which lap and how to install it.

> [!HINT] It says `java 21` (or 17) is too old, but I installed JDK 25
> Your terminal finds an older `java` first on its `PATH`. Run `java -version` to see which one wins. On macOS, `export JAVA_HOME=$(/usr/libexec/java_home -v 25)` followed by `export PATH="$JAVA_HOME/bin:$PATH"` fixes it for this terminal; put both lines in `~/.zshrc` to keep it. On Windows, move JDK 25's `bin` folder to the top of the `Path` variable in **Edit the system environment variables**.

On Windows, run the script from Git Bash, or check the same things by hand: `java -version` says 25, and `jcmd -h` and `jfr --version` both work.

## Step 2: Build from the terminal

The `starter` folder is a Maven project. Build it with the **Maven Wrapper**, `./mvnw`, which downloads the right Maven version for you:

```console
$ cd starter
$ ./mvnw -B package
...
[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.071 s -- in dev.pitwall.timing.RaceResultTest
[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.006 s -- in dev.pitwall.telemetry.TelemetryParserTest
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.024 s -- in dev.pitwall.strategy.StrategyEngineTest
[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

(Trimmed to the test lines.) `package` compiles the code, runs the six tests and writes `target/pitwall.jar`. On Windows use `mvnw.cmd` in Command Prompt or `.\mvnw` in PowerShell.

> [!KEY] The tests guard the results, not the speed
> `RaceResultTest` checks the race result against numbers from the original slow-but-correct code, and `StrategyEngineTest` does the same for the strategy simulator. Whatever you change this week, they must stay green.

## Step 3: Run a session from the terminal

Run the race session:

```console
$ java -jar target/pitwall.jar race
🏁 PitWall · race · JDK 25.0.5.1+2-LTS · G1 GC · max heap 4,608 MB · 11 CPUs · pid 87567
📡 Received 600,000 radio lines (20 cars × 60 laps) in 201 ms
⏱  FP1   parsed 600,000 lines in    813 ms  →     737,595 lines/s
⏱  FP2   parsed 600,000 lines in    726 ms  →     826,148 lines/s
⏱  FP3   parsed 600,000 lines in    703 ms  →     852,548 lines/s
⏱  Quali parsed 600,000 lines in    776 ms  →     772,985 lines/s
⏱  Race  parsed 600,000 lines in    694 ms  →     863,521 lines/s

🏆 Race result
   P1   #1   1:30:56.665   best 1:30.168   vmax 324.0 km/h
   P2   #81  1:31:03.271   best 1:30.308   vmax 334.0 km/h
   P3   #63  1:31:09.523   best 1:30.299   vmax 332.0 km/h
   P4   #55  1:31:16.400   best 1:30.407   vmax 330.0 km/h
   P5   #44  1:31:21.904   best 1:30.623   vmax 328.0 km/h

🏁 5 sessions in 3,714 ms · checksum 3209155712bf0a69
```

Your times will differ; your checksum and race result won't. Write your total time down: it's the baseline for Lap 2.

JVM flags go **before** `-jar`, and session options go **after** the session name. Try one of each:

```console
$ java -Xmx512m -jar target/pitwall.jar race --laps 10
```

The banner now says `max heap 512 MB`, the race covers 100,000 lines instead of 600,000, and the checksum changes.

> [!KEY] JVM flags before `-jar`, session options after
> If a flag ends up after `-jar target/pitwall.jar`, the JVM never sees it. It's handed to PitWall as an ordinary argument, and PitWall answers `Unknown session: -Xmx512m`.

```quiz
? The 10-lap race prints a different checksum from the 60-lap race. Is that a bug?
- Yes: the checksum must be the same on every run, whatever the options
+ No: it's a different race, 100,000 lines instead of 600,000
- Yes: the smaller heap changed the race's results
> The checksum covers the race's results, and `--laps 10` is a different race. Run the same race and you get the same checksum on every machine.
```

## Step 4: Run it in VS Code

Open the `starter` folder itself (not the repository's top folder) with {{menu:File > Open Folder…}}. VS Code offers to install the workspace's recommended extensions: accept. They are the **Extension Pack for Java** (from Microsoft) and **VisualVM for VS Code** (from Oracle Labs). When the status bar says **Java: Ready**, the project is loaded.

Open the **Run and Debug** view ({{key:vsc-run-view}}) and open the configuration list at the top. Every session you'll run this week is already there, with its JVM flags filled in:

![The Run and Debug configuration list in VS Code, showing Lap 1 to Lap 8 configurations](/assets/img/screenshots/vscode-launch-picker.png "Every lab's run configuration, ready to go: pick one and press the green arrow.")

Pick **Lap 2 · Race (JFR recording)** and press the green arrow (or {{key:vsc-run}} to run without the debugger). The output appears in the integrated terminal:

![VS Code with LapTimer.java open and the race output in the terminal: 5 sessions in 3,837 ms, checksum 3209155712bf0a69](/assets/img/screenshots/vscode-lap2.png "The same race from VS Code: a little slower than the terminal run, and the same checksum.")

```quiz
? The race took 3,714 ms in the terminal and 3,837 ms from VS Code, with the same checksum. What should you take from that?
+ Compare timings only with runs started the same way
- The IDE adds a fixed delay, so subtract it from every IDE timing
- VS Code built a different version of the code, so its result can't be trusted
> The checksum shows both runs computed the same race, so the launcher alone changed the time. A baseline only compares with runs started the same way.
```

The configurations live in `.vscode/launch.json`. JVM flags go in `vmArgs`, and the session name and its options go in `args`:

```json title=".vscode/launch.json"
{
  "type": "java",
  "name": "Lap 2 · Race (JFR recording)",
  "request": "launch",
  "mainClass": "dev.pitwall.Main",
  "args": "race",
  "console": "integratedTerminal",
  "vmArgs": "-XX:StartFlightRecording=filename=lap2.jfr,settings=profile"
}
```

Now run the tests. Open the **Testing** view (the flask icon in the activity bar) and press **Run Tests** at the top:

![VS Code's Testing view showing 6 of 6 tests passing in 860 ms](/assets/img/screenshots/vscode-tests.png "Six green tests: the race result and the strategy are exactly what the original code produced.")

> [!HINT] A configuration fails with "ConfigError: The project … is not a valid java project"
> The Java extension names the project `dev.pitwall-pitwall` (group id, then artifact id), so a `"projectName"` that says anything else doesn't match. The course's configurations leave `projectName` out, and you should too: with one project in the folder, the extension finds the main class on its own. If you see the error anyway, wait for **Java: Ready** and run {{key:vsc-palette}} › **Java: Clean Java Language Server Workspace**.

## Step 5: Run it in IntelliJ IDEA

IntelliJ IDEA's free tier is all you need this week. Its built-in profiler is a paid feature, but every lab uses tools that work the same in any IDE: JFR, async-profiler, VisualVM and the JDK's command-line tools.

Open the `starter` folder with {{menu:File > Open…}} and trust the project when asked. IntelliJ reads `pom.xml` and finds the run configurations in the `.run` folder.

Make sure the project uses JDK 25 before you run anything. Open {{menu:File > Project Structure…}}, choose **Project**, set **SDK** to a JDK 25 (**Add SDK › JDK…** if it isn't listed yet) and **Language level** to 25. If you skip this and IntelliJ picked an older JDK, the first build fails like this:

![IntelliJ's Build window: Cannot compile module 'pitwall' configured for JVM target 25, and an Unsupported JDK notification](/assets/img/screenshots/intellij-sdk-missing.png "The project SDK was an older JDK. Set it to 25 in Project Structure and build again.")

Open the run-configuration list in the toolbar. The configurations are grouped by day:

![IntelliJ's run configuration list with Day 1, Day 2 and Day 3 folders](/assets/img/screenshots/intellij-run-configs.png "The same configurations as VS Code, filed under Day 1, Day 2 and Day 3.")

Choose **Day 1 › Lap 2 · Race (JFR recording)** and press **Run** ({{key:run}}):

![IntelliJ IDEA's Run window: 5 sessions in 4,181 ms, checksum 3209155712bf0a69, Process finished with exit code 0](/assets/img/screenshots/intellij-lap2.png "IntelliJ's run: 4,181 ms this time, and the same checksum as every other run.")

In IntelliJ, JVM flags go in the run configuration's **VM options** field and the session goes in **Program arguments** ({{menu:Run > Edit Configurations…}}). If you don't see **VM options**, click **Modify options › Add VM options**. To run the tests, right-click the `src/test/java` folder and choose **Run 'All Tests'**.

> [!TIP]
> Whichever IDE you use, keep a terminal open next to it ({{key:vsc-terminal}} in VS Code, {{key:terminal}} in IntelliJ). Most labs start a session from the IDE and then point `jcmd`, `jfr` or a profiler at it from the terminal.

## Step 6: Find the files a run leaves behind

The **Lap 2** configuration you just ran also recorded what the JVM did, because its flags include `-XX:StartFlightRecording`. Look in the `starter` folder: there's a new file, `lap2.jfr`. You'll open it in Lap 2.

```quiz
? What wrote `lap2.jfr`?
- PitWall's race session, which records itself on every run
- VS Code or IntelliJ, which records every run it starts
+ The JVM, because the configuration's JVM flags include `-XX:StartFlightRecording`
> The recording comes from a JVM flag, not from PitWall or the IDE. The terminal run in Step 3 had no such flag, so it left no file.
```

Recordings, heap dumps and logs from the labs are ignored by Git (see `.gitignore`), so they never end up in a commit. Delete them whenever you like.

## ✅ Done when

- [ ] `scripts/preflight.sh` shows no ❌
- [ ] `./mvnw -B package` ends with `Tests run: 6, Failures: 0` and `BUILD SUCCESS`
- [ ] `java -jar target/pitwall.jar race` prints checksum `3209155712bf0a69`, and you've written down its total time
- [ ] You've run **Lap 2 · Race (JFR recording)** from your IDE and found `lap2.jfr` in the `starter` folder
- [ ] You can say where a JVM flag goes in a terminal command, in `launch.json` and in an IntelliJ run configuration

> [!TAKEAWAYS]
> - **JVM flags go before `-jar` on the command line**, in `vmArgs` in a VS Code `launch.json`, and in **VM options** in an IntelliJ run configuration; anything after the jar name is a program argument.
> - **The Maven Wrapper (`./mvnw`) builds the project with the Maven version it expects**, so nobody has to install Maven, and `./mvnw -B package` runs the tests and writes `target/pitwall.jar`.
> - **PitWall's tests check results, not speed**: `RaceResultTest` and `StrategyEngineTest` hold the numbers the original code produced, so they catch any "optimisation" that changes an answer.
> - **The same code runs at different speeds in the terminal, VS Code and IntelliJ**, so compare timings taken the same way, and trust the checksum to be identical everywhere.
> - **IntelliJ needs its project SDK set to JDK 25** in Project Structure; with an older SDK the build fails with "Cannot compile module 'pitwall' configured for JVM target 25".

```quiz
? In VS Code, you want the race session to run with a 512 MB heap. Where does `-Xmx512m` go?
+ In `"vmArgs"` in that configuration in `.vscode/launch.json`
- In `"args"`, next to `race`
- In `.vscode/settings.json`, under `java.jdt.ls.vmargs`
> `vmArgs` is passed to the JVM that runs PitWall. `args` goes to `main`. `java.jdt.ls.vmargs` configures the Java language server that powers the editor, not your program.

? You run `java -jar target/pitwall.jar -Xmx512m race`. What happens to `-Xmx512m`?
- The JVM applies it, because JVM flags can go anywhere on the line
- `java` refuses to start because the flag is in the wrong place
+ The JVM never sees it: everything after the jar's name is passed to PitWall's `main` as an argument
> The `java` launcher reads its own options up to `-jar <file>`; the rest belongs to the program. PitWall then tries to treat `-Xmx512m` as a session name.

? IntelliJ's build fails with "Cannot compile module 'pitwall' configured for JVM target 25". What's the fix?
+ Set the project SDK to a JDK 25 in Project Structure
- Lower the `maven.compiler.release` in `pom.xml` to the JDK IntelliJ found
- Delete the `.idea` folder and let IntelliJ build with Maven instead
> The code uses Java 25 and targets it, so the compiler must be JDK 25 or newer. Lowering the release would break the code, not fix the setup.

? Why are `lap2.jfr` and `*.hprof` files listed in `.gitignore`?
+ They're outputs of runs, often large, and differ on every machine, so they don't belong in the repository
- Git can't store binary files
- JFR recordings contain the source code, so committing them would duplicate it
> Recordings and heap dumps are run artefacts: big, machine-specific and easy to recreate. Git can store binaries, but it's the wrong place for them.
```
