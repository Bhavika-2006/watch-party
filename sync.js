// Keeps viewers in step with a host. Nothing here touches the page, so it can be tested in Node.js.
// All times are in milliseconds.

const SEEK_LIMIT = 1000;  // further behind or ahead than this: jump
const NUDGE_LIMIT = 60;   // closer than this: close enough
const NUDGE = 0.15;       // how much faster or slower to play while catching up
const LENGTH = 120000;    // length of the pretend film
const SILENCE_LIMIT = 4000; // newest news older than this: say so

const clamp = (value) => Math.min(LENGTH, Math.max(0, value));

// Where a player is at time `now`, given the last time it was changed.
function positionAt(state, now) {
  const elapsed = state.playing ? (now - state.at) * (state.rate ?? 1) : 0;
  return clamp(state.position + elapsed);
}

function createHost() {
  const state = { playing: false, position: 0, at: 0 };
  let seq = 0;

  function change(now, changes) {
    const position = positionAt(state, now);
    Object.assign(state, { position, at: now }, changes);
    state.position = clamp(state.position);
  }

  return {
    state,
    play: (now) => change(now, { playing: true }),
    pause: (now) => change(now, { playing: false }),
    seek: (now, position) => change(now, { position }),
    // The message sent to viewers. The number lets them spot messages that arrive out of order.
    message: (now) => ({ seq: ++seq, sentAt: now, playing: state.playing, position: positionAt(state, now) }),
  };
}

// Estimates how far apart two clocks are from a few "ping" round trips.
// The quickest round trip gives the most trustworthy answer.
function estimateOffset(samples) {
  const best = samples.reduce((a, b) => (b.received - b.sent < a.received - a.sent ? b : a));
  return best.remote - (best.sent + best.received) / 2;
}

function createViewer({ offset = 0, compensate = true } = {}) {
  const state = { playing: false, position: 0, at: 0, rate: 1 };
  let latest = null;

  const viewer = {
    state,
    offset,       // estimated host clock minus viewer clock
    compensate,
    following: true,
    ignored: 0,
    jumps: 0,

    receive(message) {
      if (latest && message.seq <= latest.seq) {
        viewer.ignored++; // older than what we already have
        return false;
      }
      latest = message;
      return true;
    },

    // True when the newest message is so old that the viewer may be out of date.
    quiet(now) {
      return latest !== null && now + viewer.offset - latest.sentAt > SILENCE_LIMIT;
    },

    // Where the host should be right now, as far as this viewer can tell.
    target(now) {
      if (!latest) return null;
      const age = viewer.compensate && latest.playing ? now + viewer.offset - latest.sentAt : 0;
      return clamp(latest.position + age);
    },

    // Compares with the host and decides whether to jump, speed up, slow down or carry on.
    correct(now) {
      const target = viewer.target(now);
      if (!viewer.following || target === null) return "free";

      const position = positionAt(state, now);
      const drift = target - position;
      state.at = now;
      state.playing = latest.playing;

      // A paused film can be moved exactly. A big gap is too large to hide by changing speed.
      if (!state.playing || Math.abs(drift) > SEEK_LIMIT) {
        if (Math.abs(drift) > SEEK_LIMIT) viewer.jumps++;
        state.position = target;
        state.rate = 1;
        return Math.abs(drift) > NUDGE_LIMIT ? "jumped" : "in sync";
      }
      state.position = position;
      if (Math.abs(drift) > NUDGE_LIMIT) {
        state.rate = drift > 0 ? 1 + NUDGE : 1 - NUDGE;
        return drift > 0 ? "catching up" : "slowing down";
      }
      state.rate = 1;
      return "in sync";
    },
  };
  return viewer;
}

// A pretend network that delays, reorders and loses messages.
function createNetwork(random = Math.random) {
  let waiting = [];
  return {
    delay: 200,
    jitter: 100,
    loss: 0,
    send(now, to, message) {
      if (random() < this.loss) return false;
      waiting.push({ due: now + this.delay + random() * this.jitter, to, message });
      return true;
    },
    deliver(now) {
      const due = waiting.filter((item) => item.due <= now).sort((a, b) => a.due - b.due);
      waiting = waiting.filter((item) => item.due > now);
      for (const item of due) item.to.receive(item.message);
      return due.length;
    },
    get inFlight() { return waiting.length; },
  };
}

if (typeof module !== "undefined") {
  module.exports = { SEEK_LIMIT, SILENCE_LIMIT, LENGTH, positionAt, createHost, createViewer, createNetwork, estimateOffset };
}
