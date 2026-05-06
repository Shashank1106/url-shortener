const BASE = location.origin;
const SAMPLE_URLS = [
  'https://github.com/trending','https://stackoverflow.com/questions','https://news.ycombinator.com',
  'https://developer.mozilla.org/docs','https://docs.python.org/3/library','https://flask.palletsprojects.com',
  'https://en.wikipedia.org/wiki/Load_balancing','https://redis.io/docs/getting-started',
  'https://kubernetes.io/docs/concepts','https://www.cloudflare.com/learning/cdn/what-is-a-cdn',
  'https://aws.amazon.com/elasticloadbalancing','https://nginx.org/en/docs',
  'https://httpbin.org/get','https://jsonplaceholder.typicode.com/posts','https://api.github.com/users'
];

// ─── Shorten form ───
document.getElementById('shortenForm').addEventListener('submit', async e => {
  e.preventDefault();
  const url = document.getElementById('urlInput').value.trim();
  if (!url) return;
  const res = await fetch('/api/shorten', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})});
  const data = await res.json();
  if (data.error) { alert(data.error); return; }
  const link = `${BASE}/${data.short}`;
  const el = document.getElementById('shortLink');
  el.href = link; el.textContent = link;
  document.getElementById('metaPrimary').textContent = `Storage: ${data.primary}`;
  document.getElementById('metaReplicas').textContent = `Via: ${data.backend}`;
  document.getElementById('result').classList.add('show');
  document.getElementById('urlInput').value = '';
  refreshAll();
});

// ─── Simulate Traffic ───
let simRunning = false;
async function simulateTraffic() {
  if (simRunning) return;
  simRunning = true;
  const btn = document.getElementById('simBtn');
  const status = document.getElementById('simStatus');
  btn.disabled = true;
  for (let i = 0; i < 15; i++) {
    const url = SAMPLE_URLS[i % SAMPLE_URLS.length] + '/' + Date.now();
    status.textContent = `Sending request ${i+1}/15...`;
    status.style.color = 'var(--accent2)';
    try {
      await fetch('/api/shorten', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})});
    } catch(e) {}
    await refreshAll();
    await new Promise(r => setTimeout(r, 250));
  }
  status.textContent = '✓ 15 requests distributed across backends';
  status.style.color = 'var(--green2)';
  btn.disabled = false;
  simRunning = false;
}

// ─── Refresh ───
async function refreshAll() {
  try {
    const [urls, nodes, logs, cdn, traces, tp] = await Promise.all([
      fetch('/api/urls').then(r=>r.json()),
      fetch('/api/nodes').then(r=>r.json()),
      fetch('/api/logs').then(r=>r.json()),
      fetch('/api/cdn').then(r=>r.json()),
      fetch('/api/trace').then(r=>r.json()),
      fetch('/api/stats/throughput').then(r=>r.json())
    ]);
    renderTable(urls);
    renderNodes(nodes);
    renderLogs(logs);
    renderCDN(cdn);
    renderTraces(traces);
    renderThroughput(tp);
    renderHashRing(nodes);
  } catch(e) { console.error(e); }
}

function renderThroughput(tp) {
  document.getElementById('throughputVal').textContent = tp.req_per_sec;
}

function renderTable(urls) {
  const tb = document.getElementById('urlTable');
  if (!urls.length) { tb.innerHTML = '<tr><td colspan="3" class="empty-state">No URLs</td></tr>'; return; }
  tb.innerHTML = urls.map(u => `<tr>
    <td><a href="${BASE}/${u.short}" target="_blank">${u.short}</a></td>
    <td><span class="long-url" title="${u.long}">${u.long}</span></td>
    <td style="font-size:0.75rem;color:var(--text3)">${u.primary}</td>
  </tr>`).join('');
}

function renderNodes(nodes) {
  const total = nodes.backends.reduce((s,b) => s + b.requests, 0) || 1;
  document.getElementById('backendsGrid').innerHTML = nodes.backends.map(b => {
    const pct = Math.round(b.requests / total * 100);
    return `<div class="node-card backend">
      <div class="name">${b.name}</div>
      <div class="count">${b.requests}</div>
      <div class="label">requests handled</div>
      <div class="progress-wrap">
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="progress-pct">${pct}%</div>
      </div>
    </div>`;
  }).join('');

  document.getElementById('storageGrid').innerHTML = nodes.storage.map(n => `<div class="node-card storage" style="border-color:${n.active?'rgba(16,185,129,0.2)':'rgba(239,68,68,0.2)'}">
    <div class="name">${n.name}</div>
    <div class="status ${n.active?'up':'down'}">${n.active?'Online':'Offline'}</div>
    <div class="count">${n.records}</div>
    <div class="label">records stored</div>
    <div class="node-actions">
      ${n.active
        ? `<button class="danger" onclick="toggleNode('${n.name}','fail')">Simulate Fail</button>`
        : `<button onclick="toggleNode('${n.name}','recover')">Recover</button>`}
    </div>
  </div>`).join('');
}

function renderLogs(logs) {
  const box = document.getElementById('logBox');
  box.textContent = logs.length ? logs.join('\n') : 'Waiting for events…';
  box.scrollTop = box.scrollHeight;
}

