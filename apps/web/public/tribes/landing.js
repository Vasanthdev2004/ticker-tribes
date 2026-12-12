// Use the same real scores for the mini charts and the selected army's detail.
const leaders = document.querySelector(".rt-leaders");
if (leaders) {
  const picks = [...leaders.querySelectorAll(".rt-pick")];
  const track = document.createElement("span");
  track.className = "rt-track";
  track.setAttribute("aria-hidden", "true");
  track.style.setProperty("--items", picks.length);
  leaders.appendChild(track);
  leaders.classList.add("ready");
  function select(active) {
    track.style.setProperty("--row", active);
    picks.forEach((button, i) => {
      button.setAttribute("aria-pressed", String(i === active));
      document.getElementById(button.getAttribute("aria-controls")).hidden = i !== active;
    });
  }
  picks.forEach((button, i) => {
    button.addEventListener("click", () => select(i));
    button.addEventListener("keydown", event => {
      const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!dir) return;
      event.preventDefault();
      const next = (i + dir + picks.length) % picks.length;
      select(next);
      picks[next].focus({ preventScroll: true });
    });
  });
}

for (const plot of document.querySelectorAll(".rt-plot")) {
  const samples = JSON.parse(plot.dataset.history);
  const marker = plot.querySelector(".rt-marker");
  const label = plot.querySelector("output");
  const line = plot.querySelector("polyline");
  const rest = marker.style.cssText;
  const date = new Intl.DateTimeFormat("en-GB", {
    weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  });
  function inspect(event) {
    const bounds = plot.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * 600;
    let best = 0;
    for (let i = 1; i < samples.length; i++) {
      if (Math.abs(line.points[i].x - x) < Math.abs(line.points[best].x - x)) best = i;
    }
    const point = line.points[best];
    const [at, score] = samples[best];
    marker.style.left = point.x / 6 + "%";
    marker.style.top = point.y / 1.4 + "%";
    label.hidden = false;
    label.textContent = date.format(at * 1000) + " · " + (score > 0 ? "+" : "") + score + " pts";
    label.style.left = "clamp(76px," + marker.style.left + ",100% - 76px)";
    label.style.top = point.y < 54 ? "72%" : "0";
  }
  function restore() {
    marker.style.cssText = rest;
    label.hidden = true;
  }
  plot.addEventListener("pointerdown", inspect);
  plot.addEventListener("pointermove", inspect);
  plot.addEventListener("pointerleave", restore);
  plot.addEventListener("pointercancel", restore);
}
