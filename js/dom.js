// h('p', { class: 'x', onclick: fn }, 'text', node): text always goes in as text, never as HTML.
window.h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k === 'class' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
};
window.euros = (cents) => '€' + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);
