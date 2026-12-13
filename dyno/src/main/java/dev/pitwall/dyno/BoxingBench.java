package dev.pitwall.dyno;

import org.openjdk.jmh.annotations.*;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Lap 3 · Boxing on the dyno. Summing a stint of 60 lap times, three ways. Run it with the GC profiler to see
 * the allocation too:
 *
 *   java -jar target/benchmarks.jar BoxingBench -prof gc
 */
@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.NANOSECONDS)
@Warmup(iterations = 3, time = 1)
@Measurement(iterations = 5, time = 1)
@Fork(1)
@State(Scope.Thread)
public class BoxingBench {

    @Param({"60"})
    int laps;

    double[] times;

    @Setup
    public void setUp() {
        times = new double[laps];
        for (int i = 0; i < laps; i++) times[i] = 90.0 + i * 0.05;
    }

    @Benchmark
    public double listOfDouble() {
        List<Double> stint = new ArrayList<>();
        for (double t : times) stint.add(t);          // autoboxing: one Double per lap
        double sum = 0;
        for (Double t : stint) sum += t;              // unboxing
        return sum;
    }

    @Benchmark
    public double stream() {
        List<Double> stint = new ArrayList<>();
        for (double t : times) stint.add(t);
        return stint.stream().mapToDouble(Double::doubleValue).sum();
    }

    @Benchmark
    public double primitiveArray() {
        double sum = 0;
        for (double t : times) sum += t;
        return sum;
    }
}
