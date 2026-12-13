package dev.pitwall.crew;

import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;

/** Lap 8 · The Pit Crew: five scenarios about threads. */
public final class PitCrew {

    public static void run(Args args) throws Exception {
        String scenario = args.word(0, "help");
        Banner.session("crew " + scenario);
        switch (scenario) {
            case "spike" -> CpuSpike.run(args);
            case "deadlock" -> WheelGunDeadlock.run(args);
            case "radio" -> TeamRadio.run(args);
            case "pinning" -> Pinning.run(args);
            case "contention" -> Contention.run(args);
            default -> System.out.println("Scenarios: spike | deadlock | radio [--platform] | pinning | contention");
        }
    }
}
