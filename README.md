# 🎬 Watch Party Sync

One host and two viewers watch the same pretend film. Make the network slow or lossy and see how the viewers stay in step.

The network is simulated inside the page. A real app would send the same messages through a WebSocket server.

**[▶ Live demo](https://bhavika-2006.github.io/watch-party/)**

## How viewers stay in sync

| Problem | What the code does |
|---|---|
| Messages arrive late | Adds the message's age to the host's position |
| Messages arrive out of order | Numbers every message and ignores old ones |
| Messages get lost | The host repeats its position twice a second |
| Device clocks disagree | Estimates the difference from the quickest "ping" |
| A viewer drifts a little | Plays slightly faster or slower |
| A viewer drifts a lot | Jumps to the right spot |
| Nothing arrives for a while | Says so instead of claiming to be in sync |

## Features
- Play, pause and move through the film as the host
- Sliders for delay, unevenness and lost messages
- Turn delay compensation off to see why it matters
- Each viewer can watch freely, then re-sync

## How the code is organized
- `sync.js`: the sync logic and pretend network
- `app.js`: drawing and controls
- `test.js`: automated tests

## Run it
Download the files and open `index.html` in a browser.

To run the tests (requires Node.js):

```bash
node --test
```

## Credits
Built with help from an AI assistant (Claude).
