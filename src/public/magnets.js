(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GalleryMagnets = factory();
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";
  var items = ["sun", "star", "flower", "heart", "circle", "rainbow", "leaf"].map(function (id) {
    return Object.freeze({ id: id, file: id + ".svg", title: id + " magnet", w: 60, h: 60, image: "/magnets/" + id + ".svg" });
  });
  Object.freeze(items);
  function pick(random, count) {
    if (typeof random !== "function" || !Number.isInteger(count) || count < 0 || count > items.length) throw new Error("Choose a whole number of magnets from 0 to " + items.length + ".");
    var shuffled = items.slice();
    for (var i = shuffled.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1)), item = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = item;
    }
    return shuffled.slice(0, count);
  }
  return { items: items, pick: pick };
});
