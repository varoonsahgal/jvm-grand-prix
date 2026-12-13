package dev.pitwall.jit;

/** How much grip a tyre has left after a number of laps at a given temperature. */
public interface TyreModel {
    double grip(int age, double tempC);
}
