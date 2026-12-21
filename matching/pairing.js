// Best possible set of pairs in a mixed crowd: a maximum-weight matching on a general
// graph (Edmonds' blossom algorithm, O(n³)). A plain two-sided method won't do, because
// queer and straight guests share one pool. Variable names follow the usual write-ups.

/**
 * @param {number} n number of people, indexed 0..n-1
 * @param {(a: number, b: number) => number} weight positive integer if a and b may be paired, else 0
 * @returns {number[]} each person's partner, or -1. The total weight is the highest possible.
 */
export function maxWeightMatching(n, weight) {
  const size = 2 * n + 2; // 1..n are people, n+1.. are blossoms (odd groups handled as one)
  const none = { u: 0, v: 0, w: 0 };
  const g = Array.from({ length: size }, () => new Array(size).fill(none));
  const lab = new Array(size).fill(0);
  const match = new Array(size).fill(0);
  const slack = new Array(size).fill(0);
  const st = new Array(size).fill(0);
  const pa = new Array(size).fill(0);
  const S = new Array(size).fill(-1);
  const vis = new Array(size).fill(0);
  const flo = Array.from({ length: size }, () => []);
  const from = Array.from({ length: size }, () => new Array(n + 1).fill(0));
  let top = n;
  let stamp = 0;
  let queue = [];

  const delta = (e) => lab[e.u] + lab[e.v] - 2 * e.w;

  function updateSlack(u, x) {
    if (!slack[x] || delta(g[u][x]) < delta(g[slack[x]][x])) slack[x] = u;
  }
  function setSlack(x) {
    slack[x] = 0;
    for (let u = 1; u <= n; u++) {
      if (g[u][x].w > 0 && st[u] !== x && S[st[u]] === 0) updateSlack(u, x);
    }
  }
  function push(x) {
    if (x <= n) queue.push(x);
    else flo[x].forEach(push);
  }
  function setSt(x, b) {
    st[x] = b;
    if (x > n) flo[x].forEach((y) => setSt(y, b));
  }
  function evenPosition(b, x) {
    const at = flo[b].indexOf(x);
    if (at % 2 === 0) return at;
    flo[b] = [flo[b][0], ...flo[b].slice(1).reverse()];
    return flo[b].length - at;
  }
  function setMatch(u, v) {
    const e = g[u][v];
    match[u] = e.v;
    if (u <= n) return;
    const x = from[u][e.u];
    const at = evenPosition(u, x);
    for (let i = 0; i < at; i++) setMatch(flo[u][i], flo[u][i ^ 1]);
    setMatch(x, v);
    flo[u] = [...flo[u].slice(at), ...flo[u].slice(0, at)];
  }
  function augment(u, v) {
    for (;;) {
      const next = st[match[u]];
      setMatch(u, v);
      if (!next) return;
      setMatch(next, st[pa[next]]);
      u = st[pa[next]];
      v = next;
    }
  }
  function commonAncestor(u, v) {
    stamp++;
    while (u || v) {
      if (u) {
        if (vis[u] === stamp) return u;
        vis[u] = stamp;
        u = st[match[u]];
        if (u) u = st[pa[u]];
      }
      [u, v] = [v, u];
    }
    return 0;
  }
  function addBlossom(u, root, v) {
    let b = n + 1;
    while (b <= top && st[b]) b++;
    if (b > top) top++;
    lab[b] = 0;
    S[b] = 0;
    match[b] = match[root];
    const branch = (x) => {
      const path = [];
      while (x !== root) {
        const y = st[match[x]];
        path.push(x, y);
        push(y);
        x = st[pa[y]];
      }
      return path;
    };
    flo[b] = [root, ...branch(u).reverse(), ...branch(v)];
    setSt(b, b);
    for (let x = 1; x <= top; x++) g[b][x] = g[x][b] = none;
    from[b].fill(0);
    for (const part of flo[b]) {
      for (let x = 1; x <= top; x++) {
        if (g[part][x].w > 0 && (g[b][x].w === 0 || delta(g[part][x]) < delta(g[b][x]))) {
          g[b][x] = g[part][x];
          g[x][b] = g[x][part];
        }
      }
      for (let x = 1; x <= n; x++) if (from[part][x]) from[b][x] = part;
    }
    setSlack(b);
  }
  function expandBlossom(b) {
    flo[b].forEach((x) => setSt(x, x));
    const x = from[b][g[b][pa[b]].u];
    const at = evenPosition(b, x);
    for (let i = 0; i < at; i += 2) {
      const a = flo[b][i];
      const c = flo[b][i + 1];
      pa[a] = g[c][a].u;
      S[a] = 1;
      S[c] = 0;
      slack[a] = 0;
      setSlack(c);
      push(c);
    }
    S[x] = 1;
    pa[x] = pa[b];
    for (let i = at + 1; i < flo[b].length; i++) {
      S[flo[b][i]] = -1;
      setSlack(flo[b][i]);
    }
    st[b] = 0;
  }
  function useEdge(e) {
    const u = st[e.u];
    const v = st[e.v];
    if (S[v] === -1) {
      pa[v] = e.u;
      S[v] = 1;
      const next = st[match[v]];
      slack[v] = slack[next] = 0;
      S[next] = 0;
      push(next);
    } else if (S[v] === 0) {
      const root = commonAncestor(u, v);
      if (!root) {
        augment(u, v);
        augment(v, u);
        return true;
      }
      addBlossom(u, root, v);
    }
    return false;
  }
  // One round: finds one more pair, or returns false when nothing improves the total.
  function improve() {
    S.fill(-1);
    slack.fill(0);
    queue = [];
    for (let x = 1; x <= top; x++) {
      if (st[x] === x && !match[x]) {
        pa[x] = 0;
        S[x] = 0;
        push(x);
      }
    }
    if (!queue.length) return false;
    for (;;) {
      for (let i = 0; i < queue.length; i++) {
        const u = queue[i];
        if (S[st[u]] === 1) continue;
        for (let v = 1; v <= n; v++) {
          if (g[u][v].w > 0 && st[u] !== st[v]) {
            if (delta(g[u][v]) === 0) {
              if (useEdge(g[u][v])) return true;
            } else updateSlack(u, st[v]);
          }
        }
      }
      let d = Infinity;
      for (let b = n + 1; b <= top; b++) if (st[b] === b && S[b] === 1) d = Math.min(d, lab[b] / 2);
      for (let x = 1; x <= top; x++) {
        if (st[x] !== x || !slack[x]) continue;
        if (S[x] === -1) d = Math.min(d, delta(g[slack[x]][x]));
        else if (S[x] === 0) d = Math.min(d, delta(g[slack[x]][x]) / 2);
      }
      for (let u = 1; u <= n; u++) {
        if (S[st[u]] === 0) {
          if (lab[u] <= d) return false;
          lab[u] -= d;
        } else if (S[st[u]] === 1) lab[u] += d;
      }
      for (let b = n + 1; b <= top; b++) {
        if (st[b] !== b) continue;
        if (S[b] === 0) lab[b] += 2 * d;
        else if (S[b] === 1) lab[b] -= 2 * d;
      }
      queue = [];
      for (let x = 1; x <= top; x++) {
        if (st[x] === x && slack[x] && st[slack[x]] !== x && delta(g[slack[x]][x]) === 0) {
          if (useEdge(g[slack[x]][x])) return true;
        }
      }
      for (let b = n + 1; b <= top; b++) {
        if (st[b] === b && S[b] === 1 && lab[b] === 0) expandBlossom(b);
      }
    }
  }

  let highest = 0;
  for (let u = 1; u <= n; u++) {
    st[u] = u;
    from[u][u] = u;
    for (let v = 1; v <= n; v++) {
      const w = u === v ? 0 : weight(u - 1, v - 1);
      if (w > 0) g[u][v] = { u, v, w };
      highest = Math.max(highest, w);
    }
  }
  for (let u = 1; u <= n; u++) lab[u] = highest;
  while (improve());
  return Array.from({ length: n }, (_, i) => match[i + 1] - 1);
}
