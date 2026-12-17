// A scrollable section list stays operable with a mouse, touch or arrow keys.
export function bindNavigation(strip) {
  const list = strip.querySelector(".sectionList");
  const [previous, next] = strip.querySelectorAll(".sectionStep");
  const horizontal = () => getComputedStyle(list).flexDirection === "row";
  function update() {
    const distance = list.scrollWidth - list.clientWidth;
    previous.disabled = list.scrollLeft <= 1;
    next.disabled = list.scrollLeft >= distance - 1;
  }
  function reveal() {
    const current = list.querySelector('[aria-current="page"]');
    if (current && horizontal()) {
      const bounds = list.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.left < bounds.left) list.scrollLeft += item.left - bounds.left - 4;
      else if (item.right > bounds.right - 16) list.scrollLeft += item.right - bounds.right + 16;
    }
    update();
  }
  function step(direction) {
    list.scrollBy({
      left: direction * Math.max(100, list.clientWidth * .75),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  function keydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = [...list.querySelectorAll("button:enabled")];
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const keys = horizontal() ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    const target = { [keys[0]]: index - 1, [keys[1]]: index + 1, Home: 0, End: buttons.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    buttons[(target + buttons.length) % buttons.length].focus();
  }
  previous.onclick = () => step(-1);
  next.onclick = () => step(1);
  list.addEventListener("scroll", update, { passive: true });
  list.addEventListener("keydown", keydown);
  const resize = new ResizeObserver(reveal);
  resize.observe(list);
  const changes = new MutationObserver(reveal);
  changes.observe(list, {childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"]});
  reveal();
  return () => {
    changes.disconnect();
    resize.disconnect();
    list.removeEventListener("scroll", update);
    list.removeEventListener("keydown", keydown);
    previous.onclick = next.onclick = null;
  };
}
