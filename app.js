// Draws the three screens and runs the pretend network. The sync logic lives in sync.js.

const $ = (id) => document.getElementById(id);
const clock = () => performance.now();

const network = createNetwork();
const host = createHost();

// Each viewer's clock is deliberately wrong, like clocks on real devices.
const viewers = [["Viewer A", 4200], ["Viewer B", -2700]].map(([name, skew]) => {
  const card = document.createElement("section");
  card.className = "panel";
  card.innerHTML = `<h2>${name}</h2>
    <canvas width="640" height="300" role="img" aria-label="${name} screen"></canvas>
    <p><b class="gap"></b> <span class="state"></span></p>
    <button type="button" class="ghost">Watch freely</button>`;
  $("viewers").append(card);

  const viewer = createViewer();
  const entry = { viewer, skew, card, status: "" };
  const button = card.querySelector("button");
  button.addEventListener("click", () => {
    viewer.following = !viewer.following;
    button.textContent = viewer.following ? "Watch freely" : "Re-sync with host";
  });
  return entry;
});

// Pings the pretend server a few times to learn how wrong a viewer's clock is.
function measureClock(entry) {
  const samples = Array.from({ length: 6 }, () => {
    const now = clock();
    const there = network.delay + Math.random() * network.jitter;
    const back = network.delay + Math.random() * network.jitter;
    return { sent: now - entry.skew, remote: now + there, received: now + there + back - entry.skew };
  });
  entry.viewer.offset = estimateOffset(samples);
}

function broadcast() {
  const now = clock();
  for (const { viewer } of viewers) network.send(now, viewer, host.message(now));
}

function readNetwork() {
  network.delay = Number($("delay").value);
  network.jitter = Number($("jitter").value);
  network.loss = Number($("loss").value) / 100;
  $("delay-value").textContent = `${network.delay} ms`;
  $("jitter-value").textContent = `${network.jitter} ms`;
  $("loss-value").textContent = `${$("loss").value}%`;
  viewers.forEach(measureClock);
}

// The pretend film: a sun crossing the sky and a ball bouncing, so any lag is easy to see.
function draw(canvas, position) {
  const g = canvas.getContext("2d");
  const { width, height } = canvas;
  const progress = position / LENGTH;
  const sky = g.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, `hsl(${255 + progress * 70}, 55%, 16%)`);
  sky.addColorStop(1, `hsl(${295 + progress * 70}, 55%, 34%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);

  g.fillStyle = "#ffd166";
  g.beginPath();
  g.arc(60 + progress * (width - 120), 150 - Math.sin(progress * Math.PI) * 100, 30, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = "#1d0e30";
  g.beginPath();
  g.moveTo(0, height);
  for (let x = 0; x <= width; x += 80) g.lineTo(x, 200 + ((x / 80) % 2) * 45);
  g.lineTo(width, height);
  g.fill();

  const swing = Math.abs(((position / 2000) % 2) - 1);
  g.fillStyle = "#fff3fd";
  g.beginPath();
  g.arc(30 + swing * (width - 60), 235 - Math.abs(Math.sin(position / 250)) * 40, 14, 0, Math.PI * 2);
  g.fill();

  const seconds = Math.floor(position / 1000);
  g.font = "bold 30px Helvetica, Arial, sans-serif";
  g.fillText(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`, 20, 44);
  g.fillStyle = "#d680d0";
  g.fillRect(0, height - 8, progress * width, 8);
}

let lastBeat = 0;

function frame() {
  const now = clock();
  if (host.state.playing && positionAt(host.state, now) >= LENGTH) host.seek(now, 0);
  if (now - lastBeat >= 500) {
    lastBeat = now;
    broadcast();
  }
  network.deliver(now);

  const truth = positionAt(host.state, now);
  draw($("host-screen"), truth);
  if (document.activeElement !== $("scrub")) $("scrub").value = truth;

  for (const entry of viewers) {
    const { viewer, card } = entry;
    const local = now - entry.skew;
    const status = viewer.correct(local);
    if (status === "jumped") entry.jumpedUntil = now + 800;
    const position = positionAt(viewer.state, local);
    draw(card.querySelector("canvas"), position);

    const gap = Math.round(truth - position);
    card.querySelector(".gap").textContent = `${Math.abs(gap)} ms ${gap >= 0 ? "behind" : "ahead"}`;
    let label = now < entry.jumpedUntil ? "jumped" : status;
    if (viewer.following && viewer.quiet(local)) label = "no recent news from host";
    const late = viewer.ignored === 1 ? "late message" : "late messages";
    card.querySelector(".state").textContent = `· ${label} · ${viewer.ignored} ${late} ignored`;
  }
  requestAnimationFrame(frame);
}

function control(action) {
  action(clock());
  lastBeat = clock();
  broadcast();
}

$("play").addEventListener("click", () => {
  control((now) => (host.state.playing ? host.pause(now) : host.play(now)));
  $("play").textContent = host.state.playing ? "Pause" : "Play";
});
$("back").addEventListener("click", () => control((now) => host.seek(now, positionAt(host.state, now) - 10000)));
$("forward").addEventListener("click", () => control((now) => host.seek(now, positionAt(host.state, now) + 10000)));
$("scrub").addEventListener("change", () => {
  control((now) => host.seek(now, Number($("scrub").value)));
  $("scrub").blur();
});
["delay", "jitter", "loss"].forEach((id) => $(id).addEventListener("input", readNetwork));
$("compensate").addEventListener("change", () => {
  for (const { viewer } of viewers) viewer.compensate = $("compensate").checked;
});

readNetwork();
control((now) => host.play(now));
requestAnimationFrame(frame);
