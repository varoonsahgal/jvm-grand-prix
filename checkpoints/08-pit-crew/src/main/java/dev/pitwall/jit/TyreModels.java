package dev.pitwall.jit;

/** The tyre models the engineers use. Soft and Hard are used all weekend; the others only when it rains. */
public final class TyreModels {

    public static final class Soft implements TyreModel {
        public double grip(int age, double tempC) {
            return 1.10 - age * 0.012 - Math.abs(tempC - 100) * 0.002;
        }
    }

    public static final class Hard implements TyreModel {
        public double grip(int age, double tempC) {
            return 1.00 - age * 0.004 - Math.abs(tempC - 110) * 0.001;
        }
    }

    public static final class Intermediate implements TyreModel {
        public double grip(int age, double tempC) {
            return 0.92 - age * 0.006 - Math.abs(tempC - 80) * 0.0015;
        }
    }

    public static final class Wet implements TyreModel {
        public double grip(int age, double tempC) {
            return 0.85 - age * 0.005 - Math.abs(tempC - 65) * 0.0012;
        }
    }

    private TyreModels() {
    }
}
