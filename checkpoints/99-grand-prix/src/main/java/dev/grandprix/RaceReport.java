package dev.grandprix;

import java.util.List;
import java.util.Locale;

/** Stage 6: the official race report, one line per car, per lap, per mini-sector. Built once, in one buffer. */
final class RaceReport {

    static long run(List<LiveTiming.Standing> standings) {
        var report = new StringBuilder(1 << 20);
        for (var s : standings) {
            String vmax = String.format(Locale.ROOT, "%.1f", s.vmax());
            for (int lap = 1; lap <= s.laps(); lap++) {
                for (int mini = 1; mini <= 25; mini++) {
                    report.append("Car ").append(s.car()).append(" lap ").append(lap).append(" mini-sector ").append(mini)
                          .append(" · vmax ").append(vmax).append('\n');
                }
            }
        }
        String text = report.toString();
        return text.length() * 31L + text.hashCode();
    }
}
