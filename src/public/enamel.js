(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GalleryEnamel = factory();
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";
  var DEFAULT = "#a3d4c4";
  var EDGES = [[0, .22], [.02, .08], [.065, 0], [.935, 0], [.98, .08], [1, .22]];
  var RIM_START = .9, RIM_OPACITY = .1;
  var palette = [
    { name: "Mint", color: DEFAULT }, { name: "Cream", color: "#e8dfcb" },
    { name: "Powder blue", color: "#b8d5e8" }, { name: "Blush", color: "#e4bfc5" },
    { name: "Butter yellow", color: "#ecd88f" }, { name: "Charcoal", color: "#39454b" }
  ];
  function valid(value) { return typeof value === "string" && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value); }
  function normalize(value) {
    if (!valid(value)) throw new Error("Enter a six-digit hex color, such as #a3d4c4.");
    return value.toLowerCase();
  }
  function material(value) {
    var color = normalize(value), channels = [1, 3, 5].map(function (i) { return parseInt(color.slice(i, i + 2), 16); });
    var top = color === DEFAULT ? "#cbeade" : "#" + channels.map(function (n) { return Math.round(n + (255 - n) * .28).toString(16).padStart(2, "0"); }).join("");
    var max = Math.max.apply(null, channels), shade = channels.map(function (n) { return Math.round(155 + 65 * (max ? n / max : 1)); });
    return {
      top: top, base: color, shade: shade,
      edge: "linear-gradient(90deg, " + EDGES.map(function (s) { return edgeColor(shade, s[1]) + " " + s[0] * 100 + "%"; }).join(", ") + ")"
    };
  }
  function edgeColor(shade, alpha) { return "rgba(" + shade.join(",") + "," + alpha + ")"; }
  function variables(value) {
    var m = material(value);
    return {
      "--fridge-top": m.top, "--fridge-base": m.base, "--fridge-edge": m.edge,
      "--fridge-rim": "linear-gradient(0deg, rgba(255,255,255," + RIM_OPACITY + "), rgba(255,255,255,0) " + (100 - RIM_START * 100) + "%)"
    };
  }
  function apply(element, value) {
    var tokens = variables(value);
    Object.keys(tokens).forEach(function (name) { element.style.setProperty(name, tokens[name]); });
  }
  function paint(c, W, H, value) {
    var m = material(value), g;
    c.save();
    try {
      c.globalCompositeOperation = "source-over";
      g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, m.top); g.addColorStop(1, m.base); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = "multiply";
      g = c.createLinearGradient(0, 0, W, 0);
      EDGES.forEach(function (s) { g.addColorStop(s[0], edgeColor(m.shade, s[1])); });
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = "source-over";
      g = c.createLinearGradient(0, H * RIM_START, 0, H);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255," + RIM_OPACITY + ")");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      g = c.createLinearGradient(0, 0, W * .75, H * -.14);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(.4, "rgba(255,255,255,.4)"); g.addColorStop(.7, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      g = c.createRadialGradient(W * .1, 0, 0, W * .1, 0, Math.max(W, H) * .6);
      g.addColorStop(0, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    } finally { c.restore(); }
  }
  function picker(prefix, legend, onChange) {
    var field = document.createElement("fieldset"), title = document.createElement("legend"), choices = document.createElement("div");
    field.className = "enamel-picker"; title.textContent = legend; choices.className = "enamel-swatches"; field.append(title, choices);
    palette.concat([{ name: "Custom", color: "custom" }]).forEach(function (item) {
      var label = document.createElement("label"), radio = document.createElement("input"), chip = document.createElement("span"), text = document.createElement("span");
      label.className = "enamel-swatch"; radio.type = "radio"; radio.name = prefix + "Color"; radio.value = item.color;
      chip.className = "enamel-chip"; chip.setAttribute("aria-hidden", "true");
      if (item.color !== "custom") chip.style.backgroundColor = item.color; else chip.classList.add("enamel-custom-chip");
      text.textContent = item.name; label.append(radio, chip, text); choices.appendChild(label);
    });
    var custom = document.createElement("div"), colorLabel = document.createElement("label"), hexLabel = document.createElement("label");
    var color = document.createElement("input"), hex = document.createElement("input"), error = document.createElement("p");
    custom.className = "enamel-custom"; colorLabel.textContent = "Choose color"; hexLabel.textContent = "Hex color";
    color.type = "color"; color.id = prefix + "Custom"; color.setAttribute("aria-label", "Choose custom color");
    hex.type = "text"; hex.id = prefix + "Hex"; hex.maxLength = 7; hex.spellcheck = false; hex.autocomplete = "off"; hex.placeholder = "#a3d4c4";
    error.id = prefix + "ColorError"; error.className = "enamel-validation"; error.setAttribute("role", "alert");
    hex.setAttribute("aria-describedby", error.id); colorLabel.appendChild(color); hexLabel.appendChild(hex); custom.append(colorLabel, hexLabel);
    field.append(custom, error);
    function selected() { return choices.querySelector("input:checked"); }
    function value() { var radio = selected(); return radio && valid(radio.value === "custom" ? hex.value : radio.value) ? normalize(radio.value === "custom" ? hex.value : radio.value) : null; }
    function sync(notify) {
      var radio = selected(), isCustom = radio && radio.value === "custom", current = value();
      custom.hidden = !isCustom; error.hidden = !isCustom || !!current;
      error.textContent = current ? "" : "Use # followed by six letters or numbers (0-9, a-f).";
      hex.setAttribute("aria-invalid", isCustom && !current ? "true" : "false");
      if (current) { color.value = current; if (isCustom) choices.lastElementChild.querySelector(".enamel-chip").style.background = current; }
      if (notify) onChange(current);
    }
    choices.addEventListener("change", function () { sync(true); });
    color.addEventListener("input", function () { hex.value = color.value; sync(true); });
    hex.addEventListener("input", function () { sync(true); });
    function set(value) {
      value = normalize(value); hex.value = value; color.value = value;
      var item = palette.find(function (p) { return p.color === value; });
      choices.querySelector('input[value="' + (item ? value : "custom") + '"]').checked = true; sync(false);
    }
    set(DEFAULT);
    return { element: field, get: value, set: set, disable: function (disabled) { field.disabled = disabled; } };
  }
  return { DEFAULT: DEFAULT, palette: palette, valid: valid, normalize: normalize, material: material, variables: variables, apply: apply, paint: paint, picker: picker };
});
