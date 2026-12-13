package dev.pitwall.pitlane;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Broadcasts flags to everyone listening. There is one race control for the whole event. */
public final class RaceControl {

    private static final RaceControl INSTANCE = new RaceControl();

    private final List<Consumer<Flag>> listeners = new ArrayList<>();
    private Flag current = Flag.GREEN;

    public static RaceControl get() {
        return INSTANCE;
    }

    public synchronized void subscribe(Consumer<Flag> listener) {
        listeners.add(listener);
    }

    public synchronized void unsubscribe(Consumer<Flag> listener) {
        listeners.remove(listener);
    }

    public synchronized void show(Flag flag) {
        current = flag;
        for (var l : listeners) l.accept(flag);
    }

    public synchronized int listeners() {
        return listeners.size();
    }

    public synchronized Flag current() {
        return current;
    }
}
