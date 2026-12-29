# MistakeLoop — Turn Mistakes Into Mastery

> Students don't fail because they never saw the problem. They fail because the same mistake comes back.

MistakeLoop is an offline, browser-based mistake bank with spaced repetition. Every wrong answer gets logged with its **error cause**, then resurfaces on a **1 · 3 · 7 · 14-day** schedule. To clear a review you must re-answer from memory and **teach the idea back in your own words** (Feynman check). Get it right and the interval grows; get it wrong and it resets to tomorrow.

Built for **Cosmo Hacks** (College+ division) — theme: *Tech for Student & Community Life*.

## The problem

Most students keep a "错题本" (mistake notebook) or a folder of marked-up homework — and never look at it again. The notebook records *what* went wrong but not *why*, and nothing brings the problem back at the moment you're about to forget it. So the same concept gap, the same misread question, the same calculation slip costs marks again on the final.

MistakeLoop fixes the loop: **capture → diagnose the cause → scheduled recall → teach-back → mastery.**

## Features

- **Log a mistake in seconds** — subject, question, my wrong answer, correct answer, and a mandatory error-cause tag: *Concept gap / Calculation slip / Misread question / No method / Careless*.
- **Spaced-repetition queue** — new mistakes return after 1 day, then 3, 7, and 14 days as you recall them correctly. A wrong recall resets the item to level 0 (due tomorrow). Level 4 = mastered.
- **Review mode** — question first, answer from memory, then reveal your original mistake next to the correct answer.
- **Feynman gate** — grading buttons stay locked until you write a teach-back explanation in your own words (20+ characters). Recognition is not knowledge.
- **Insights, not just counts** — distribution bars by error cause and by subject, plus a plain-language "your #1 leak" summary.
- **Streak tracking** — consecutive active days, so the habit is visible.
- **Sample data** — one click loads 6 realistic mistakes (Calculus, Linear Algebra, C Programming, Intro to AI, College English) so anyone can try the full loop immediately.
- **Your data is yours** — everything lives in `localStorage`; JSON export/import for backup or moving devices. No account, no server, no tracking.
- **Fully offline** — zero external dependencies, no CDN. Open the file and it works. Responsive layout for phones.

## How to run

No build step, no install:

1. Download / clone this repository.
2. Open `index.html` in any modern browser. Done.

(Optional: `python3 -m http.server` in this folder and visit `http://localhost:8000`.)

## Tech

- Vanilla **HTML + CSS + JavaScript** — deliberately framework-free so the whole app is three readable files and works offline forever.
- Pure scheduling/stats logic is separated from DOM code in `app.js` and exported for Node unit tests.
- Persistence via `localStorage`; import/export via the File and Blob APIs.

## How the scheduling works

```
level 0 ──correct──▶ level 1 (due +3d) ──correct──▶ level 2 (due +7d)
        ──correct──▶ level 3 (due +14d) ──correct──▶ level 4 = MASTERED
any level ──wrong──▶ level 0 (due tomorrow)
new mistake ──▶ due tomorrow (+1d)
```

## AI use disclosure

AI assistance was used during development, as allowed by Cosmo Hacks rules:

- An AI assistant (Muse) helped write the initial code, UI copy, sample data, and documentation, and helped design the spaced-repetition and Feynman-gate mechanics.
- The author directed the product decisions (error-cause taxonomy, interval ladder, teach-back requirement), reviewed the code, and can explain how it works.
- No AI is used at runtime: the app makes no network calls and contains no model/API integration. All logic is deterministic local JavaScript.

## Prior work disclosure

The idea grew out of the author's earlier personal study aid — a CET-4 (College English Test) mistake-notebook page used for exam prep. That earlier page was inspiration only: **all code in this repository was written fresh for Cosmo Hacks**, and the error-cause taxonomy, spaced-repetition engine, review session, Feynman gate, stats, and import/export are new.

## Roadmap

- Photo capture of handwritten mistakes (OCR)
- Shared class mistake banks so a study group can see common leaks
- Exam countdown mode that compresses intervals before a test date
- Optional cloud sync across devices

## License

MIT © Hayato. See [LICENSE](LICENSE).
