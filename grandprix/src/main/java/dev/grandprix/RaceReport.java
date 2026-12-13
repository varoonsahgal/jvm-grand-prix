package dev.grandprix;

import java.util.List;
import java.util.Locale;

/** Stage 6: the official race report, one line per car, per lap, per mini-sector. */
final class RaceReport {

    static long run(List<LiveTiming.Standing> standings) {
        String report = "";
        for (var s : standings) {
            for (int lap = 1; lap <= s.laps(); lap++) {
                for (int mini = 1; mini <= 25; mini++) {
                    report += "Car " + s.car() + " lap " + lap + " mini-sector " + mini + " · vmax " + String.format(Locale.ROOT, "%.1f", s.vmax()) + "\n";
                }
            }
        }
        return report.length() * 31L + report.hashCode();
    }
}
