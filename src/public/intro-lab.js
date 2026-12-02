(function () {
  "use strict";
  window.GalleryIntroLab = function (intro, notify) {
    if (new URLSearchParams(location.search).get("animationLab") !== "1") return;
    if (!window.GalleryIntro || !intro) { notify("Animation tools could not load. Reload the page and try again."); return; }
    var api = window.GalleryIntro, host = document.createElement("section"), opener = document.createElement("button"), invalid = false;
    host.className = "intro-lab"; host.id = "introLab"; host.setAttribute("aria-labelledby", "introLabTitle");
    host.innerHTML = '<header><h2 id="introLabTitle">Animation lab</h2><button type="button" class="btn icon" id="introLabClose" aria-label="Close animation lab"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>' +
      '<div class="lab-transport"><div class="lab-actions"><button type="button" class="btn" id="introReplay">Replay</button><button type="button" class="btn" id="introPlay">Play</button></div><label class="lab-timeline" for="introTimeline"><span>Timeline <span id="introTime" aria-live="off"></span></span><input id="introTimeline" type="range" min="0" max="10000" step="1" value="0"></label><p class="lab-state"><span id="introState">Ready</span><span id="introFont"></span></p><label class="lab-field" for="introRate"><span>Review speed</span><select id="introRate"><option value="1">1x</option><option value="0.5">0.5x</option><option value="0.25">0.25x</option></select></label></div>' +
      '<div class="lab-scroll"><p class="lab-help">Live renderer. Tuning stays on this page; copy the code before reloading.</p><p class="lab-error" id="introLabError" role="alert" hidden></p>' +
      '<div id="introMotionGroup" hidden><label class="lab-motion"><input type="checkbox" id="introAllowMotion">Enable deliberate motion preview</label><p class="lab-help">Reduced motion is on. Scrubbing stays still; playback needs this opt-in.</p></div>' +
      '<details><summary>Phase timeline</summary><ol class="lab-phases" id="introPhases" aria-label="Intro phase start and end times"></ol></details>' +
      '<fieldset id="introEntrance"><legend>Title entrance</legend><p class="lab-help">Start delay adds an opening beat. The title enters in five groups, followed by the tagline.</p></fieldset>' +
      '<fieldset id="introTiming"><legend>Dissolve + reveal</legend><p class="lab-help">Hold and fridge start are measured after the entire entrance settles. Total follows the last phase endpoint.</p><label class="lab-field" for="introDuration"><span>Total duration (auto)</span><output id="introDuration" aria-live="off"></output></label></fieldset>' +
      '<fieldset id="introMovement"><legend>Optional movement</legend><p class="lab-help">Defaults are still. Negative pixels move up; 1x keeps the original size.</p></fieldset>' +
      '<fieldset><legend>Easing</legend><label class="fl">Arrival curve<select id="introEntranceEase"><option value="out">Fast deceleration</option><option value="soft">Soft</option><option value="linear">Linear</option><option value="custom">Custom cubic-bezier</option></select></label><div class="lab-easing" id="introEntranceBezier" data-select="introEntranceEase"></div><label class="fl">Dissolve curve<select id="introEase"><option value="soft">Soft dissolve</option><option value="out">Ease out</option><option value="linear">Linear</option><option value="custom">Custom cubic-bezier</option></select></label><div class="lab-easing" id="introBezier" data-select="introEase"></div></fieldset>' +
      '<label class="lab-code-label" for="introCode">Code for this configuration</label><textarea id="introCode" readonly spellcheck="false"></textarea><button type="button" class="btn lab-copy" id="introCopy">Copy code</button><p class="lab-copy-status" id="introCopyStatus" role="status"></p><button type="button" class="btn lab-reset" id="introReset">Reset recommended defaults</button><p class="lab-help">Click the preview or press a key outside this pane to skip.</p><p class="lab-help" id="introStorage"></p></div>';
    opener.id = "introLabOpen"; opener.type = "button"; opener.className = "btn"; opener.textContent = "Animation lab"; opener.hidden = true;
    opener.setAttribute("aria-controls", "introLab"); opener.setAttribute("aria-expanded", "true");
    document.body.append(opener, host);
    if (getComputedStyle(host).position !== "fixed") { host.remove(); opener.remove(); notify("Animation lab styles could not load. Reload the page and try again."); return; }
    document.body.classList.add("intro-lab-open");
    window.galleryIntro = intro;
    var $ = function (id) { return document.getElementById(id); };
    var presets = { soft: [.4, 0, .2, 1], out: [.16, 1, .3, 1], linear: [0, 0, 1, 1] };
    var curves = [{ key: "easing", select: "introEase", inputs: "introBezier" }, { key: "entranceEasing", select: "introEntranceEase", inputs: "introEntranceBezier" }], fingerprint = "", reviewRate = 0;
    api.fields.forEach(function (field) {
      var label = document.createElement("label"), text = document.createElement("span"), input = document.createElement("input");
      label.className = "lab-field"; text.textContent = field.label + " (" + field.unit + ")";
      input.type = "number"; input.id = "introField-" + field.key;
      if (field.min !== undefined) input.min = field.min;
      if (field.max !== undefined) input.max = field.max;
      input.step = field.unit === "ms" ? 1 : field.key === "endScale" ? field.step : "any";
      input.setAttribute("aria-describedby", "introLabError"); label.append(text, input);
      $(field.group === "entrance" ? "introEntrance" : field.unit === "ms" ? "introTiming" : "introMovement").appendChild(label);
    });
    curves.forEach(function (curve) { ["x1", "y1", "x2", "y2"].forEach(function (name, i) {
      var label = document.createElement("label"), input = document.createElement("input");
      label.textContent = name; input.type = "number"; input.min = 0; input.max = 1; input.step = .01; input.id = curve.inputs + i;
      input.setAttribute("aria-describedby", "introLabError"); label.appendChild(input); $(curve.inputs).appendChild(label);
    }); });
    function error(message) { $("introLabError").textContent = message || ""; $("introLabError").hidden = !message; }
    var compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 });
    function timeLabel(ms) {
      if (ms < 10000) return Math.round(ms) + " ms";
      if (ms < 60000) return (ms / 1000).toFixed(1) + " s";
      if (ms < 3600000) return Math.floor(ms / 60000) + "m " + ((ms % 60000) / 1000).toFixed(1) + "s";
      return compact.format(ms / 3600000) + " h";
    }
    function code() {
      var state = intro.snapshot();
      $("introCode").value = "window.galleryIntro.configure(" + JSON.stringify(state.config, null, 2) + ");\nwindow.galleryIntro.setPlaybackRate(" + state.playbackRate + ");\nwindow.galleryIntro.replay({ allowMotion: " + $("introAllowMotion").checked + " });";
    }
    function fill(config) {
      api.fields.forEach(function (field) { $("introField-" + field.key).value = config[field.key]; });
      curves.forEach(function (curve) {
        config[curve.key].forEach(function (v, i) { $(curve.inputs + i).value = v; });
        $(curve.select).value = Object.keys(presets).find(function (key) { return String(presets[key]) === String(config[curve.key]); }) || "custom";
      });
    }
    function read() {
      var config = {};
      curves.forEach(function (curve) { config[curve.key] = [0, 1, 2, 3].map(function (i) { return $(curve.inputs + i).valueAsNumber; }); });
      api.fields.forEach(function (field) { config[field.key] = $("introField-" + field.key).valueAsNumber; });
      return config;
    }
    function change(event) {
      try {
        var value = read();
        intro.configure(value); invalid = false; error(""); code(); $("introCopyStatus").textContent = "";
        host.querySelectorAll('[aria-invalid="true"]').forEach(function (input) { input.removeAttribute("aria-invalid"); });
      } catch (e) {
        invalid = true; intro.pause(); error(e.message + " The last valid configuration is still in use.");
        if (event && event.target.matches("input")) event.target.setAttribute("aria-invalid", "true");
      }
      $("introCopy").disabled = invalid; $("introReplay").disabled = invalid; $("introPlay").disabled = invalid;
    }
    host.querySelectorAll('input[type="number"]').forEach(function (input) {
      input.addEventListener("input", function (event) {
        if (input.closest(".lab-easing")) $(input.closest(".lab-easing").dataset.select).value = "custom";
        change(event);
      });
    });
    curves.forEach(function (curve) { $(curve.select).addEventListener("change", function () {
      var preset = presets[this.value]; if (!preset) return;
      preset.forEach(function (v, i) { $(curve.inputs + i).value = v; }); change();
    }); });
    function result(value) { error(value.ok ? "" : value.reason); }
    function motionOptions() { return { allowMotion: $("introAllowMotion").checked }; }
    $("introReplay").onclick = function () { result(intro.replay(motionOptions())); };
    $("introPlay").onclick = function () { if (intro.snapshot().status === "playing") intro.pause(); else result(intro.play(motionOptions())); };
    $("introTimeline").addEventListener("input", function () { result(intro.seek(this.valueAsNumber / 10000 * intro.snapshot().duration)); });
    $("introRate").addEventListener("change", function () {
      try { intro.setPlaybackRate(Number(this.value)); code(); }
      catch (e) { this.value = intro.snapshot().playbackRate; error(e.message); }
    });
    $("introAllowMotion").addEventListener("change", function () { if (!this.checked && intro.snapshot().reducedMotion) intro.cancel(); code(); });
    $("introReset").onclick = function () {
      fill(api.defaults); invalid = false; $("introAllowMotion").checked = false; intro.setPlaybackRate(1); change(); result(intro.seek(0));
    };
    $("introCopy").onclick = async function () {
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("Clipboard access is unavailable.");
        await navigator.clipboard.writeText($("introCode").value); $("introCopyStatus").textContent = "Code copied. It only changes this page when you run it.";
      } catch (e) {
        $("introCopyStatus").textContent = "Could not copy: " + e.message + " Select the code and copy it manually.";
        $("introCode").focus(); $("introCode").select();
      }
    };
    function close() { intro.cancel(); host.hidden = true; opener.hidden = false; opener.setAttribute("aria-expanded", "false"); document.body.classList.remove("intro-lab-open"); opener.focus({ preventScroll: true }); }
    $("introLabClose").onclick = close;
    opener.onclick = function () { host.hidden = false; opener.hidden = true; opener.setAttribute("aria-expanded", "true"); document.body.classList.add("intro-lab-open"); $("introLabClose").focus({ preventScroll: true }); };
    host.addEventListener("keydown", function (event) { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); } });
    fill(intro.snapshot().config); code();
    intro.subscribe(function (state) {
      var needsCode = state.playbackRate !== reviewRate, allowed = $("introAllowMotion").checked;
      reviewRate = state.playbackRate;
      var next = JSON.stringify(state.config);
      if (next !== fingerprint) {
        fingerprint = next;
        if (!invalid) fill(state.config);
        var rows = api.phases(state.config).map(function (phase) {
          var row = document.createElement("li"), name = document.createElement("span"), track = document.createElement("span"), bar = document.createElement("span"), time = document.createElement("small");
          name.textContent = phase.name; track.className = "lab-phase-track"; track.setAttribute("aria-hidden", "true"); bar.className = "lab-phase-bar";
          bar.style.left = phase.start / state.duration * 100 + "%"; bar.style.width = (phase.end - phase.start) / state.duration * 100 + "%";
          time.textContent = phase.start + " - " + phase.end + " ms"; track.appendChild(bar); row.append(name, track, time); return row;
        });
        $("introPhases").replaceChildren.apply($("introPhases"), rows); needsCode = true;
      }
      $("introRate").value = state.playbackRate;
      $("introDuration").textContent = timeLabel(state.duration); $("introDuration").title = state.duration + " ms";
      $("introTimeline").value = state.time / state.duration * 10000;
      $("introTimeline").setAttribute("aria-valuetext", Math.round(state.time) + " milliseconds of " + state.duration);
      $("introTime").textContent = timeLabel(state.time) + " / " + timeLabel(state.duration);
      $("introPlay").textContent = state.status === "playing" ? "Pause" : "Play";
      $("introState").textContent = state.status === "idle" ? "Ready after gallery loads" : state.status === "playing" ? "Playing" : state.status === "paused" ? "Paused" : "Gallery revealed";
      $("introFont").textContent = state.font === "Hanken Grotesk" ? "Hanken Grotesk" : "System type fallback";
      $("introMotionGroup").hidden = !state.reducedMotion;
      if (!state.reducedMotion) $("introAllowMotion").checked = false;
      if (needsCode || allowed !== $("introAllowMotion").checked) code();
      $("introStorage").textContent = state.storageNotice;
    });
  };
})();
