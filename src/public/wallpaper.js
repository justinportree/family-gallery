(function () {
  "use strict";
  var COLORS = ["#e0412e", "#f3c314", "#2f9e57", "#2f56d4", "#7b4fc4"];
  var PRESETS = { desktop: [2560, 1440], phone: [1440, 3120] };
  function dimensions(width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 320 || width > 4096 || height > 4096 || width * height > 8500000) {
      throw new Error("Use whole-number sizes from 320 to 4096 pixels, up to 8.5 megapixels in total.");
    }
    return { width: width, height: height };
  }
  function layout(size, pieces, r, side, quiet, extras) {
    var W = 1000, H = W * size.height / size.width, margin = Math.min(W, H) * .035;
    var bottom = H * (H > W ? .09 : .06), reserve = quiet / 100;
    var area = { x: margin, y: margin, w: W - margin * 2, h: H - margin * 2 - bottom }, guides = [];
    if (side === "left" || side === "right") {
      var band = W * reserve;
      if (side === "left") area.x += band;
      area.w -= band;
      if (band) guides.push({ x: side === "left" ? 0 : W - band, y: 0, w: band, h: H - bottom, label: "Icons" });
    } else if (side === "top") {
      var top = H * reserve;
      area.y += top; area.h -= top;
      if (top) guides.push({ x: 0, y: 0, w: W, h: top, label: "Clock / widgets" });
    }
    guides.push({ x: 0, y: H - bottom, w: W, h: bottom, label: H > W ? "Lock-screen controls" : "Taskbar / dock" });
    var sum = pieces.reduce(function (n, p) { return n + p.sc * p.sc / p.ar; }, 0);
    var base = Math.sqrt(area.w * area.h * .52 / sum), ps = Math.max(.7, Math.min(1.4, base / 115));
    var items = pieces.map(function (p) {
      var rot = ((r() * 2 - 1) * 7) * Math.PI / 180, w = base * p.sc, h = w / p.ar;
      var rw = Math.abs(Math.cos(rot)) * w + Math.abs(Math.sin(rot)) * h + 26 * ps;
      var rh = Math.abs(Math.sin(rot)) * w + Math.abs(Math.cos(rot)) * h + 26 * ps;
      var fit = Math.min(1, area.w / rw, area.h / rh);
      return { piece: p, w: w * fit, h: h * fit, rw: rw * fit, rh: rh * fit, rot: rot, ps: ps * fit };
    });
    if (extras) {
      if (!window.GalleryMagnets) throw new Error("Magnet tools could not load. Reload the page, or turn off Extra magnets.");
      var compact = H > W, ms = compact ? .72 : 1;
      window.GalleryMagnets.pick(r, compact ? 5 : 7).forEach(function (magnet) {
        var rot = (r() * 2 - 1) * .24, w = magnet.w * ps * ms, h = magnet.h * ps * ms;
        var rw = Math.abs(Math.cos(rot)) * w + Math.abs(Math.sin(rot)) * h + 12 * ps;
        var rh = Math.abs(Math.sin(rot)) * w + Math.abs(Math.cos(rot)) * h + 12 * ps;
        var fit = Math.min(1, area.w / rw, area.h / rh);
        items.push({ prop: magnet, w: w * fit, h: h * fit, rw: rw * fit, rh: rh * fit, rot: rot, ps: ps * fit });
      });
    }
    var placed = [];
    items.sort(function (a, b) { return b.rw * b.rh - a.rw * a.rh; }).forEach(function (it) {
      var best, score = -Infinity;
      for (var n = 0; n < 100; n++) {
        var x = area.x + it.rw / 2 + r() * Math.max(0, area.w - it.rw);
        var y = area.y + it.rh / 2 + r() * Math.max(0, area.h - it.rh);
        var s = 0, nearest = Infinity;
        placed.forEach(function (q) {
          var overlap = Math.max(0, (it.rw + q.rw) / 2 - Math.abs(x - q.x)) * Math.max(0, (it.rh + q.rh) / 2 - Math.abs(y - q.y));
          s -= overlap * 4;
          nearest = Math.min(nearest, Math.hypot(x - q.x, y - q.y));
        });
        s += nearest === Infinity ? 0 : nearest;
        if (s > score) { score = s; best = { x: x, y: y }; }
      }
      it.x = best.x; it.y = best.y; placed.push(it);
    });
    return { w: W, h: H, items: items.filter(function (p) { return p.piece; }).concat(items.filter(function (p) { return p.prop; })), guides: guides, ps: ps };
  }
  function shadow(c, scale, blur, y, color) {
    c.shadowBlur = blur * scale; c.shadowOffsetX = 0; c.shadowOffsetY = y * scale; c.shadowColor = color;
  }
  function magnet(c, x, y, radius, color, scale) {
    shadow(c, scale, 4, 2, "rgba(0,0,0,.35)");
    c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fillStyle = color; c.fill();
    shadow(c, scale, 0, 0, "transparent");
    var g = c.createRadialGradient(x - radius * .4, y - radius * .4, 0, x, y, radius);
    g.addColorStop(0, "rgba(255,255,255,.5)"); g.addColorStop(.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.28)");
    c.fillStyle = g; c.fill();
  }
  async function image(piece, signal) {
    var url = new URL(piece.image, location.href);
    var recovery = piece.decoration ? "Retry preview or turn off Extra magnets." : "Retry preview or deselect it.";
    if (url.origin !== location.origin && !(url.protocol === "data:" && url.href.startsWith("data:image/"))) {
      throw new Error("This image is not on the gallery's private image path. It cannot be exported.");
    }
    var response;
    try { response = await fetch(url.href, { credentials: "same-origin", cache: "no-cache", signal: signal }); }
    catch (e) { if (signal.aborted) throw e; throw new Error('Could not load "' + piece.title + '". Check your connection and retry preview.'); }
    if (response.status === 401) throw new Error("Your session has expired. Sign in again in another tab, then retry preview.");
    if (!response.ok) throw new Error('Could not load "' + piece.title + '" (' + response.status + "). " + recovery);
    var blob = await response.blob(), source = URL.createObjectURL(blob), img = new Image();
    try {
      await new Promise(function (resolve, reject) {
        function abort() { reject(new DOMException("Canceled", "AbortError")); }
        signal.addEventListener("abort", abort, { once: true });
        img.onload = function () { signal.removeEventListener("abort", abort); resolve(); };
        img.onerror = function () { signal.removeEventListener("abort", abort); reject(new Error('Could not decode "' + piece.title + '". ' + recovery)); };
        if (signal.aborted) abort(); else img.src = source;
      });
      return { img: img, release: function () { img.src = ""; URL.revokeObjectURL(source); } };
    } catch (e) { img.src = ""; URL.revokeObjectURL(source); throw e; }
  }
  function resourceError() {
    var error = new Error("This browser could not create the image at this size. Try a smaller size or fewer drawings.");
    error.smaller = true; return error;
  }
  function abortable(promise, signal) {
    return new Promise(function (resolve, reject) {
      function abort() { reject(new DOMException("Canceled", "AbortError")); }
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      promise.then(function (value) { signal.removeEventListener("abort", abort); resolve(value); }, function (e) { signal.removeEventListener("abort", abort); reject(e); });
    });
  }
  async function draw(canvas, scene, width, height, signal) {
    var c;
    try { canvas.width = width; canvas.height = height; c = canvas.getContext("2d", { alpha: false }); }
    catch (e) { throw resourceError(); }
    if (!c) throw resourceError();
    var scale = width / scene.w;
    c.setTransform(scale, 0, 0, height / scene.h, 0, 0);
    window.GalleryEnamel.paint(c, scene.w, scene.h, scene.color);
    for (var i = 0; i < scene.items.length; i++) {
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      var it = scene.items[i], loaded = await image(it.piece || Object.assign({ decoration: true }, it.prop), signal);
      c.save(); c.translate(it.x, it.y); c.rotate(it.rot);
      try {
        if (it.piece) {
          var p = it.piece;
          shadow(c, scale, p.object ? 5 : 14, p.object ? 3 : 6, "rgba(10,25,30,.3)");
          if (!p.object) { c.fillStyle = "#fffef9"; c.fillRect(-it.w / 2, -it.h / 2, it.w, it.h); shadow(c, scale, 0, 0, "transparent"); }
          c.drawImage(loaded.img, -it.w / 2, -it.h / 2, it.w, it.h);
          shadow(c, scale, 0, 0, "transparent");
          magnet(c, -it.w / 2 + it.w * (p.mag ? p.mag.x / 100 : .5), -it.h / 2 + (p.mag ? it.h * p.mag.y / 100 : 2 * it.ps), 9 * it.ps, COLORS[p.mc], scale);
        } else {
          shadow(c, scale, 3 * it.ps, 2 * it.ps, "rgba(10,25,30,.32)");
          c.drawImage(loaded.img, -it.w / 2, -it.h / 2, it.w, it.h);
        }
      } finally { c.restore(); if (loaded) loaded.release(); }
    }
    try { if (c.getImageData(0, 0, 1, 1).data[3] !== 255) throw resourceError(); }
    catch (e) {
      if (e.name === "SecurityError") throw new Error("The browser cannot read this image for export. Use images from the gallery's private image path.");
      throw resourceError();
    }
  }

  window.GalleryWallpaper = function (options) {
    var host = document.createElement("div");
    host.id = "wallpaper"; host.className = "wallpaper"; host.hidden = true;
    host.setAttribute("role", "dialog"); host.setAttribute("aria-modal", "true"); host.setAttribute("aria-labelledby", "wpTitle"); host.tabIndex = -1;
    host.innerHTML = '<div class="wp-card"><header class="wp-head"><h2 id="wpTitle">Make wallpaper</h2><button type="button" class="btn icon" id="wpClose" aria-label="Close wallpaper"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>' +
      '<div class="wp-body"><div class="wp-stage"><div class="wp-image" id="wpImage" hidden><canvas id="wpCanvas" role="img" aria-label="Wallpaper preview, without app controls"></canvas><div id="wpGuides" aria-hidden="true"></div></div><p class="note">Guides are only in this preview. Clock, widgets, notifications and cropping vary by device.</p><button type="button" class="btn" id="wpShuffle">Shuffle layout</button></div>' +
      '<div class="wp-controls"><label class="fl">Format<select id="wpFormat"><option value="desktop">Desktop - 2560 x 1440</option><option value="phone">Phone - 1440 x 3120</option><option value="custom">Custom size</option></select></label>' +
      '<div class="wp-size" id="wpSize" hidden><label class="fl">Width (pixels)<input id="wpWidth" type="number" min="320" max="4096" step="1" inputmode="numeric" aria-describedby="wpLimits"></label><label class="fl">Height (pixels)<input id="wpHeight" type="number" min="320" max="4096" step="1" inputmode="numeric" aria-describedby="wpLimits"></label></div><p class="note" id="wpLimits">320-4096 pixels per side, up to 8.5 megapixels. Larger is not always sharper.</p>' +
      '<fieldset><legend>Breathing room</legend><label class="fl">Keep space clear<select id="wpSide"><option value="left">Left - desktop icons</option><option value="right">Right - desktop icons</option><option value="top">Top - clock and widgets</option><option value="none">No extra quiet space</option></select></label><div class="wp-range"><label for="wpQuiet">Quiet space</label><output id="wpAmount" for="wpQuiet"></output><input id="wpQuiet" type="range" min="0" max="45" step="1" aria-describedby="wpAmount"></div><label class="wp-check"><input id="wpShowGuides" type="checkbox" checked>Show placement guides</label><label class="wp-check"><input id="wpExtras" type="checkbox">Extra magnets</label></fieldset>' +
      '<fieldset><legend>Choose drawings</legend><div class="wp-picker-actions"><p id="wpCount" role="status"></p><button type="button" class="btn" id="wpClear">Clear selection</button></div><div class="wp-picker" id="wpPicker"></div><p class="note">Starts with your current fridge. Format and shuffle keep your choices.</p></fieldset>' +
      '<div class="wp-error" id="wpError" hidden><p id="wpErrorText" role="alert"></p><div class="wp-recovery"><button type="button" class="btn" id="wpRetry">Retry preview</button><button type="button" class="btn" id="wpSmaller" hidden>Use smaller size</button></div></div>' +
      '<p class="note">Create an image, then save it and set it as wallpaper in your device settings. This does not apply wallpaper automatically. Downloaded images no longer require gallery sign-in and may be visible on a locked screen or backed up by your photo app.</p></div></div>' +
      '<footer class="wp-foot"><p id="wpStatus" role="status"></p><button type="button" class="btn solid" id="wpCreate">Create PNG</button><div class="wp-files" id="wpFiles" hidden><a class="btn solid" id="wpDownload">Download PNG</a><button type="button" class="btn" id="wpShare" hidden>Share / save</button><a class="btn" id="wpView" target="_blank" rel="noopener">View image</a></div></footer></div>';
    document.body.appendChild(host);
    function $(id) { return host.querySelector("#" + id); }
    var draft = null, scene = null, version = 0, controller = null, timer = null, output = null, file = null, busy = false;
    var colorPicker = window.GalleryEnamel.picker("wallpaper", "Wallpaper color", function (value) { if (draft) { draft.color = value; update(); } });
    var colorNote = document.createElement("p"); colorNote.className = "note"; colorNote.textContent = "Only this image. Your saved fridge color stays unchanged.";
    host.querySelector(".wp-controls").insertBefore(colorNote, host.querySelector(".wp-controls > fieldset"));
    host.querySelector(".wp-controls").insertBefore(colorPicker.element, colorNote);
    function revoke() {
      if (output) URL.revokeObjectURL(output);
      output = null; file = null; $("wpDownload").removeAttribute("href"); $("wpView").removeAttribute("href");
      $("wpFiles").hidden = true; $("wpCreate").hidden = false;
    }
    function size() { return dimensions($("wpWidth").valueAsNumber, $("wpHeight").valueAsNumber); }
    function controls() {
      host.querySelectorAll(".wp-controls input, .wp-controls select, #wpClear").forEach(function (e) { e.disabled = busy; });
      colorPicker.disable(busy);
      $("wpQuiet").disabled = busy || $("wpSide").value === "none";
      $("wpShuffle").disabled = busy || !draft || !draft.selected.size;
      $("wpCreate").disabled = busy || !scene;
      $("wpRetry").disabled = busy;
      $("wpSmaller").disabled = busy;
    }
    function guides() {
      $("wpGuides").replaceChildren();
      if (!scene || !$("wpShowGuides").checked) return;
      scene.guides.forEach(function (g) {
        var el = document.createElement("div"), text = document.createElement("span");
        el.className = "wp-guide"; text.textContent = g.label; el.appendChild(text);
        el.style.cssText = "left:" + g.x / scene.w * 100 + "%;top:" + g.y / scene.h * 100 + "%;width:" + g.w / scene.w * 100 + "%;height:" + g.h / scene.h * 100 + "%";
        $("wpGuides").appendChild(el);
        if (text.getBoundingClientRect().height > el.clientHeight - 8 || text.getBoundingClientRect().width > el.clientWidth - 8) text.hidden = true;
      });
    }
    function failure(e) {
      $("wpErrorText").textContent = e.message || "The image could not be prepared. Retry preview.";
      $("wpError").hidden = false;
      $("wpSmaller").hidden = !e.smaller || Math.min($("wpWidth").valueAsNumber, $("wpHeight").valueAsNumber) <= 320;
      $("wpStatus").textContent = file ? "PNG ready. Use Download PNG or View image." : "Image not ready. Check the message above.";
      if (busy) { $("wpErrorText").tabIndex = -1; $("wpErrorText").focus(); }
    }
    async function prepare(token) {
      var ctrl = new AbortController(), timedOut = false;
      controller = ctrl;
      var deadline = setTimeout(function () { timedOut = true; ctrl.abort(); }, 30000);
      try {
        var s = size(), selected = draft.pieces.filter(function (p) { return draft.selected.has(p.id); });
        if (!draft.color) throw new Error("Check the custom wallpaper color, then retry preview.");
        if (!selected.length) { $("wpStatus").textContent = draft.pieces.length ? "Choose at least one drawing." : "No drawings yet. Close this sheet and add a drawing first."; return; }
        var next = layout(s, selected, options.rng(draft.seed), $("wpSide").value, +$("wpQuiet").value, $("wpExtras").checked);
        next.color = draft.color;
        var scale = Math.min(1, 1000 / Math.max(s.width, s.height));
        await draw($("wpCanvas"), next, Math.round(s.width * scale), Math.round(s.height * scale), ctrl.signal);
        if (token !== version) return;
        scene = next; draft.size = s;
        $("wpImage").hidden = false; guides();
        $("wpStatus").textContent = s.width + " x " + s.height + " pixels - preview ready";
      } catch (e) {
        if (token === version) {
          failure(timedOut ? new Error("Artwork loading timed out. Check your connection and retry preview.") : e);
          ctrl.abort();
        }
      } finally {
        clearTimeout(deadline);
        if (controller === ctrl) controller = null;
        if (token === version) { host.removeAttribute("aria-busy"); controls(); }
      }
    }
    function update() {
      version++; if (controller) controller.abort(); clearTimeout(timer);
      revoke(); scene = null; $("wpImage").hidden = true; $("wpError").hidden = true;
      $("wpAmount").textContent = $("wpSide").value === "none" ? "off" : $("wpQuiet").value + "%";
      $("wpCount").textContent = draft.selected.size + " of " + draft.pieces.length + " selected" + (draft.selected.size > 24 ? " - drawings will be small" : "");
      $("wpStatus").textContent = "Preparing preview...";
      host.setAttribute("aria-busy", "true"); controls();
      var token = version; timer = setTimeout(function () { prepare(token); }, 140);
    }
    function setFormat() {
      var preset = PRESETS[$("wpFormat").value];
      $("wpSize").hidden = !!preset;
      if (preset) {
        $("wpWidth").value = preset[0]; $("wpHeight").value = preset[1];
        $("wpSide").value = $("wpFormat").value === "phone" ? "top" : "left";
        $("wpQuiet").value = $("wpFormat").value === "phone" ? 28 : 18;
      }
      update();
    }
    async function create() {
      if (!scene || busy) return;
      busy = true; controls(); $("wpError").hidden = true; $("wpStatus").textContent = "Creating PNG...";
      var token = version, ctrl = new AbortController(), canvas = document.createElement("canvas"), timedOut = false;
      controller = ctrl;
      var deadline = setTimeout(function () { timedOut = true; ctrl.abort(); }, 45000);
      try {
        await draw(canvas, scene, draft.size.width, draft.size.height, ctrl.signal);
        if (token !== version) return;
        var blob;
        try { blob = await abortable(options.toBlob(canvas, "image/png"), ctrl.signal); }
        catch (e) { throw resourceError(); }
        if (token !== version) return;
        if (ctrl.signal.aborted) throw new Error("Image creation timed out. Try a smaller size.");
        var name = "gallery-wallpaper-" + draft.size.width + "x" + draft.size.height + ".png";
        file = new File([blob], name, { type: "image/png" }); output = URL.createObjectURL(file);
        $("wpDownload").href = output; $("wpDownload").download = name; $("wpView").href = output;
        $("wpShare").hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
        $("wpFiles").hidden = false; $("wpCreate").hidden = true;
        $("wpStatus").textContent = "PNG ready. Download, or open View image to save on your phone. Set wallpaper in device settings.";
        $("wpDownload").focus({ preventScroll: true });
      } catch (e) {
        if (token === version) {
          if (timedOut) { e = resourceError(); e.message = "Image creation timed out. Try a smaller size or fewer drawings."; }
          failure(e); ctrl.abort();
        }
      } finally {
        clearTimeout(deadline); canvas.width = 0; canvas.height = 0;
        if (controller === ctrl) controller = null;
        if (token === version) { busy = false; controls(); }
      }
    }
    function close() {
      if (host.hidden) return;
      version++; clearTimeout(timer); if (controller) controller.abort();
      controller = null; busy = false; revoke(); scene = null; draft = null;
      $("wpCanvas").width = 0; $("wpCanvas").height = 0; $("wpPicker").replaceChildren();
      host.hidden = true; host.removeAttribute("aria-busy"); options.onModalChange(); options.returnFocus.focus({ preventScroll: true });
    }
    function open() {
      var selected = new Set(options.getShown().map(function (p) { return p.id; }));
      draft = { color: options.getColor(), seed: Date.now() % 1000000, selected: selected, pieces: options.getPieces().map(function (p) {
        return { id: p.id, title: p.t || p.title, image: p.image, ar: p.ar, sc: p.sc, mc: p.mc, object: p.obj, mag: p.mag ? { x: p.mag.x, y: p.mag.y } : null };
      }) };
      colorPicker.set(draft.color);
      $("wpPicker").replaceChildren();
      draft.pieces.forEach(function (p) {
        var label = document.createElement("label"), input = document.createElement("input"), img = document.createElement("img"), text = document.createElement("span");
        label.className = "wp-piece"; input.type = "checkbox"; input.checked = selected.has(p.id);
        input.value = p.id; input.setAttribute("aria-label", "Include " + p.title);
        img.alt = ""; img.loading = "lazy"; img.src = p.image; text.textContent = p.title;
        label.append(input, img, text); $("wpPicker").appendChild(label);
      });
      $("wpExtras").checked = false; $("wpShowGuides").checked = true;
      $("wpFormat").value = innerWidth <= 600 ? "phone" : "desktop";
      host.hidden = false; options.onModalChange(); $("wpClose").focus({ preventScroll: true });
      host.querySelector(".wp-body").scrollTop = 0; setFormat();
    }
    $("wpClose").addEventListener("click", close);
    host.addEventListener("click", function (e) { if (e.target === host) close(); });
    host.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } });
    $("wpFormat").addEventListener("change", setFormat);
    ["wpWidth", "wpHeight", "wpSide", "wpQuiet", "wpExtras"].forEach(function (id) { $(id).addEventListener(id === "wpSide" || id === "wpExtras" ? "change" : "input", update); });
    $("wpShowGuides").addEventListener("change", guides);
    window.addEventListener("resize", function () { if (!host.hidden) guides(); });
    $("wpPicker").addEventListener("change", function (e) {
      if (e.target.type !== "checkbox") return;
      if (e.target.checked) draft.selected.add(e.target.value); else draft.selected.delete(e.target.value);
      update();
    });
    $("wpClear").addEventListener("click", function () { draft.selected.clear(); $("wpPicker").querySelectorAll("input").forEach(function (e) { e.checked = false; }); update(); });
    $("wpShuffle").addEventListener("click", function () { draft.seed++; update(); });
    $("wpRetry").addEventListener("click", update);
    $("wpSmaller").addEventListener("click", function () {
      var s = size(), factor = Math.max(.5, 320 / Math.min(s.width, s.height));
      $("wpFormat").value = "custom"; $("wpSize").hidden = false;
      $("wpWidth").value = Math.round(s.width * factor); $("wpHeight").value = Math.round(s.height * factor); update();
    });
    $("wpCreate").addEventListener("click", create);
    $("wpDownload").addEventListener("click", function () { $("wpStatus").textContent = "Download requested. Check Downloads; on a phone, use View image or Share / save if needed."; });
    $("wpShare").addEventListener("click", async function () {
      if (!file) return;
      var token = version;
      try { await navigator.share({ files: [file] }); if (token === version) $("wpStatus").textContent = "Image handed to your device's share sheet. Use device settings to apply wallpaper."; }
      catch (e) {
        if (token !== version) return;
        if (e.name === "AbortError") $("wpStatus").textContent = "Share canceled. Your image is still ready.";
        else failure(new Error("Sharing is unavailable. Use Download PNG or View image, then save it from your browser."));
      }
    });
    return { open: open, close: close };
  };
})();
