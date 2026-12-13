package dev.pitwall.util;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** A tiny command-line parser: {@code --name value}, {@code --flag} and positional words. */
public final class Args {
    private final Map<String, String> options = new HashMap<>();
    private final List<String> words = new ArrayList<>();

    public static Args parse(String[] argv, int from) {
        var args = new Args();
        for (int i = from; i < argv.length; i++) {
            var a = argv[i];
            if (a.startsWith("--")) {
                var name = a.substring(2);
                if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
                    args.options.put(name, argv[++i]);
                } else {
                    args.options.put(name, "true");
                }
            } else {
                args.words.add(a);
            }
        }
        return args;
    }

    public int intOpt(String name, int fallback) {
        var v = options.get(name);
        return v == null ? fallback : Integer.parseInt(v.replace("_", ""));
    }

    public long longOpt(String name, long fallback) {
        var v = options.get(name);
        return v == null ? fallback : Long.parseLong(v.replace("_", ""));
    }

    public boolean flag(String name) {
        return Boolean.parseBoolean(options.getOrDefault(name, "false"));
    }

    public String word(int index, String fallback) {
        return index < words.size() ? words.get(index) : fallback;
    }
}
