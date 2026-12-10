# Polish passes

How the game is gone over for feel and ease of use, and what the going-over has taught. Read this before a pass; add to the lessons after one.

## A pass

1. **Look.** With `npm run dev` running: `npm run look -- shots/before desktop` (and `phone`, `upright`). It plays the first minutes and saves a picture of each moment a new player meets. Judge the pictures, not the source. After any change to the card, also `npm run cards -- shots/cards` (and again with `land ts`): every kind of card from a late save, at six sizes of screen, with what does not fit printed.
2. **Pick one thing.** The one that most gets in a new player's way in the first two minutes, the alphabet first. One finding, one change, one commit.
3. **Change it, and look again.** The same pictures after as before. Where the finding can be measured (a tap that lands, seconds to the first card, a contrast), measure it both times.
4. **Check.** `npm run build && npm run smoke`; `npm run bench` as well when the change draws anything in the scene. After any change to a spoken clip, read what `scripts/speak-letters.py` prints for it, 10 ms by 10 ms, and look at its spectrogram (`ffmpeg -i clip.mp3 -lavfi showspectrumpic out.png`).
5. **Commit**, in the words of what the player now gets. Then write down anything the pass got wrong.

Stop when two passes in a row find nothing worth a commit.

## What is asked of the game

- What to do next is plain without reading: one thing asked for at a time, under the hand that is free.
- Everything pressed answers at once, to the eye and to the ear.
- Nothing laid over the picture hides what is being driven.
- Progress can be seen.
- It holds on a phone either way up, and at a desk.

And what is settled and not to be undone: the lesson is laid over the picture and nothing of it stands in the field; controls are pictures, not English words; there is no failing and no music; the place stays as it really is.

## Lessons

Only what a pass got wrong and the evidence showed, as a rule to keep and why.

- **Wait for the game's state, not for the clock.** The first set of pictures was taken 14 s into the drive to catch the first card, and showed none: it had come at 7 s and gone. Cards come by metres driven. `look.mjs` now waits for `alphabet.open`.
- **A picture that looks wrong may be the harness.** "Esc does not pause" was nearly written down as a fault: a headless browser does not let the pointer go for a key press, a real one does. Before calling a thing broken, show it another way (here, `document.exitPointerLock()` paused as it should).
- **Ask the page what a tap would hit.** The answer button under the steering zone was not to be seen in any picture; it showed only because the stick jumped after a tap. `document.elementFromPoint` at the middle of each button says outright whether a finger reaches it, and is the check for anything laid over a phone's screen.
- **Judge anything laid over the picture where the picture is busiest.** The alphabet row was first drawn as bare letters, the unmet ones faint; over the sky they read, over the flowers on the pause screen they were noise. Faint text needs a ground of its own (the dark lozenge the controls already use). Look at an overlay on the pause screen mid-field, not only on the title.
- **A size in rem is a size for one screen.** Everything laid over the picture was right at 1440 wide, where it was first looked at, and a 2560-wide screen was never tried: there the card was 6.9% of the width, down from 13.9%. Look at the smallest and the largest window as well as the usual one. And when a thing is scaled, check what is placed against something that is not: the pause screen's controls rose 131 px clear of the bar until the bar's height was divided back out.
- **A new player's first minutes are not the whole game.** Six passes were checked from an empty save, which ends at five letters and three-letter words. The card had been moved and narrowed in the first of them, and nothing longer was ever drawn: a ten-letter word ran out of it on a small phone, and seven letters to spell covered the tractor that the move was made to uncover. Put a late save in before the page loads and bring every kind of card (`npm run cards`).
- **A check passes only for what it reached.** "Every button can be tapped" was true of the three kinds of question the check happened to meet. Have a check print which cases it saw, and read that list before believing the result.
- **Follow a press to its end.** The pause button was never pressed on a phone because the playthrough skipped it there. Pressed, it paused and went on in the same tap: the click landed on the screen that the press itself had brought up. When a press shows or hides something under the finger, log where each of its events lands.
- **Read the lessons before drawing, not only before looking.** The slip that fills toward the next card was first drawn clear, straight over the flowers, and could not be seen at a desk: the fourth lesson above, made again nine passes after it was written. The list is to be gone down once more with the new thing in mind before its first picture is taken.
- **Test the thing the message claims, by name.** "The newest seed swelling as it is added" was written into a commit and never happened: `a.toggle(x) || b.toggle(y)` skipped the second for every seed the first had filled. The test counted filled seeds and never asked for the swelling one. For each thing a commit says the player now gets, there is to be a line in the check that would fail without it.
- **One browser is one opinion.** Sixteen passes of layout were checked in Chrome alone, on a way of scaling (`zoom`, with lengths divided back) that engines were free to treat differently. They do not: `LOOK_ENGINE=webkit npm run cards` and `firefox` put every card within a pixel or two of Chrome's. But that was luck until it was run. Anything that leans on a newer or looser part of CSS is run in Safari's engine before it is believed, since that is the phone most likely in the hand.
- **A level is not a look at the sound.** The spoken clips were checked for loudness, for length, and that they played. Nobody looked at what was in them, and the one writing them cannot listen. The player said they sounded poor: in the names that hiss, the hiss was missing or faint (ес, ша and ща were one short vowel), because the model blurs a syllable said by itself. It showed at once in a spectrogram, and in the share of each clip's energy above 5 kHz (с went from 40 dB under to 15). A sound is looked at as a picture before it is believed, and checked against what it was to say.
- **Measure what comes out, not what goes in.** The voice was set 9 dB over the birds on its way into the mix, and that was the only number taken. At the last node before the speakers the limiter was taking 5-6 dB off every word and moving its level 3-5 dB between vowel and consonant. A level is measured where the player hears it.
- **A complaint in one word has more than one cause, and the first guess is the cheapest to check, not the likeliest.** "Low quality" was first put down to the encoding, which turned out to be the same as in the project whose voices were liked. The cause was two things further along: how the clips were asked for, and what the limiter did to them.
- **An audit's reasons are claims, and are tested before anything is built on them.** Two audits of speed and memory were taken for what they said, and four of their claims were wrong when looked at: the data file was said to go out uncompressed (the site gzips it); the benchmark was said to leave out the mirrors (its timer starts before them); the freeze at the first tap was said to be seven bird recordings starting (it was 200 ms of the browser opening the sound device, found by profiling the tap); and a saving of "40-50 MB" from loading the birds later was computed, not measured, and every voice calls within 20 s anyway. Each was checked against the code or a measurement before a line was written, and the real cause of the freeze was one line.
- **A switch-off is not a measure of a cost.** On this Mac, turning the mirrors or the shadow pass off left the GPU time the same or a little higher, since the GPU slows itself when it has less to do. So a part's cost is read from what it draws (triangles, draw calls, bytes: one mirror picture was a million triangles, the shadow pass 200,000), and whether a change costs frame time is read from the benchmark, which keeps the GPU full, run on the old build and the new one in turn.
- **What is added is counted in the commit that adds it.** The cab's shading was cut finer for a gradient, and nobody counted what that did to the tractor: 32,860 triangles more, a third, drawn in four passes a frame, for a picture that is not to be told from one with 21,000 fewer. A change to geometry says what it did to the triangle count, the way a change to a texture says what it did to its pixels.
