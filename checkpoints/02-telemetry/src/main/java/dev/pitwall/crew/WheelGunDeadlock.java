package dev.pitwall.crew;

import dev.pitwall.util.Args;

/**
 * A pit stop needs the front jack and the wheel gun. The front crew picks up the jack first; the rear crew
 * grabs the wheel gun first. What could possibly go wrong?
 */
final class WheelGunDeadlock {

    static final Object JACK = new Object();
    static final Object WHEEL_GUN = new Object();
    static int stops;

    static void run(Args args) throws Exception {
        var front = Thread.ofPlatform().name("front-crew").start(() -> {
            for (int i = 0; i < 1_000_000; i++) {
                synchronized (JACK) {
                    synchronized (WHEEL_GUN) {
                        stops++;
                    }
                }
            }
        });
        var rear = Thread.ofPlatform().name("rear-crew").start(() -> {
            for (int i = 0; i < 1_000_000; i++) {
                synchronized (WHEEL_GUN) {
                    synchronized (JACK) {
                        stops++;
                    }
                }
            }
        });
        System.out.printf("🔧 Pit stops in progress (pid %d)...%n", ProcessHandle.current().pid());
        front.join();
        rear.join();
        System.out.printf("✅ %,d pit stops done%n", stops);
    }
}
