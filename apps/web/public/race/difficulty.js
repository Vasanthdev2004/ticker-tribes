import { difficultyLevel } from "./cpu.js";

const levels = [
  ["easy", "Easy", "Slower rivals brake earlier and give you more time to pass."],
  ["medium", "Medium", "Rivals chase green candles and boost out of bends."],
  ["hard", "Hard", "Fast starts, late braking and aggressive use of boost."],
];

// Shared by the local starting grid and the public matchmaking menu.
// The selected value stays on this device. A human-only room never uses it.
export function botPreference(load, save) {
  let current = difficultyLevel(load("difficulty"));
  function select(level) {
    current = difficultyLevel(level);
    save("difficulty", current);
  }
  function mount(group) {
    const hint = group.querySelector(".bot-hint");
    const options = group.querySelector(".bot-options");
    options.innerHTML = levels
      .map(
        ([value, label], i) => `
      <label>
        <input type="radio" name="difficulty" value="${value}" ${current === value ? "checked" : ""}>
        <span><b aria-hidden="true">${"<i></i>".repeat(i + 1)}</b>${label}</span>
      </label>`,
      )
      .join("");
    const describe = () => {
      if (hint) hint.textContent = levels.find(([value]) => value === current)[2];
    };
    options.onchange = (event) => {
      select(event.target.value);
      describe();
    };
    describe();
  }
  return {
    mount, select,
    get level() {
      return current;
    },
  };
}
