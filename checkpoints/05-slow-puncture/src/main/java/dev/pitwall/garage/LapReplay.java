package dev.pitwall.garage;

import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;

/**
 * Lap 1 · Stack depth. Replays a lap one corner at a time, recursively, the way a junior engineer wrote it.
 * Every corner is one more stack frame, so a long enough lap overflows the thread's stack.
 */
public final class LapReplay {

    private static int deepest;

    public static void run(Args args) {
        Banner.session("replay");
        int corners = args.intOpt("depth", 1_000_000);
        deepest = 0;
        try {
            double grip = replay(0, corners, 1.0);
            System.out.printf("✅ Replayed all %,d corners (grip %.3f)%n", corners, grip);
        } catch (StackOverflowError e) {
            System.out.printf("💥 StackOverflowError after %,d corners%n", deepest);
        }
    }

    /** One frame per corner: a few locals, then the rest of the lap. */
    static double replay(int corner, int corners, double grip) {
        deepest = corner;
        if (corner == corners) return grip;
        double entrySpeed = 80 + corner % 200;
        double apex = entrySpeed * 0.62;
        double exit = apex * 1.35;
        return replay(corner + 1, corners, grip * 0.999_999 + (exit - entrySpeed) * 1e-9);
    }
}
