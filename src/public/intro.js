(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GalleryIntro = factory();
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";
  var DEFAULTS = Object.freeze({
    startDelay: 500,
    letterDuration: 400, letterStagger: 50, letterDistance: 16,
    theOffset: 0, theDuration: 800, taglineDelay: 0, taglineInDuration: 1000,
    entranceEasing: Object.freeze([.16, 1, .3, 1]),
    hold: 500, stagger: 0, titleFade: 620, taglineFade: 560,
    revealStart: 800, revealDuration: 840, travel: 0, endScale: 1,
    easing: Object.freeze([.4, 0, .2, 1])
  });
  var FIELDS = [
    { key: "startDelay", label: "Start delay", min: 0, step: 10, unit: "ms", group: "entrance" },
    { key: "letterDuration", label: "Each letter", min: 0, step: 10, unit: "ms", group: "entrance" },
    { key: "letterStagger", label: "Letter spacing in time", min: 0, step: 10, unit: "ms", group: "entrance" },
    { key: "letterDistance", label: "Downward travel", min: 0, max: 32, step: 1, unit: "px", group: "entrance" },
    { key: "theOffset", label: '"the" offset from e', step: 10, unit: "ms", group: "entrance" },
    { key: "theDuration", label: '"the" fade', min: 0, step: 10, unit: "ms", group: "entrance" },
    { key: "taglineDelay", label: "Tagline after title", min: 0, step: 10, unit: "ms", group: "entrance" },
    { key: "taglineInDuration", label: "Tagline fade in", min: 0, step: 10, unit: "ms", group: "entrance" },
    { key: "hold", label: "Settled hold", min: 0, max: 3000, step: 10, unit: "ms" },
    { key: "stagger", label: "Tagline exit lag", min: 0, max: 1500, step: 10, unit: "ms" },
    { key: "titleFade", label: "Title fade", min: 50, max: 4000, step: 10, unit: "ms" },
    { key: "taglineFade", label: "Tagline fade", min: 50, max: 4000, step: 10, unit: "ms" },
    { key: "revealStart", label: "Fridge starts", min: 0, max: 3500, step: 10, unit: "ms" },
    { key: "revealDuration", label: "Fridge reveal", min: 50, max: 4000, step: 10, unit: "ms" },
    { key: "travel", label: "Vertical travel", min: -24, max: 24, step: 1, unit: "px" },
    { key: "endScale", label: "End scale", min: .97, max: 1.03, step: .005, unit: "x" }
  ];
  FIELDS.forEach(Object.freeze); Object.freeze(FIELDS);
  function copy(config) { return Object.assign({}, config, { easing: config.easing.slice(), entranceEasing: config.entranceEasing.slice() }); }
  function sum() {
    var total = 0;
    for (var i = 0; i < arguments.length; i++) {
      total += arguments[i];
      if (!Number.isSafeInteger(total)) throw new Error("Phase endpoint arithmetic exceeds JavaScript's exact millisecond range. Reduce the timings.");
    }
    return total;
  }
  function arrival(config) {
    var lettersEnd = sum(config.letterDuration, 4 * config.letterStagger);
    var theStart = Math.max(0, sum(3 * config.letterStagger, config.theOffset)), theEnd = sum(theStart, config.theDuration);
    var taglineStart = sum(lettersEnd, config.taglineDelay), taglineEnd = sum(taglineStart, config.taglineInDuration);
    return { lettersEnd: lettersEnd, theStart: theStart, theEnd: theEnd, taglineStart: taglineStart, taglineEnd: taglineEnd, settled: Math.max(lettersEnd, theEnd, taglineEnd) };
  }
  function endTime(config) { return sum(config.startDelay, arrival(config).settled, Math.max(sum(config.hold, config.titleFade), sum(config.hold, config.stagger, config.taglineFade), sum(config.revealStart, config.revealDuration))); }
  function phases(config) {
    var a = arrival(config), rows = [1, 2, 3, 4, 5].map(function (group, i) { return { name: "Group " + group, start: i * config.letterStagger, end: i * config.letterStagger + config.letterDuration }; });
    return [{ name: "Start delay", start: 0, end: config.startDelay }].concat(rows.concat([
      { name: "the", start: a.theStart, end: a.theEnd },
      { name: "Tagline in", start: a.taglineStart, end: a.taglineEnd },
      { name: "Title out", start: a.settled + config.hold, end: a.settled + config.hold + config.titleFade },
      { name: "Tagline out", start: a.settled + config.hold + config.stagger, end: a.settled + config.hold + config.stagger + config.taglineFade },
      { name: "Fridge", start: a.settled + config.revealStart, end: a.settled + config.revealStart + config.revealDuration }
    ]).map(function (phase) { return { name: phase.name, start: phase.start + config.startDelay, end: phase.end + config.startDelay }; }));
  }
  function validate(config) {
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Use an intro configuration object.");
    if (Object.prototype.hasOwnProperty.call(config, "duration")) throw new Error("Total duration is automatic. Remove duration and set the individual phase timings instead.");
    if (!Object.prototype.hasOwnProperty.call(config, "startDelay")) config = Object.assign({}, config, { startDelay: 0 });
    var keys = Object.keys(config), oldKeys = FIELDS.filter(function (field) { return field.group !== "entrance"; }).map(function (field) { return field.key; }).concat("easing", "startDelay");
    if (keys.length === oldKeys.length && keys.every(function (key) { return oldKeys.includes(key); })) {
      // Old phase-only snippets retain their original dissolve-only behavior.
      config = Object.assign({}, config, { entranceEasing: DEFAULTS.entranceEasing.slice() });
      FIELDS.filter(function (field) { return field.group === "entrance" && field.key !== "startDelay"; }).forEach(function (field) { config[field.key] = 0; });
    }
    if (Object.keys(config).length !== FIELDS.length + 2 || Object.keys(config).some(function (key) { return key !== "easing" && key !== "entranceEasing" && !FIELDS.some(function (field) { return field.key === key; }); })) throw new Error("Use the complete documented configuration, or an original dissolve-only snippet.");
    FIELDS.forEach(function (field) {
      var value = config[field.key];
      if (typeof value !== "number" || !Number.isFinite(value) || field.min !== undefined && value < field.min || field.max !== undefined && value > field.max || field.unit === "ms" && !Number.isSafeInteger(value)) {
        if (field.max === undefined) throw new Error(field.label + " must be " + (field.min === 0 ? "nonnegative " : "") + "whole milliseconds within JavaScript's exact integer range.");
        throw new Error(field.label + " must be " + field.min + " to " + field.max + " " + field.unit + (field.unit === "ms" ? " in whole milliseconds." : "."));
      }
    });
    if (Math.abs((config.endScale - 1) / .005 - Math.round((config.endScale - 1) / .005)) > 1e-7) throw new Error("End scale uses 0.005 steps, such as 0.995 or 1.005.");
    ["easing", "entranceEasing"].forEach(function (key) {
      if (!Array.isArray(config[key]) || config[key].length !== 4 || config[key].some(function (v) { return typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1; })) throw new Error("Use four " + key + " cubic-bezier values between 0 and 1.");
    });
    endTime(config);
    return copy(config);
  }
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function luminance(rgb) {
    return rgb.map(function (v) { return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce(function (n, v, i) { return n + v * [.2126, .7152, .0722][i]; }, 0);
  }
  function contrast(a, b) { return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }
  function ease(x, points) {
    if (x <= 0 || x >= 1) return clamp(x);
    function axis(t, a, b) { return 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t; }
    var low = 0, high = 1, t;
    for (var i = 0; i < 24; i++) { t = (low + high) / 2; if (axis(t, points[0], points[2]) < x) low = t; else high = t; }
    return axis((low + high) / 2, points[1], points[3]);
  }
  function frame(config, time) {
    time -= config.startDelay;
    var a = arrival(config);
    function enter(start, duration) { return duration === 0 ? Number(time >= start) : ease(clamp((time - start) / duration), config.entranceEasing); }
    var title = ease(clamp((time - a.settled - config.hold) / config.titleFade), config.easing);
    var tagline = ease(clamp((time - a.settled - config.hold - config.stagger) / config.taglineFade), config.easing);
    return { title: 1 - title, tagline: enter(a.taglineStart, config.taglineInDuration) * (1 - tagline),
      the: enter(a.theStart, config.theDuration),
      letters: [1, 2, 3, 4, 5].map(function (_, i) { var progress = enter(i * config.letterStagger, config.letterDuration); return { opacity: progress, y: progress === 1 || config.letterDistance === 0 ? 0 : -config.letterDistance * (1 - progress) }; }),
      surface: 1 - ease(clamp((time - a.settled - config.revealStart) / config.revealDuration), config.easing),
      titleY: config.travel * title, taglineY: config.travel * tagline * .5,
      titleScale: 1 + (config.endScale - 1) * title, taglineScale: 1 + (config.endScale - 1) * tagline };
  }
  function sample(config, time) {
    config = validate(config);
    if (typeof time !== "number" || !Number.isFinite(time)) throw new Error("Timeline position must be a finite number of milliseconds.");
    return frame(config, Math.max(0, Math.min(endTime(config), time)));
  }
  function create(options) {
    var config = copy(DEFAULTS), time = endTime(config), status = "idle", visible = false, manual = false, arrived = false, interacted = false, disposed = false;
    var raf = 0, startTime = 0, startPosition = 0, playbackRate = 1, reducedAtFrame = false, listeners = new Set(), suppressClick = false, clickTimer = 0, fontReady = false, fontName = "system fallback", storageNotice = "";
    var motion = matchMedia("(prefers-reduced-motion: reduce)"), key = "gallery.intro.seen.v1";
    var host = document.createElement("div");
    host.id = "museumIntro"; host.className = "museum-intro"; host.hidden = true; host.setAttribute("aria-hidden", "true");
    var brand = window.GalleryBrand || { name: "the gallery", tagline: "a museum of growing up" };
    var prefix = /^(the)\s+(.+)$/i.exec(brand.name), word = prefix ? prefix[2] : brand.name;
    var characters = typeof Intl.Segmenter === "function" ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word), function (part) { return part.segment; }) : Array.from(word);
    var chunks = Array.from({ length: 5 }, function (_, i) { return characters.slice(Math.floor(i * characters.length / 5), Math.floor((i + 1) * characters.length / 5)).join(""); });
    host.innerHTML = '<div class="museum-intro-surface"></div><div class="museum-intro-copy"><div class="museum-wordmark" role="heading" aria-level="1"><span class="museum-the" aria-hidden="true"></span><span class="museum-word" aria-hidden="true"><span class="museum-word-source"></span><span class="museum-letter"></span><span class="museum-letter"></span><span class="museum-letter"></span><span class="museum-letter"></span><span class="museum-letter"></span></span></div><p class="museum-tagline"></p></div>';
    document.body.appendChild(host);
    var surface = host.querySelector(".museum-intro-surface"), title = host.querySelector(".museum-wordmark"), tagline = host.querySelector(".museum-tagline"), the = host.querySelector(".museum-the"), letters = Array.from(host.querySelectorAll(".museum-letter"));
    title.setAttribute("aria-label", brand.name);
    the.textContent = prefix ? prefix[1] : "";
    the.hidden = !prefix;
    host.querySelector(".museum-word-source").textContent = word;
    tagline.textContent = brand.tagline;
    letters.forEach(function (letter, i) { letter.textContent = chunks[i]; });
    function snapshot() { return { config: copy(config), duration: endTime(config), playbackRate: playbackRate, time: time, status: status, visible: visible, manual: manual, reducedMotion: motion.matches, font: fontName, storageNotice: storageNotice }; }
    function emit() { if (!disposed) listeners.forEach(function (listener) { listener(snapshot()); }); }
    function stop() { cancelAnimationFrame(raf); raf = 0; }
    function render() {
      var f = frame(config, time);
      host.hidden = !visible || f.title === 0 && f.tagline === 0 && f.surface === 0;
      surface.style.opacity = f.surface;
      title.style.opacity = f.title; tagline.style.opacity = f.tagline;
      the.style.opacity = f.the;
      letters.forEach(function (letter, i) { letter.style.opacity = f.letters[i].opacity; letter.style.transform = "translateY(" + f.letters[i].y + "px)"; });
      title.style.transform = "translateY(" + f.titleY + "px) scale(" + f.titleScale + ")";
      tagline.style.transform = "translateY(" + f.taglineY + "px) scale(" + f.taglineScale + ")";
      host.classList.toggle("is-playing", status === "playing"); emit();
    }
    function cancel() { stop(); visible = false; time = endTime(config); status = "ended"; render(); }
    function blocked() {
      if (getComputedStyle(host).position !== "fixed") return "Intro styles could not load. Reload the page to try again.";
      return options.blockedReason();
    }
    function measureLetters() {
      var hidden = host.hidden; host.hidden = false;
      var transform = title.style.transform; title.style.transform = "none";
      title.style.fontSize = "";
      var source = host.querySelector(".museum-word-source"), available = Math.max(1, host.clientWidth - 48);
      if (title.scrollWidth > available) title.style.fontSize = (parseFloat(getComputedStyle(title).fontSize) * available / title.scrollWidth) + "px";
      var origin = source.getBoundingClientRect().left, range = document.createRange(), offset = 0;
      // Measure the shaped whole word so splitting does not lose its kerning.
      letters.forEach(function (letter, i) {
        var length = chunks[i].length;
        if (length) { range.setStart(source.firstChild, offset); range.setEnd(source.firstChild, offset + length); letter.style.left = range.getBoundingClientRect().left - origin + "px"; }
        offset += length;
      });
      title.style.transform = transform;
      host.hidden = hidden;
    }
    function resize() { if (visible) measureLetters(); }
    function prepare() {
      var color = options.getColor(), material = window.GalleryEnamel.material(color);
      window.GalleryEnamel.apply(surface, color);
      var dim = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dim")) || 0;
      var rgb = [1, 3, 5].map(function (i, index) {
        return ((parseInt(color.slice(i, i + 2), 16) + parseInt(material.top.slice(i, i + 2), 16)) / 2 * (1 - dim) + [10, 18, 22][index] * dim) / 255;
      });
      var lum = luminance(rgb), ink = contrast(0, lum) > contrast(1, lum) ? 0 : 255, gray = ink === 0 ? 68 : 224;
      function grayContrast() { return contrast(lum, luminance([gray / 255, gray / 255, gray / 255])); }
      var target = ink === 0 ? 4.5 : 5.5, limit = ink === 0 ? 0 : 252;
      while (grayContrast() < target && gray !== limit) gray += ink === 0 ? -1 : 1;
      host.style.color = ink === 0 ? "#000000" : "#ffffff";
      host.style.setProperty("--intro-secondary", "rgb(" + [gray, gray, gray].join(",") + ")");
      var shadow = "0 1px 2px rgba(" + (ink === 0 ? "255,255,255,.65)" : "0,0,0,.65)");
      // The gloss can locally brighten dark enamel beyond its average luminance.
      if (ink === 255) shadow = "0 0 .5px #000, " + shadow;
      host.style.setProperty("--intro-tagline-shadow", grayContrast() < 6 ? shadow : "none");
      fontName = fontReady ? "Hanken Grotesk" : "system fallback";
      title.style.fontFamily = fontReady ? '"Hanken Grotesk", "Segoe UI", sans-serif' : '"Segoe UI", sans-serif';
      tagline.style.fontFamily = title.style.fontFamily;
      measureLetters();
    }
    function tick(now) {
      // A long opening beat must cancel even before the media change event arrives.
      if (motion.matches && !reducedAtFrame) { cancel(); return; }
      reducedAtFrame = motion.matches;
      var total = endTime(config);
      time = Math.min(total, Math.max(0, startPosition + (now - startTime) * playbackRate));
      if (time >= total) { status = "ended"; visible = false; raf = 0; }
      render();
      if (status === "playing") raf = requestAnimationFrame(tick);
    }
    function run(allowMotion, restart) {
      var reason = blocked();
      if (reason) { cancel(); return { ok: false, reason: reason }; }
      if (motion.matches && !allowMotion) { pause(); return { ok: false, reason: "Reduced motion is on. Scrub a still frame, or explicitly enable motion preview." }; }
      if (document.hidden) { pause(); return { ok: false, reason: "Return to this tab before playing the intro." }; }
      if (restart || !visible) prepare();
      if (restart) time = 0;
      visible = true; status = "playing"; startTime = performance.now(); startPosition = time; reducedAtFrame = motion.matches; stop(); render(); raf = requestAnimationFrame(tick);
      return { ok: true };
    }
    function seen() {
      try { return sessionStorage.getItem(key) === "1"; }
      catch (error) { storageNotice = "Tab storage is unavailable; the introduction may repeat after reload."; console.warn(storageNotice, error); return false; }
    }
    function remember() {
      try { sessionStorage.setItem(key, "1"); }
      catch (error) { storageNotice = "Tab storage is unavailable; the introduction may repeat after reload."; console.warn(storageNotice, error); }
    }
    function arrive() {
      if (arrived) return;
      arrived = true; var previous = seen(); remember();
      if (previous || interacted || options.hasInteracted && options.hasInteracted() || motion.matches || document.hidden || blocked()) { emit(); return; }
      manual = false; time = 0; run(false);
    }
    function replay(settings) { manual = true; return run(!!(settings && settings.allowMotion), true); }
    function play(settings) { if (time >= endTime(config)) return replay(settings); manual = true; return run(!!(settings && settings.allowMotion)); }
    function pause() { if (status === "playing") { stop(); manual = true; status = "paused"; render(); } }
    function seek(value) {
      var total = endTime(config);
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > total) throw new Error("Seek between 0 and " + total + " ms.");
      var reason = blocked(); if (reason) { cancel(); return { ok: false, reason: reason }; }
      stop(); if (!visible) prepare(); manual = true; time = value; visible = time < total; status = visible ? "paused" : "ended"; render();
      return { ok: true };
    }
    function configure(value) {
      var next = validate(value), position = time;
      pause(); config = next; var total = endTime(config);
      time = visible ? Math.min(position, total) : total;
      if (time >= total) { visible = false; status = "ended"; }
      render(); return snapshot();
    }
    function setPlaybackRate(value) {
      if (![.25, .5, 1].includes(value)) throw new Error("Playback speed must be 0.25, 0.5 or 1.");
      var now = performance.now();
      if (status === "playing") time = Math.min(endTime(config), Math.max(0, startPosition + (now - startTime) * playbackRate));
      if (status === "playing" && time >= endTime(config)) { stop(); status = "ended"; visible = false; }
      playbackRate = value; startTime = now; startPosition = time; render(); return snapshot();
    }
    function isLab(target) { return target instanceof Element && !!target.closest(".intro-lab, #introLabOpen"); }
    function intent(event) {
      if (isLab(event.target)) return;
      interacted = true;
      if (!visible || host.hidden) { suppressClick = false; clearTimeout(clickTimer); return; }
      if (event.type === "pointerdown") {
        suppressClick = true; clearTimeout(clickTimer); clickTimer = setTimeout(function () { suppressClick = false; }, 700);
        event.preventDefault(); event.stopImmediatePropagation();
      } else if (event.key !== "Tab") { event.preventDefault(); event.stopImmediatePropagation(); }
      cancel();
    }
    function click(event) {
      if (isLab(event.target)) return;
      if (suppressClick || visible && !host.hidden) { suppressClick = false; clearTimeout(clickTimer); cancel(); event.preventDefault(); event.stopImmediatePropagation(); }
    }
    function focus(event) { if (visible && !isLab(event.target)) { interacted = true; cancel(); } }
    function visibility() { if (document.hidden && visible) { if (manual) pause(); else cancel(); } }
    function preference() { if (motion.matches) cancel(); emit(); }
    document.addEventListener("pointerdown", intent, true); document.addEventListener("keydown", intent, true);
    document.addEventListener("click", click, true); document.addEventListener("focusin", focus, true);
    document.addEventListener("visibilitychange", visibility); motion.addEventListener("change", preference); window.addEventListener("pagehide", cancel); window.addEventListener("resize", resize);
    var fontLink = document.getElementById("galleryFonts");
    function loadFont() {
      if (!document.fonts || disposed) return;
      Promise.all([document.fonts.load('800 32px "Hanken Grotesk"', brand.name), document.fonts.load('400 21px "Hanken Grotesk"', brand.tagline)]).then(function (sets) {
        if (disposed) return;
        fontReady = sets.every(function (faces) { return faces.length > 0 && faces.every(function (face) { return face.status === "loaded"; }); });
        if (!fontReady) console.warn("Museum font unavailable; using the system fallback.");
        emit();
      }).catch(function (error) { console.warn("Museum font could not load; using the system fallback.", error); emit(); });
    }
    if (fontLink) fontLink.addEventListener("load", loadFont);
    if (!fontLink || fontLink.sheet) loadFont();
    return {
      arrive: arrive, replay: replay, play: play, pause: pause, seek: seek, cancel: cancel, configure: configure, setPlaybackRate: setPlaybackRate, snapshot: snapshot,
      subscribe: function (listener) { listeners.add(listener); listener(snapshot()); return function () { listeners.delete(listener); }; },
      destroy: function () {
        cancel(); disposed = true; clearTimeout(clickTimer); listeners.clear(); host.remove();
        document.removeEventListener("pointerdown", intent, true); document.removeEventListener("keydown", intent, true);
        document.removeEventListener("click", click, true); document.removeEventListener("focusin", focus, true);
        document.removeEventListener("visibilitychange", visibility); motion.removeEventListener("change", preference); window.removeEventListener("pagehide", cancel); window.removeEventListener("resize", resize);
        if (fontLink) fontLink.removeEventListener("load", loadFont);
      }
    };
  }
  return { defaults: DEFAULTS, fields: FIELDS, validate: validate, duration: function (config) { return endTime(validate(config)); }, phases: function (config) { return phases(validate(config)); }, sample: sample, create: create };
});
