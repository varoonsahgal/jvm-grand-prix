package dev.grandprix;

import java.util.ArrayList;
import java.util.List;

/** Stage 1: turn every radio line into a sample. One left-to-right pass per line: no regex, no split, no map. */
final class Ingest {

    static List<TelemetrySample> lastSamples;

    static long run(List<String> radio) {
        var samples = new ArrayList<TelemetrySample>(radio.size());
        long sum = 0;
        for (String line : radio) {
            var s = parse(line);
            if (s == null) continue;
            samples.add(s);
            sum += s.rpm();
        }
        lastSamples = samples;
        return sum;
    }

    /** Parses one line, or returns null for a line the original regex would have skipped. */
    static TelemetrySample parse(String line) {
        var in = new Cursor(line);
        try {
            int car = (int) in.number("car=");
            int lap = (int) in.number(";lap=");
            int sector = (int) in.number(";sector=");
            if (sector < 1 || sector > 3) return null;
            long t = in.number(";t=");
            double speed = in.decimal(";speed=");
            int rpm = (int) in.number(";rpm=");
            double throttle = in.decimal(";throttle=");
            double brake = in.decimal(";brake=");
            double fl = in.decimal(";tyres="), fr = in.decimal("/"), rl = in.decimal("/"), rr = in.decimal("/");
            return new TelemetrySample(car, lap, sector, t, speed, rpm, throttle, brake, fl, fr, rl, rr);
        } catch (IllegalArgumentException e) {   // NumberFormatException is one too
            return null;
        }
    }

    /** Reads "prefix=value" fields from left to right. It never leaves parse(), so the JIT can keep it off the heap. */
    private static final class Cursor {
        private final String line;
        private int pos;

        Cursor(String line) {
            this.line = line;
        }

        private int end(String prefix) {
            if (!line.startsWith(prefix, pos)) throw new IllegalArgumentException(line);
            pos += prefix.length();
            int end = pos;
            while (end < line.length() && line.charAt(end) != ';' && line.charAt(end) != '/') end++;
            return end;
        }

        long number(String prefix) {
            int end = end(prefix);
            long v = Long.parseLong(line, pos, end, 10);
            pos = end;
            return v;
        }

        double decimal(String prefix) {
            int end = end(prefix);
            double v = Double.parseDouble(line.substring(pos, end));
            pos = end;
            return v;
        }
    }
}
