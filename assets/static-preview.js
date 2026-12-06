/* Static-preview helper for screenshots and reduced-motion previews. */
(function () {
  var params = new URLSearchParams(window.location.search);
  if (!params.has("static") || !window.location.hash) return;
  var id = window.location.hash.slice(1);
  var tries = 0;
  function jump() {
    var el = document.getElementById(id);
    if (el) {
      var root = document.documentElement;
      var previous = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY);
      root.style.scrollBehavior = previous;
      return;
    }
    if (tries++ < 200) window.setTimeout(jump, 16);
  }
  jump();
})();