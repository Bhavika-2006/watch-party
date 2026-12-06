const test = require("node:test");
const assert = require("node:assert");
const { SILENCE_LIMIT, LENGTH, positionAt, createHost, createViewer, createNetwork, estimateOffset } = require("./sync.js");

// A repeatable random number generator, so a failing test fails the same way every time.
function random(seed) {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

test("a playing film moves forward and a paused one stays still", () => {
  assert.strictEqual(positionAt({ playing: true, position: 1000, at: 0 }, 500), 1500);
  assert.strictEqual(positionAt({ playing: false, position: 1000, at: 0 }, 500), 1000);
  assert.strictEqual(positionAt({ playing: true, position: LENGTH, at: 0 }, 500), LENGTH);
});

test("old messages that arrive late are ignored", () => {
  const host = createHost();
  const viewer = createViewer();
  const first = host.message(0);
  host.seek(10, 50000);
  const second = host.message(10);
  assert.strictEqual(viewer.receive(second), true);
  assert.strictEqual(viewer.receive(first), false);
  assert.strictEqual(viewer.target(20), 50000);
});

test("delay is made up for, even when the two clocks disagree", () => {
  const host = createHost();
  host.play(0);
  const viewer = createViewer({ offset: 5000 }); // the viewer's clock is 5 seconds behind
  viewer.receive(host.message(1000));
  assert.strictEqual(viewer.target(1400 - 5000), 1400);
});

test("a big gap causes a jump and a small one a gentle change of speed", () => {
  const host = createHost();
  host.play(0);
  const viewer = createViewer();
  viewer.receive(host.message(5000));
  assert.strictEqual(viewer.correct(5000), "jumped");

  viewer.state.position -= 300;
  assert.strictEqual(viewer.correct(5000), "catching up");
  assert.ok(viewer.state.rate > 1);

  viewer.state.position += 600;
  assert.strictEqual(viewer.correct(5000), "slowing down");
  assert.ok(viewer.state.rate < 1);
});

test("pausing the host pauses viewers at the same spot", () => {
  const host = createHost();
  host.play(0);
  const viewer = createViewer();
  viewer.receive(host.message(500));
  viewer.correct(500);
  host.pause(900);
  viewer.receive(host.message(900));
  viewer.correct(1200);
  assert.strictEqual(viewer.state.playing, false);
  assert.strictEqual(viewer.state.position, 900);

  host.seek(1300, 1200); // a small move while paused
  viewer.receive(host.message(1300));
  viewer.correct(1500);
  assert.strictEqual(viewer.state.position, 1200);
});

test("the clock estimate comes from the quickest round trip", () => {
  const samples = [
    { sent: 0, remote: 5900, received: 1000 },  // slow and lopsided
    { sent: 2000, remote: 7050, received: 2100 },
  ];
  assert.strictEqual(estimateOffset(samples), 5000);
});

function simulate({ compensate, seed }) {
  const next = random(seed);
  const network = createNetwork(next);
  Object.assign(network, { delay: 300, jitter: 200, loss: 0.3 });
  const host = createHost();
  const viewer = createViewer({ compensate });
  host.play(0);
  for (let now = 0; now <= 30000; now += 20) {
    if (now === 10000) host.seek(now, 60000);
    if (now % 500 === 0) network.send(now, viewer, host.message(now));
    network.deliver(now);
    viewer.correct(now);
  }
  return Math.abs(positionAt(host.state, 30000) - positionAt(viewer.state, 30000));
}

test("viewers stay close on a slow network that loses messages", () => {
  for (let seed = 1; seed <= 20; seed++) {
    assert.ok(simulate({ compensate: true, seed }) <= 100, `seed ${seed}`);
  }
});

test("without delay compensation the viewer lags behind", () => {
  assert.ok(simulate({ compensate: false, seed: 3 }) > 200);
});

test("a viewer watching freely is left alone until re-syncing", () => {
  const host = createHost();
  host.seek(0, 40000);
  const viewer = createViewer();
  viewer.following = false;
  viewer.receive(host.message(0));
  assert.strictEqual(viewer.correct(0), "free");
  assert.strictEqual(viewer.state.position, 0);
  viewer.following = true;
  viewer.correct(0);
  assert.strictEqual(viewer.state.position, 40000);
});

test("a viewer knows when it has not heard from the host for a while", () => {
  const host = createHost();
  const viewer = createViewer({ offset: 5000 });
  assert.strictEqual(viewer.quiet(0), false);
  viewer.receive(host.message(1000));
  assert.strictEqual(viewer.quiet(2000 - 5000), false);
  assert.strictEqual(viewer.quiet(1000 + SILENCE_LIMIT + 1 - 5000), true);
});
