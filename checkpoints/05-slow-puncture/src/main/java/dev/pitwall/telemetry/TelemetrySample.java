package dev.pitwall.telemetry;

/**
 * One reading from a car: where it is, how fast it's going and how hot its tyres are.
 * {@code t} is nanoseconds since the start of the session.
 */
public record TelemetrySample(
        int car, int lap, int sector, long t,
        double speed, int rpm, double throttle, double brake,
        double tyreFL, double tyreFR, double tyreRL, double tyreRR) {
}
