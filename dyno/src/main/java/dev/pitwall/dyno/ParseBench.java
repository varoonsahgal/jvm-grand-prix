package dev.pitwall.dyno;

import org.openjdk.jmh.annotations.*;

import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Lap 3 · The Dyno. Three ways to pull the speed out of one radio line. Predict the order before you run it.
 *
 *   java -jar target/benchmarks.jar ParseBench
 */
@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.NANOSECONDS)
@Warmup(iterations = 3, time = 1)
@Measurement(iterations = 5, time = 1)
@Fork(1)
@State(Scope.Thread)
public class ParseBench {

    static final Pattern SPEED = Pattern.compile(";speed=([0-9.]+);");

    String line = "car=44;lap=12;sector=2;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=98.1/98.8/100.2/99.5";

    /** What PitWall's parser did: split on ';', then on '='. */
    @Benchmark
    public double split() {
        for (String pair : line.split(";")) {
            String[] kv = pair.split("=");
            if (kv[0].equals("speed")) return Double.parseDouble(kv[1]);
        }
        return -1;
    }

    /** A regex compiled once and reused. */
    @Benchmark
    public double precompiledRegex() {
        var m = SPEED.matcher(line);
        return m.find() ? Double.parseDouble(m.group(1)) : -1;
    }

    /** A regex compiled on every call: what String.matches and String.replaceAll do. */
    @Benchmark
    public double regexEveryTime() {
        var m = Pattern.compile(";speed=([0-9.]+);").matcher(line);
        return m.find() ? Double.parseDouble(m.group(1)) : -1;
    }

    /** Find the field with indexOf and parse it in place. */
    @Benchmark
    public double indexOf() {
        int start = line.indexOf(";speed=") + 7;
        int end = line.indexOf(';', start);
        return Double.parseDouble(line.substring(start, end));
    }
}
