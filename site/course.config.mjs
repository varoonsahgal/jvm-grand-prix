// Site-wide settings for the JVM Grand Prix course site.
// The repository URL is detected automatically on GitHub Actions; set it here for local builds.
const repo = process.env.GITHUB_REPOSITORY || 'varoonsahgal/jvm-grand-prix';

export default {
  title: 'JVM Grand Prix',
  tagline: 'Measure. Tune. Go faster.',
  description:
    'A three-day, hands-on JVM performance course on JDK 25: memory, JFR and profiling, JMH, garbage collectors, ' +
    'memory leaks, allocation, the JIT, threads and virtual threads, startup with AOT caches, and containers, ' +
    'all on one deliberately slow race-telemetry app you make fast.',
  repoUrl: `https://github.com/${repo}`,
  branch: process.env.GITHUB_REF_NAME || 'main',
  // Public address of the deployed site (no trailing slash). Set by the Pages workflow; used for social-preview URLs.
  url: (process.env.SITE_URL || '').replace(/\/$/, ''),
  // Shown in the footer and on the home page.
  jdk: '25 LTS',
  // localStorage key prefix: keep it different from any other course site on the same github.io origin.
  storagePrefix: 'jgp-',

  // A race weekend: practice to learn the car, qualifying to find the lap time, then the race itself.
  // `roast` is the day's colour key (CSS class `roast-<key>`): the name is kept from the engine this site grew from.
  days: [
    {
      n: 1, roast: 'green', title: 'Free Practice', subtitle: 'Know your engine',
      blurb: 'Learn the car before you tune it: JVM memory regions, why RSS beats `-Xmx`, compact object headers, and how to measure with JFR, `jcmd`, async-profiler and JMH.',
    },
    {
      n: 2, roast: 'purple', title: 'Qualifying', subtitle: 'Memory, GC and the JIT',
      blurb: 'Find the lap time: pick a garbage collector with data, hunt a memory leak through a heap dump, kill allocation with a flame graph, and watch the JIT warm up.',
    },
    {
      n: 3, roast: 'red', title: 'Race Day', subtitle: 'Threads, startup and containers',
      blurb: 'Race conditions, literally: CPU spikes, deadlocks and virtual threads, millisecond startup with AOT caches, the JVM in a container, then the Grand Prix.',
    },
  ],

  // The first sentence of the home page's race calendar.
  menuIntro: 'Three days: free practice, qualifying, then race day.',

  kinds: {
    handout: { label: 'Briefing', icon: '📋' },
    lab: { label: 'Lap', icon: '🏎️' },
    howto: { label: 'Garage', icon: '🔧' },
  },

  // Driver ranks, earned with laps completed (`at` = laps needed; the last rank needs every lap).
  // assets/js/site.js keeps the same list for the toasts; test/ranks.test.mjs checks they match.
  ranks: [
    { at: 0, icon: '🎟️', name: 'Spectator', blurb: 'Grandstand seat, great view of the pit lane.' },
    { at: 1, icon: '🛞', name: 'Karting kid', blurb: "Helmet on. You've started the engine." },
    { at: 4, icon: '🔰', name: 'Rookie', blurb: 'You can read a heap histogram and an NMT report.' },
    { at: 8, icon: '🧪', name: 'Test driver', blurb: 'You measure first, with JFR, flame graphs and honest benchmarks.' },
    { at: 12, icon: '🟣', name: 'Pole sitter', blurb: 'Leaks, garbage and the JIT hold no secrets: purple sectors everywhere.' },
    { at: 16, icon: '🏆', name: 'Race winner', blurb: 'Threads, startup and containers tamed. Spray the champagne.' },
    { at: 'all', icon: '👑', name: 'World Champion', blurb: 'Every lap complete. The JVM drives the way you tell it to.' },
  ],

  // Pages in content/pages that appear in the top navigation, in order.
  nav: [
    { slug: 'setup', label: 'Garage Setup' },
    { slug: 'cheat-sheet', label: 'Pit Board' },
    { slug: 'takeaways', label: 'Debrief' },
    { slug: 'slides', label: 'Slides' },
    { slug: 'instructor', label: 'Race Engineer' },
  ],
};
