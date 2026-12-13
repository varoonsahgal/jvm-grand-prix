package dev.pitwall.telemetry;

import java.util.HashMap;
import java.util.Map;

/**
 * Turns one radio line into a {@link TelemetrySample}:
 * <pre>car=44;lap=12;sector=2;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=98.1/98.8/100.2/99.5</pre>
 */
public final class TelemetryParser {

    /** Rejects garbage before we try to parse it. */
    private static final String VALID_LINE = "car=\\d+;lap=\\d+;sector=[123];t=\\d+;.*";

    public TelemetrySample parse(String line) {
        if (!line.matches(VALID_LINE)) {
            throw new IllegalArgumentException("Not a telemetry line: " + line);
        }
        Map<String, String> fields = new HashMap<>();
        for (String pair : line.split(";")) {
            String[] kv = pair.split("=");
            fields.put(kv[0], kv[1]);
        }
        String[] tyres = fields.get("tyres").split("/");
        return new TelemetrySample(
                Integer.parseInt(fields.get("car")),
                Integer.parseInt(fields.get("lap")),
                Integer.parseInt(fields.get("sector")),
                Long.parseLong(fields.get("t")),
                Double.parseDouble(fields.get("speed")),
                Integer.parseInt(fields.get("rpm")),
                Double.parseDouble(fields.get("throttle")),
                Double.parseDouble(fields.get("brake")),
                Double.parseDouble(tyres[0]),
                Double.parseDouble(tyres[1]),
                Double.parseDouble(tyres[2]),
                Double.parseDouble(tyres[3]));
    }
}
