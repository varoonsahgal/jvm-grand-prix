package dev.pitwall.telemetry;

/**
 * Turns one radio line into a {@link TelemetrySample}:
 * <pre>car=44;lap=12;sector=2;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=98.1/98.8/100.2/99.5</pre>
 *
 * The fields always arrive in the same order, so we walk the line once, left to right: no regex, no split,
 * no map, and integers are parsed straight out of the line without a substring.
 */
public final class TelemetryParser {

    public TelemetrySample parse(String line) {
        var c = new Cursor(line);
        int car = c.intField("car=");
        int lap = c.intField(";lap=");
        int sector = c.intField(";sector=");
        long t = c.longField(";t=");
        double speed = c.doubleField(";speed=");
        int rpm = c.intField(";rpm=");
        double throttle = c.doubleField(";throttle=");
        double brake = c.doubleField(";brake=");
        double fl = c.doubleField(";tyres=");
        double fr = c.doubleField("/");
        double rl = c.doubleField("/");
        double rr = c.doubleField("/");
        if (sector < 1 || sector > 3) throw new IllegalArgumentException("Not a telemetry line: " + line);
        return new TelemetrySample(car, lap, sector, t, speed, rpm, throttle, brake, fl, fr, rl, rr);
    }

    /** Reads "name=value" fields from left to right. */
    private static final class Cursor {
        private final String line;
        private int pos;

        Cursor(String line) {
            this.line = line;
        }

        private int valueEnd(String prefix) {
            if (!line.startsWith(prefix, pos)) throw new IllegalArgumentException("Not a telemetry line: " + line);
            pos += prefix.length();
            int end = pos;
            while (end < line.length() && line.charAt(end) != ';' && line.charAt(end) != '/') end++;
            if (end == pos) throw new IllegalArgumentException("Not a telemetry line: " + line);
            return end;
        }

        int intField(String prefix) {
            int end = valueEnd(prefix);
            int v = Integer.parseInt(line, pos, end, 10);
            pos = end;
            return v;
        }

        long longField(String prefix) {
            int end = valueEnd(prefix);
            long v = Long.parseLong(line, pos, end, 10);
            pos = end;
            return v;
        }

        double doubleField(String prefix) {
            int end = valueEnd(prefix);
            double v = Double.parseDouble(line.substring(pos, end));
            pos = end;
            return v;
        }
    }
}
