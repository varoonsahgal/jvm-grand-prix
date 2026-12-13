package dev.pitwall.api;

import dev.pitwall.timing.LapTime;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.stream.IntStream;

@RestController
@RequestMapping("/api")
public class TimingController {

    public record Position(int position, int car, int laps, String raceTime, String bestLap, double vmax) {
    }

    private final LiveTiming timing;

    public TimingController(LiveTiming timing) {
        this.timing = timing;
    }

    @GetMapping("/standings")
    public List<Position> standings(@RequestParam(defaultValue = "20") int laps) {
        var entries = timing.standingsAfter(Math.clamp(laps, 1, 70));
        return IntStream.range(0, entries.size()).mapToObj(i -> {
            var e = entries.get(i);
            return new Position(i + 1, e.car(), e.laps(), LapTime.format(e.totalNanos()), LapTime.format(e.bestLapNanos()), e.vmax());
        }).toList();
    }

    @GetMapping("/cars/{car}")
    public ResponseEntity<Position> car(@PathVariable int car, @RequestParam(defaultValue = "20") int laps) {
        return standings(laps).stream().filter(p -> p.car() == car).findFirst()
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }
}
