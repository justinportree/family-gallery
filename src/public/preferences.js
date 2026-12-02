(function () {
  "use strict";
  window.GalleryColors = function (options) {
    var enamel = window.GalleryEnamel, host = document.createElement("div");
    host.id = "colors"; host.className = "color-sheet"; host.hidden = true; host.tabIndex = -1;
    host.setAttribute("role", "dialog"); host.setAttribute("aria-modal", "true"); host.setAttribute("aria-labelledby", "colorTitle");
    host.innerHTML = '<div class="color-card"><header class="color-head"><h2 id="colorTitle">Fridge color</h2><button class="btn icon" type="button" id="colorClose" aria-label="Close fridge color"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>' +
      '<div class="color-body"><div class="color-sample" aria-hidden="true"></div><div id="colorPicker"></div>' +
      '<div class="color-error" id="colorError" hidden><p id="colorMessage" role="alert" tabindex="-1"></p><button class="btn" type="button" id="colorRetry">Try again</button></div></div>' +
      '<footer class="color-foot"><p id="colorStatus" role="status"></p><button class="btn" type="button" id="colorCancel">Cancel</button><button class="btn solid" type="button" id="colorSave">Save color</button></footer></div>';
    document.body.appendChild(host);
    function $(id) { return host.querySelector("#" + id); }
    var loading = false, saving = false, loaded = false, action = "load", request = null, version = 0;
    var picker = enamel.picker("account", "Choose enamel", function (value) {
      $("colorError").hidden = true; $("colorStatus").textContent = "";
      if (value) preview(value); controls();
    });
    $("colorPicker").appendChild(picker.element);
    function preview(value) { enamel.apply(host.querySelector(".color-sample"), value); options.preview(value); }
    function controls() {
      var busy = loading || saving;
      picker.disable(busy || !loaded);
      $("colorSave").disabled = busy || !loaded || !picker.get();
      $("colorClose").disabled = saving; $("colorCancel").disabled = saving; $("colorRetry").disabled = busy;
      if (busy) host.setAttribute("aria-busy", "true"); else host.removeAttribute("aria-busy");
    }
    async function perform(method, body) {
      var ctrl = new AbortController(); request = ctrl;
      var timeout = setTimeout(function () { ctrl.abort(); }, 15000);
      try {
        var response = await fetch("/api/preferences", {
          method: method, credentials: "same-origin", cache: "no-store", signal: ctrl.signal,
          headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined
        });
        if (response.status === 401) throw new Error("Your session expired. Sign in again in another tab, then try again.");
        var data;
        try { data = await response.json(); } catch (e) { throw new Error("The server returned an unreadable response. Try again."); }
        if (!response.ok) throw new Error(data.error || "The server could not save your preference. Try again.");
        if (!enamel.valid(data.fridgeColor)) throw new Error("The server returned an invalid color. Try again.");
        return enamel.normalize(data.fridgeColor);
      } finally { clearTimeout(timeout); if (request === ctrl) request = null; }
    }
    function failure(error, stage) {
      action = stage;
      $("colorMessage").textContent = (stage === "save" ? "Couldn't confirm your color was saved. " : "Couldn't load your saved color. ") +
        (error.name === "AbortError" ? "The request timed out. Check your connection and try again." : error.message);
      $("colorError").hidden = false; $("colorStatus").textContent = stage === "save" ? "Your draft is still here. Try saving again." : "Try again to load your account preference.";
      $("colorRetry").textContent = stage === "save" ? "Try saving again" : "Retry loading";
      $("colorMessage").focus({ preventScroll: true });
    }
    async function load() {
      var token = version; loading = true; loaded = false; controls(); $("colorError").hidden = true; $("colorStatus").textContent = "Loading your color...";
      try {
        var value = await perform("GET");
        if (token !== version) return;
        options.saved(value); picker.set(value); preview(value); loaded = true; $("colorStatus").textContent = "";
      } catch (e) { if (token === version) failure(e, "load"); }
      finally { if (token === version) { loading = false; controls(); } }
    }
    async function save() {
      if (saving || loading || !loaded || !picker.get()) return;
      saving = true; controls(); $("colorError").hidden = true; $("colorStatus").textContent = "Saving to your account...";
      try {
        var value = await perform("PUT", { fridgeColor: picker.get() });
        options.saved(value); saving = false; close(); options.notify("Fridge color saved to your account.");
      } catch (e) { saving = false; controls(); failure(e, "save"); }
    }
    function close() {
      if (host.hidden || saving) return;
      version++; if (request) request.abort(); loading = false; loaded = false;
      options.preview(options.current()); host.hidden = true; controls(); options.onModalChange(); options.returnFocus.focus({ preventScroll: true });
    }
    function open() {
      version++; picker.set(options.current()); preview(options.current()); host.hidden = false;
      host.querySelector(".color-body").scrollTop = 0; options.onModalChange(); $("colorClose").focus({ preventScroll: true }); load();
    }
    $("colorClose").onclick = close; $("colorCancel").onclick = close; $("colorSave").onclick = save;
    $("colorRetry").onclick = function () { if (action === "load") load(); else save(); };
    host.addEventListener("click", function (e) { if (e.target === host) close(); });
    host.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } });
    return { open: open, close: close };
  };
})();
