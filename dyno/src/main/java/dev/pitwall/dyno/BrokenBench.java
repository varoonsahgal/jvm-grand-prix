package dev.pitwall.dyno;

import org.openjdk.jmh.annotations.*;
import org.openjdk.jmh.infra.Blackhole;

import java.util.concurrent.TimeUnit;

/**
 * Lap 3 · Lies on the dyno. Four benchmarks of the same tyre-wear formula. Two of them are lying to you.
 *
 *   java -jar target/benchmarks.jar BrokenBench
 */
@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.NANOSECONDS)
@Warmup(iterations = 3, time = 1)
@Measurement(iterations = 5, time = 1)
@Fork(1)
@State(Scope.Thread)
public class BrokenBench {

    double age = 17;
    double temp = 104.5;

    static double wear(double age, double temp) {
        return Math.sqrt(age) * Math.sqrt(temp) / (1 + age * temp) * Math.sqrt(Math.abs(temp - 100));
    }

    /** The result is thrown away... */
    @Benchmark
    public void deadCode() {
        wear(age, temp);
    }

    /** The inputs never change, and they're constants the JIT can see. */
    @Benchmark
    public double constantFolded() {
        return wear(17, 104.5);
    }

    /** Return the result: JMH consumes it for you. */
    @Benchmark
    public double returned() {
        return wear(age, temp);
    }

    /** Or sink it into a Blackhole yourself (handy when you have more than one result). */
    @Benchmark
    public void blackhole(Blackhole bh) {
        bh.consume(wear(age, temp));
    }
}
