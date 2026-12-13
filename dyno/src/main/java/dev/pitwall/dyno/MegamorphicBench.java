package dev.pitwall.dyno;

import org.openjdk.jmh.annotations.*;

import java.util.concurrent.TimeUnit;

/**
 * Lap 7 · Hot Laps. The same call site, {@code model.grip(...)}, sees one, two, three or four different classes.
 * How does that change what the JIT can do?
 *
 *   java -jar target/benchmarks.jar MegamorphicBench
 */
@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.NANOSECONDS)
@Warmup(iterations = 3, time = 1)
@Measurement(iterations = 5, time = 1)
@Fork(1)
@State(Scope.Thread)
public class MegamorphicBench {

    interface TyreModel { double grip(int age); }
    static final class Soft implements TyreModel { public double grip(int age) { return 1.10 - age * 0.012; } }
    static final class Medium implements TyreModel { public double grip(int age) { return 1.05 - age * 0.008; } }
    static final class Hard implements TyreModel { public double grip(int age) { return 1.00 - age * 0.004; } }
    static final class Wet implements TyreModel { public double grip(int age) { return 0.85 - age * 0.005; } }

    @Param({"1", "2", "3", "4"})
    int types;

    TyreModel[] grid = new TyreModel[1024];

    @Setup
    public void setUp() {
        TyreModel[] all = {new Soft(), new Medium(), new Hard(), new Wet()};
        for (int i = 0; i < grid.length; i++) grid[i] = all[i % types];
    }

    @Benchmark
    @OperationsPerInvocation(1024)
    public double callSite() {
        double total = 0;
        for (int i = 0; i < grid.length; i++) total += grid[i].grip(i & 31);
        return total;
    }
}
