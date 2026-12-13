package dev.pitwall;

import dev.pitwall.crew.PitCrew;
import dev.pitwall.endurance.Endurance;
import dev.pitwall.garage.Garage;
import dev.pitwall.garage.LapReplay;
import dev.pitwall.jit.Warmup;
import dev.pitwall.pitlane.PitLane;
import dev.pitwall.strategy.StrategyRun;
import dev.pitwall.timing.RaceRun;
import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;

/**
 * PitWall: race telemetry for Team HotSpot.
 *
 * <pre>
 *   java [jvm flags] -jar target/pitwall.jar &lt;session&gt; [options]
 * </pre>
 *
 * Every session is one lap of the course. Each prints the JVM it runs on (version, GC, max heap, pid) first,
 * so you can always tell which flags were really in effect.
 */
public final class Main {

    public static void main(String[] argv) throws Exception {
        if (argv.length == 0 || argv[0].equals("help") || argv[0].equals("--help")) {
            usage();
            return;
        }
        var session = argv[0];
        var args = Args.parse(argv, 1);
        switch (session) {
            case "garage" -> Garage.run(args);
            case "replay" -> LapReplay.run(args);
            case "race" -> RaceRun.run(args);
            case "endurance" -> Endurance.run(args);
            case "pitlane" -> PitLane.run(args);
            case "strategy" -> StrategyRun.run(args);
            case "warmup" -> Warmup.run(args);
            case "crew" -> PitCrew.run(args);
            default -> {
                System.err.println("Unknown session: " + session);
                usage();
                System.exit(2);
            }
        }
    }

    private static void usage() {
        Banner.logo();
        System.out.println("""
            Usage: java [jvm flags] -jar target/pitwall.jar <session> [options]

            Day 1 · Free Practice
              garage     [--crew 200] [--virtual] [--offheap 0]          Lap 1: what's in the engine bay
              replay     [--depth 1000000]                               Lap 1: replay a lap recursively (stack depth)
              race       [--laps 60] [--cars 20]                         Lap 2: parse telemetry and build the leaderboard

            Day 2 · Qualifying
              endurance  [--samples 40000000] [--window 5000000]          Lap 4: a long stint for comparing collectors
              pitlane    [--rate 50] [--seconds 0]                       Lap 5: the pit-lane service (it runs until stopped)
              strategy   [--sims 40000]                                  Lap 6: Monte Carlo tyre strategy
              warmup     [--batches 30] [--switch-at 0]                  Lap 7: watch the JIT warm the engine up

            Day 3 · Race Day
              crew spike | deadlock | radio [--virtual] | pinning | contention    Lap 8: the pit crew
            """);
    }
}
