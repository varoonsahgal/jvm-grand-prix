package dev.pitwall.telemetry;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class TelemetryParserTest {

    private final TelemetryParser parser = new TelemetryParser();

    @Test
    void parsesEveryField() {
        var s = parser.parse("car=44;lap=12;sector=2;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=98.1/98.8/100.2/99.5");
        assertEquals(new TelemetrySample(44, 12, 2, 123_456_789L, 301.4, 12_014, 0.94, 0.0, 98.1, 98.8, 100.2, 99.5), s);
    }

    @Test
    void roundTripsTheFeedFormat() {
        var sample = new TelemetrySample(7, 3, 1, 42L, 250.0, 11_500, 0.78, 0.0, 90.0, 90.7, 92.1, 91.4);
        assertEquals(sample, parser.parse(TelemetryFeed.format(sample, new StringBuilder())));
    }

    @Test
    void rejectsLinesThatAreNotTelemetry() {
        assertThrows(IllegalArgumentException.class, () -> parser.parse("radio check: box box"));
    }

    @Test
    void rejectsAMissingField() {
        assertThrows(IllegalArgumentException.class,
                () -> parser.parse("car=44;lap=12;t=123456789;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=1/2/3/4"));
    }

    @Test
    void rejectsAnImpossibleSector() {
        assertThrows(IllegalArgumentException.class,
                () -> parser.parse("car=44;lap=12;sector=7;t=1;speed=301.4;rpm=12014;throttle=0.94;brake=0.0;tyres=1/2/3/4"));
    }
}
