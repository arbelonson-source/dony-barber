/** Write an inline style only when it actually changed (avoids needless style invalidation every frame). */
export function css(el, prop, value) {
  const cache = el.__css || (el.__css = {});
  if (cache[prop] === value) return;
  cache[prop] = value;
  el.style[prop] = value;
}
