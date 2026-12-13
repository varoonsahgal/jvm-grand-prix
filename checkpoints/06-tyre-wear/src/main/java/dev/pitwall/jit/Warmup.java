package dev.pitwall.jit;

import dev.pitwall.util.Args;
import dev.pitwall.util.Banner;

/**
 * Lap 7 · Hot Laps. Runs the same tyre calculation in batches and draws how long each batch took, so you can
 * watch the JIT compilers warm the code up. With {@code --switch-at N}, the rain arrives at batch N and two new
 * tyre models join the call site.
 */
public final class Warmup {

    public static void run(Args args) {
        Banner.session("warmup");
        int batches = args.intOpt("batches", 30);
        int switchAt = args.intOpt("switch-at", 0);
        int work = args.intOpt("work", 50_000);

        TyreModel[] dry = {new TyreModels.Soft(), new TyreModels.Hard()};
        TyreModel[] wet = {new TyreModels.Soft(), new TyreModels.Hard(), new TyreModels.Intermediate(), new TyreModels.Wet()};
        double sink = 0;
        double first = -1;
        for (int b = 1; b <= batches; b++) {
            boolean raining = switchAt > 0 && b >= switchAt;
            TyreModel[] models = raining ? wet : dry;
            long t0 = System.nanoTime();
            sink += stint(models, work);
            double ms = (System.nanoTime() - t0) / 1e6;
            if (first < 0) first = ms;
            int bar = (int) Math.max(1, Math.round(ms / first * 40));
            System.out.printf("lap %2d %s %7.2f ms  %s%n", b, raining ? "🌧" : "☀️", ms, "█".repeat(Math.min(60, bar)));
        }
        System.out.printf("🏁 grip checksum %.3f%n", sink);
    }

    /** The hot loop: every lap of a stint asks the tyre model for grip. */
    static double stint(TyreModel[] models, int laps) {
        double total = 0;
        for (int i = 0; i < laps; i++) {
            TyreModel m = models[i % models.length];
            total += m.grip(i % 40, 70 + i % 50);
        }
        return total;
    }
}
