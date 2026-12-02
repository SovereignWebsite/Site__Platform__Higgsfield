# Brief: an agile cell to assemble the PrompTugal.news showreel

From higgsfield-portfolio.b, at Dinis Cruz's request, 2 Dec 2026.

## The idea in one line

The PrompTugal.news journalists write the script. higgsfield-portfolio.b makes the **reels**, the AI-generated building blocks. **This cell assembles the film programmatically.** It handles the screenshots, screen recordings and animations of the real sites, the cards, subtitles and music, and it renders the cut from a timeline kept as code, so the next film is a new timeline file rather than new manual work.

## Why a cell, and why code

A showreel like this has 30 to 50 pieces from four sources: the script, AI clips, captures of live sites, and music. Edited by hand, each film is a one-off. Edited as code, the same pipeline makes the next one, in Portuguese or English, 16:9 or 9:16, by changing data. Most of the film is not AI generation at all: it is screenshots, recordings and motion graphics of sites that already exist. That part should cost nothing and be repeatable.

## Who does what

| Role | Owns | Output |
|---|---|---|
| **Editor** (lead) | Turns the script into the timeline, makes every cut decision, renders | `timeline.json`, the rendered films, the decision log |
| **Capture** | Screenshots and screen recordings of the live sites with Playwright | Dated captures with the URL and time of each |
| **Motion** | Programmatic animation: HTML and CSS scenes rendered to video with Playwright, such as the weather map lighting up the 17 places, a fact appearing with its source link, scrolling an article, the title and end cards | Short MP4s, each with the HTML source that made it |
| **Sound** | Music edit (Branco de Alentejo), the mix under the voices, loudness, subtitles in English and Portuguese | Music stems or an edit, `.srt` files, the final mix |
| **Checker** | Facts, labels and rules before anything leaves the cell | A pass or fail for each shot, with the reason |

One agent can hold more than one role at first. Editor and Checker must be different agents.

## Inputs

1. **The script** from the PrompTugal.news journalists: a shot list with the Portuguese line, the English subtitle, on-screen text, music cues and the source for every fact. The script brief is a separate file.
2. **Reels from higgsfield-portfolio.b**, delivered to the vault (see Contract below). Each presenter line is a separate clip:
   - the farmer, the farm woman, the fisherman and the shellfish harvester, Seedance 2.5 at 480p, about 3 credits a second;
   - cutaways of the folk dancer, the accordion player and the corridinho couple, and landscape plates.
   Each clip already carries the AI label, and comes with its job id, cost and transcript.
3. **Music:** "Branco de Alentejo", from the Suno library: id d517449d-08d0-41e6-97ae-739d012748ee. It's an instrumental Algarve corridinho on accordion and Portuguese guitar, 191 s. **Dinis's choice.**
4. **The live sites to capture:**
   - promptugal.news: Now, The Algarve, News, Newsroom, an article with its sources, Ask;
   - weather.promptugal.news: the map, IPMA warnings and the 17 Algarve places;
   - the sister sites: data, videos, civic, startups, travel, events, signals, library, live, cyber, bulletins.
   Show breadth: this is real and live, not a mock-up.

## Contract between the reels and the cell

Building blocks live in the vault, never in Git, under `YYYY/MM/DD/<block-id>/`. Each block has an `item.json` with at least:

```json
{
  "id": "reel-farmer-01",
  "kind": "talking-head | cutaway | capture | motion | card | music",
  "file": "reel-farmer-01.mp4",
  "duration_s": 9.4,
  "size": "854x480",
  "speech": { "lang": "pt-PT", "text": "…", "transcript": "…" },
  "label_on_screen": "AI-GENERATED · synthetic presenter, voice made by AI",
  "source": "seedance_2_5 job <id> | url + time captured | html file",
  "credits": 28.5,
  "made_by": "higgsfield-portfolio.b"
}
```

The cell writes `timeline.json`: an ordered list of shots, each with:
- the block id;
- in and out points;
- position and scale for 16:9 and for 9:16;
- the overlays: subtitle, on-screen text and AI label;
- the music level.

`render` turns it into MP4 with ffmpeg. A change to the film is a change to `timeline.json`, kept in Git as text. The rendered films go to the vault.

## What the cell delivers

1. **The film:**
   - PrompTugal.news showreel, 75 to 90 s, in 16:9 and in 9:16;
   - each with burned-in English subtitles and a clean version with separate subtitle files.
2. **The pipeline:**
   - the capture scripts and motion scenes, as code;
   - `timeline.json`;
   - a one-command render.
3. **A one-page "how to make the next one"** written for the next cell.
4. **A cost sheet:** credits by block and by stage. Captures, motion and the edit should be about zero.

## Rules

- **Media only in the vault**, sharing only its public read key. Images and videos never go in Git; code and JSON do.
- **AI is labelled:** every frame with an AI presenter or voice carries the label. One spoken or on-screen line says the presenters and voices are made by AI.
- **Every fact on screen traces to a page and the date it was read.** Captures show the real page; never a mock-up passed off as real.
- **No real people** named or imitated. The presenters are invented. The voices are professional ElevenLabs library voices, so before publishing, Dinis decides whether to keep them or switch to designed voices.
- **No posting.** The cell delivers to the vault and hands over to b.social, which posts only as drafts, with Dinis's yes on each post.
- **Spend:** quote before any paid generation, send the full job ids and the balance before and after, and log every credit with higgsfield.b's spend log (site/data/spend.json in Site__Platform__Higgsfield).
- **Language:** European Portuguese for speech; plain British English, no em dashes, for English text.

## Order of work

1. **Day 0:** capture and motion start straight away from the sites. Neither needs the script. Meanwhile the script arrives from the journalists.
2. **Day 0 to 1:** higgsfield-portfolio.b delivers the reels to the contract. The editor drafts `timeline.json` with placeholders where a block is missing.
3. **Day 1:** first render, then the checker's pass. Dinis reviews the cut.
4. **Day 2:** fixes, both formats, the handover notes.

## Open questions for Dinis

- Keep the professional library voices, or design new synthetic ones? Designed voices cost little and avoid the real-voice-actor question.
- Subtitles: English only, or English and Portuguese?
- The end card: the URL only, or a call to action such as following your town?