function renderCDN(cdn) {
  document.getElementById('cdnHits').textContent = cdn.hits;
  document.getElementById('cdnMisses').textContent = cdn.misses;
  // Gauge
  const total = cdn.hits + cdn.misses;
  const rate = total ? Math.round(cdn.hits / total * 100) : 0;
  const circumference = 2 * Math.PI * 40;
  const offset = circumference - (rate / 100) * circumference;
  const gaugeColor = rate > 60 ? 'var(--green2)' : rate > 30 ? 'var(--orange)' : 'var(--red2)';
  document.getElementById('gaugeCircle').style.strokeDashoffset = offset;
  document.getElementById('gaugeCircle').style.stroke = gaugeColor;
  document.getElementById('gaugeText').textContent = rate + '%';
  document.getElementById('gaugeText').style.fill = gaugeColor;
  // Cache items
  const itemsEl = document.getElementById('cdnItems');
  if (!cdn.entries.length) {
    itemsEl.innerHTML = '<div class="empty-state" style="padding:1rem;">Cache is empty</div>';
  } else {
    itemsEl.innerHTML = cdn.entries.map(e => `
      <div style="display:flex;justify-content:space-between;padding:0.25rem 0;border-bottom:1px solid var(--border);">
        <span style="color:var(--accent3)">${e.short}</span>
        <span style="color:var(--text3)">ttl: ${e.expires_in}s</span>
      </div>
    `).join('');
  }
}

function renderTraces(traces) {
  const container = document.getElementById('traceLog');
  if (!traces.length) return;
  container.innerHTML = traces.map(t => `
    <div class="trace-item" style="animation:fadeUp 0.3s ease">
      <div class="trace-time">${t.time}</div>
      <div class="trace-url" style="color:${t.type==='SHORTEN'?'var(--accent2)':'var(--green2)'}">${t.url}</div>
      <div style="font-size:0.7rem;padding:2px 6px;border-radius:4px;background:var(--surface3);color:var(--text2);margin-right:0.5rem;">${t.type}</div>
      <div class="trace-path">
        ${t.path.map((step, idx) => `
          <div class="trace-step ${step.color}"><strong>${step.step}</strong> ${step.status}</div>
          ${idx < t.path.length - 1 ? '<div class="trace-arrow">→</div>' : ''}
        `).join('')}
      </div>
    </div>
  `).join('');
  // Animate architecture diagram based on latest trace
  animateArch(traces[0]);
}

function animateArch(trace) {
  document.querySelectorAll('.arch-node,.arch-arrow').forEach(el => el.classList.remove('active'));
  if (!trace || !trace.path) return;
  const steps = trace.path.map(p => p.step.toLowerCase());
  if (steps.includes('cdn')) document.getElementById('archCDN')?.classList.add('active');
  if (steps.includes('lb')) { document.getElementById('archLB')?.classList.add('active'); document.getElementById('arrowCdnLb')?.classList.add('active'); }
  if (steps.includes('backend')) { document.getElementById('archBackends')?.classList.add('active'); document.getElementById('arrowLbBe')?.classList.add('active'); document.getElementById('arrowBeStore')?.classList.add('active'); document.getElementById('archStorage')?.classList.add('active'); }
}

function renderHashRing(nodes) {
  const svg = document.getElementById('hashRingSvg');
  if (!svg) return;
  const cx = 100, cy = 100, r = 80;
  const storageNodes = nodes.storage || [];
  const colors = {'Storage-A': 'var(--cyan)', 'Storage-B': 'var(--purple)', 'Storage-C': 'var(--green2)'};
  let html = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="2" stroke-dasharray="4 4"/>`;
  storageNodes.forEach((n, i) => {
    const angle = (i / storageNodes.length) * 2 * Math.PI - Math.PI/2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    const color = colors[n.name] || 'var(--text)';
    html += `<circle cx="${x}" cy="${y}" r="10" fill="${n.active ? color : 'var(--red2)'}" opacity="${n.active ? 1 : 0.4}"/>`;
    html += `<text x="${x}" y="${y + 24}" text-anchor="middle" fill="var(--text2)" font-size="9" font-family="Inter">${n.name.replace('Storage-','')}</text>`;
    // Virtual nodes
    for (let v = 1; v < 3; v++) {
      const va = angle + (v * 0.4);
      const vx = cx + r * Math.cos(va);
      const vy = cy + r * Math.sin(va);
      html += `<circle cx="${vx}" cy="${vy}" r="4" fill="${n.active ? color : 'var(--red2)'}" opacity="${n.active ? 0.4 : 0.15}"/>`;
    }
  });
  html += `<text x="${cx}" y="${cy-5}" text-anchor="middle" fill="var(--text3)" font-size="10" font-weight="600" font-family="Inter">Hash</text>`;
  html += `<text x="${cx}" y="${cy+8}" text-anchor="middle" fill="var(--text3)" font-size="10" font-weight="600" font-family="Inter">Ring</text>`;
  svg.innerHTML = html;
}

async function purgeCDN() {
  await fetch('/api/cdn/purge', {method:'POST'});
  refreshAll();
}

async function toggleNode(name, action) {
  await fetch(`/api/node/${name}/${action}`, {method:'POST'});
  refreshAll();
}

// Initial load & Polling
refreshAll();
setInterval(refreshAll, 2000);
