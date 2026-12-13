package dev.grandprix;

import java.util.ArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Stage 5: radio-check every sensor. Each check waits 10 ms, so give every check its own virtual thread. */
final class TeamRadio {

    static long run(int checks) throws Exception {
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var answers = new ArrayList<Future<Integer>>(checks);
            for (int i = 0; i < checks; i++) {
                final int sensor = i;
                answers.add(pool.submit(() -> {
                    Thread.sleep(10);
                    return sensor % 13 == 0 ? 0 : 1;
                }));
            }
            long ok = 0;
            for (var a : answers) ok += a.get();
            return ok;
        }
    }
}
