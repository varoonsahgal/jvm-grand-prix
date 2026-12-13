package dev.grandprix;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Stage 1: turn every radio line into a sample. */
final class Ingest {

    static List<TelemetrySample> lastSamples;

    static long run(List<String> radio) {
        var samples = new ArrayList<TelemetrySample>();
        long sum = 0;
        for (String line : radio) {
            if (!line.matches("car=\\d+;lap=\\d+;sector=[123];t=\\d+;.*")) continue;
            Map<String, String> f = new HashMap<>();
            for (String pair : line.split(";")) {
                String[] kv = pair.split("=");
                f.put(kv[0], kv[1]);
            }
            String[] tyres = f.get("tyres").split("/");
            var s = new TelemetrySample(Integer.parseInt(f.get("car")), Integer.parseInt(f.get("lap")),
                    Integer.parseInt(f.get("sector")), Long.parseLong(f.get("t")), Double.parseDouble(f.get("speed")),
                    Integer.parseInt(f.get("rpm")), Double.parseDouble(f.get("throttle")), Double.parseDouble(f.get("brake")),
                    Double.parseDouble(tyres[0]), Double.parseDouble(tyres[1]), Double.parseDouble(tyres[2]), Double.parseDouble(tyres[3]));
            samples.add(s);
            sum += s.rpm();
        }
        lastSamples = samples;
        return sum;
    }
}
