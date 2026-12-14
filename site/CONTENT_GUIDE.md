# Content Guide: Writing Lessons for the JVM Grand Prix

Every page of the course site is a Markdown file in `site/content/`. Edit a file, push, and the site rebuilds itself (see the root `README.md`). This guide lists the conventions the site understands and the voice the course is written in.

## Where things live

| What | Where |
|---|---|
| Lessons | `site/content/lessons/day<N>/<NN>-<slug>.md` (the slug is the filename without the number prefix) |
| Other pages (setup, Pit Board cheat sheet, takeaways, racing licence, slides, instructor guide) | `site/content/pages/<slug>.md`. A page can drop in a generated block with an HTML comment on its own line: `<!-- takeaway-counter -->`, `<!-- certificate -->`, `<!-- rank-ladder -->` or `<!-- slide-decks -->` |
| Slide decks, one per day | `site/content/slides/day-<N>.md` (see [Slides](#slides)) |
| Screenshots (generated from real runs) | `site/assets/img/screenshots/`, defined in `site/scripts/screenshots.mjs` and `site/scripts/shots/*.mjs` (regenerate with `cd site && node scripts/screenshots.mjs [name-prefix]`) |
| Social preview card | `site/assets/img/og-card.png` (regenerate with `node scripts/og-card.mjs`) |
| Diagrams (hand-made SVG) | `site/assets/img/diagrams/` |
| Day titles, day colours (`roast` keys, a name kept from the engine this site grew from), repo URL, driver ranks | `site/course.config.mjs` (the ranks are repeated in `site/assets/js/site.js` for the toasts; `test/ranks.test.mjs` fails if the two lists differ) |
| IntelliJ shortcut table | `site/shortcuts.mjs` |
| Each project folder's README (generated: never edit by hand) | `site/scripts/checkpoint-readmes.mjs` writes them from the lessons' front matter |

## Front matter

```yaml
---
title: "Lap 2 · Telemetry: Profile the Race and Fix the Hot Spots"   # full title (page heading)
short: Telemetry                           # short name for the sidebar and menu
number: "1.6"                              # day.position: controls the order
day: 1                                     # 1 Free Practice · 2 Qualifying · 3 Race Day
kind: lab                                  # handout | lab | howto
minutes: 60                                # rough time budget
summary: One sentence shown on cards and in link previews.
objectives:                                # shown in the "On today's menu" box
  - Record the race with JFR and find the hot methods
  - Rewrite the parser without a regex, and keep the checksum
start: starter                             # LABS ONLY: folder students start from (any project folder with a pom.xml)
solution: checkpoints/02-telemetry         # LABS ONLY, optional: reference solution (a diff is generated automatically)
---
```

The page heading, the objectives box, the lab setup box (start and reference-car folders, green test count), the "Read the setup sheet" diff and prev/next navigation are all generated. **Don't repeat them in the body.**

## Body conventions

### Callouts (GitHub alert syntax, so they render on GitHub too)

```markdown
> [!NOTE]
> Race Engineer's Note: background or context.

> [!TIP]
> Pit Wall Secret: a helpful shortcut or insight.

> [!IMPORTANT]
> Pit Board: something students must do or must not skip.

> [!WARNING]
> Yellow Flag: a common mistake and how to avoid it.

> [!CAUTION]
> Red Flag: stop here (wait for the instructor, don't proceed yet).
```

Don't write the label yourself ("Pit Wall Secret:"). The site adds the title. Just write the content.

### Hints, answers and Purple Sector challenges

Three callouts take a **title on the marker's own line**:

```markdown
> [!HINT] Which line compiles the regex?
> Folds away, labelled "Team radio". Students open it only when they want it.

> [!ANSWER]
> Folds away too, labelled "Reference lap". The title is optional.

> [!CHALLENGE] Lose the stream too
> A numbered "Purple Sector" card with a "Sector done" switch that counts toward the student's tally.
>
> > [!HINT] Read the error first
> > Nest hints and the answer inside the challenge with a second `>`.
>
> > [!ANSWER]
> > ```java
> > ...
> > ```
```

- **Hints inside lab steps:** add a `[!HINT]` where students really get stuck (the NOTES "gotchas" and the reviewers' findings say where). Its title is the question a stuck student would ask; its body nudges without giving the code away.
- **Every lab ends with a `## 🟣 Purple Sector challenges` section** (after "✅ Done when", replacing plain stretch goals) with **two or three challenges** that go clearly beyond the lab: combine ideas, handle an edge case the lab skipped, or write the test that would have caught a bug. Order them from hard to harder.
  - Each challenge says exactly what "done" looks like (a test that passes, an output, a status code).
  - Each has **two hints**, from a gentle nudge to nearly the answer, then one `[!ANSWER]` with the code.
  - **Every answer is real:** apply it to a scratch copy of the lab's solution checkpoint, run `./mvnw -q verify` (and the app, if it prints or serves something), and quote only real output. Never leave a challenge change in a checkpoint.
- **Handouts can end with one challenge** too (before the takeaways), as a thought puzzle with an `[!ANSWER]`.

### Key ideas

A **Key idea** is the one sentence a student should remember from a step, placed right where the idea lands. The title
is the punchline; the body (1 to 3 sentences) says why. Two to four per lesson. The Debrief at the end can repeat them.

```markdown
> [!KEY] Measure before you tune
> A flag changed without a baseline is a guess. Record the number first, change one thing, and record it again.
```

### Key takeaways ("Debrief")

Every lesson ends with exactly one takeaways block, placed **just before the quiz**:

```markdown
> [!TAKEAWAYS]
> - **Constructor injection makes dependencies visible**: a class's constructor lists everything it needs.
> - ...
```

- 4 to 6 bullets. Each one is a complete, standalone sentence a student could repeat to a colleague a month later.
- Lead with the idea in **bold**, then a short clause of why or how.
- No new information: every bullet must be taught somewhere above it.
- The build copies every block onto [The Takeaway Counter](page:takeaways), so each bullet must make sense out of context. Say "`TelemetryParser`" or "a `HashMap` key without `equals`", not "this class".
- `npm run check` fails on any lesson without one.

### Code blocks

Always give a language. Add a filename tab with `title="..."`:

````markdown
```java title="TeamRadio.java"
try (var pool = Executors.newVirtualThreadPerTaskExecutor()) { ... }
```
````

Languages you'll use: `java`, `xml` (pom), `yaml`, `properties`, `json`, `http`, `sql`, `html`, `console` (commands, with output), `text` (plain output), `diff` (before/after). For a `diff` of Java, nothing else is needed; for another language add `lang="yaml"` and so on.

Show commands and their output in one `console` block: `$ ./mvnw -q compile exec:java` followed by the output. Lines starting with `$ ` are commands (a trailing `\` continues one onto the next line); every other line is output and is shown plain. The Copy button copies only the commands, without the `$ `, so students can paste straight into a terminal. Every command must be one a student can paste; never quote output you didn't get from a real run.

### IntelliJ keyboard shortcuts

Write `{{key:run}}`. It renders as a key chip that follows the reader's Mac/Windows toggle. Names are in `site/shortcuts.mjs`, including:

`run`, `run-context`, `debug`, `stop`, `rerun-tests`, `navigate-test`, `go-to-class`, `go-to-file`, `go-to-declaration`, `go-to-implementation`, `find-usages`, `search-everywhere`, `find-action`, `run-anything`, `generate`, `show-intentions`, `complete`, `quick-doc`, `rename`, `extract-method`, `extract-variable`, `inline`, `reformat`, `optimize-imports`, `terminal`, `load-maven`, `settings`, `undo`, `local-history`

### IntelliJ menu paths

Write `{{menu:View > Tool Windows > Maven}}`. A path starting with `Settings` is shown as the right menu for the reader's OS (macOS: **IntelliJ IDEA › Settings…**, Windows/Linux: **File › Settings…**).

### Links

- To another lesson: `[Component Scanning](lesson:component-scanning)`
- To a page: `[setup](page:setup)`
- To code in this repository: `[TeamRadio.java](repo:checkpoints/99-grand-prix/src/main/java/dev/grandprix/TeamRadio.java)`. Folders end in `/`.
- Anchors work on all of these: `[the toolkit](page:setup#your-toolkit)`. A heading's anchor is its text in lower case with dashes.
- `npm run check` fails on any link to a lesson, page, repo path or anchor that doesn't exist.

### The repository's own address

Write `{{repo-url}}` (for example `https://github.com/varoonsahgal/jvm-grand-prix`) or `{{repo-name}}` (`jvm-grand-prix`) instead of hard-coding them, including inside code blocks.

### Images and screenshots

A paragraph that is only an image becomes a captioned figure. The quoted title is the caption:

```markdown
![The starter printing a receipt](/assets/img/screenshots/starter-receipt.png "The starter app's first receipt.")
```

Always start image paths with `/assets/...`. Only reference images that exist.

### Interactive checklists

Task-list items become checkboxes that remember their state (in the browser). Every lab ends with one:

```markdown
## ✅ Done when
- [ ] `./mvnw verify` is green with 25 tests
- [ ] `OrderService` has no `new` left in it
```

### Quizzes ("Pit Quiz")

````markdown
```quiz
? A service's dashboard shows "heap used" climbing from 200 MB to 1.8 GB and dropping back every few minutes. Is it leaking?
- Yes: it reaches 1.8 GB
+ Not from this: look at heap after GC, and if that's flat, it's garbage being collected
- Only a heap dump can tell
> A leak is heap after GC climbing from one collection to the next.
```
````

`?` starts a question (inline Markdown is fine), `+` marks the one correct option, `-` a wrong one, `>` the explanation shown after answering. The build fails if a question has no correct answer or more than one. Wrong answers must be plausible: a misconception a real developer might hold, never a joke option.


**Quick checks.** A quiz block with a single question renders as a **Quick check**: put one right after the action
that teaches it (one per lab step, or one per briefing section), with three options. It keeps no score and doesn't
count as the lesson's Pit Quiz, which still needs three or more questions at the end.

## Voice and style

- **Audience:** working Java developers who know the language (records, lambdas, collections, JUnit, a little concurrency) and have never had to tune a JVM, or have tuned one by copying flags. Be direct and concrete. No filler, no marketing.
- **Use the course's own code** for every example: PitWall (`starter/` and the checkpoints), the dyno, PitWall API and the Grand Prix.
- **Never invent output.** Only quote console output, test failures, error messages, JSON and numbers that you got from a real run. If you can't run it, don't quote it. Timings vary between runs: give ranges from several runs, run variants interleaved, and say so when a machine was busy.
- **Be precise about versions.** The course runs on JDK 25 LTS (Temurin 25.0.5.1), with JDK 27 for comparisons; PitWall API is Spring Boot 4.2. When a JDK release changed something (a default collector, a removed flag, a JEP), name the release and the JEP in one sentence.
- **Theme with a wink, not a wall.** One or two racing touches per lesson are plenty: an opening hook, a heading pun, a callout. The teaching always comes first, and a pun never replaces a precise technical word.
- **Open with a hook.** The first paragraph says what problem this lesson solves for the student, in their terms, before any definition.
- **Lead with the point.** Each section's first sentence states its conclusion; the rest supports it.
- **One idea per paragraph**, and paragraphs of at most 4 sentences.
- **Define a term the first time you use it**, and then use that exact term every time (RSS, committed, resident: pick and stick).
- Prefer numbered steps for labs, tables for comparisons, and a diagram or screenshot where a picture is faster than words.
- Keep each lab step small and verified: "run the tests" or "run the app and check the output" is a step.

## Slides

Each day has one slide deck: `site/content/slides/day-<N>.md`, served at `/slides/day-<N>/` and listed on the [Slide Decks page](content/pages/slides.md). Decks use the same Markdown as lessons (callouts, code blocks with titles, `lesson:`/`page:`/`repo:` links, `{{key:...}}` chips, images), and `node build.mjs --check` checks their links and images too.

```markdown
---
day: 1
title: "Free Practice: Know Your Engine"
summary: One sentence for the page's description.
---

<!-- .cover -->
# JVM <em>Grand Prix</em>

---

## A normal slide

- One idea per slide, three to five bullets
- Short lines: a slide is not a handout

???
Speaker notes: what to say, what to demo, the question to ask the room.
```

- A line that is exactly `---` starts the next slide (lines inside code fences don't count).
- `<!-- .layout -->` on a slide's first line picks its layout. Combine them: `<!-- .chalk .split -->`.
- `|||` on a line of its own starts the next column (two or three columns). A `##` heading at the top of the first column spans the whole slide.
- `???` on a line of its own starts the speaker notes. Press <kbd>N</kbd> or <kbd>P</kbd> while presenting to see them.

| Layout | Use it for |
|---|---|
| (none) | a heading and a few bullets, a short code block, a table or a callout |
| `.cover` | the first slide: `# Title` with an `<em>` word, a line or two under it |
| `.section` | the start of each lesson: a first line like `1.4 · Handout` (or `· Lab`), then `## Lesson title`, then one sentence |
| `.big` | one statement in large type; `*emphasis*` is coloured in the day's colour |
| `.center` | anything centred on the slide |
| `.chalk` | the pit wall's board: today's run sheet, an analogy, "remember this" |
| `.split`, `.thirds` | two or three columns (`|||`); `.thirds` puts each column on a card |
| `.code` | a slide that is mostly one code block (slightly larger code) |
| `.image` | one diagram or screenshot, as large as it fits: `## Heading` then `![alt](/assets/img/…)` |
| `.steps` | the slide's bullets appear one press at a time |
| `.quiz` | `## Question?`, then a list of options with exactly one ending in ` {correct}`, then an optional sentence of explanation. The answer and explanation appear on the next press |
| `.lab` | the lab's briefing ticket: `## Lab N.M · Title`, the `start` → `solution` folders in code, what students do, and **Done when** with the test count |
| `.takeaways` | the day's key takeaways, as a to-go list |
| `.break` | `## 🛞 Pit stop · 15 minutes`: shows a spinning tyre and counts down the minutes in the heading |
| `.end` | the last slide, styled like the cover |

**House rules for decks:**
- Every slide fits on its 1280 × 720 sheet: nothing may scroll or be cut off. In practice that is a heading plus at most about 6 short bullets, or a code block of at most about 14 lines of up to about 75 characters. The browser tests fail on any slide whose content overflows.
- Follow the day's lessons in order: a `.section` slide opens each lesson, a `.lab` slide briefs each lab (with the real test count from its solution checkpoint), and the deck ends with `.takeaways` and `.end`. Put breaks where the [Race Engineer's Guide](content/pages/instructor.md) schedules them.
- Everything on a slide must be true: quote code, output and numbers only from the lessons and the project folders.
- Reuse the lessons' diagrams and screenshots (`/assets/img/diagrams/…`, `/assets/img/screenshots/…`) for `.image` slides.
- Speaker notes on most content slides: what to say, which demo to run, the question to ask the room.
