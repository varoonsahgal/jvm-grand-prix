package dev.pitwall.garage;

/** A tiny object: which car, and how many milliseconds it took through a sector. */
public record SectorSplit(int car, int millis) {
}
