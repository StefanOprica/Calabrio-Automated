// popup.js

let parsedAgents = [];
let isRunning = false;

// ── Elements ──────────────────────────────────────────────
const dropZone     = document.getElementById('dropZone');
const csvInput     = document.getElementById('csvInput');
const fileInfo     = document.getElementById('fileInfo');
const fileName     = document.getElementById('fileName');
const rowCount     = document.getElementById('rowCount');
const clearFile    = document.getElementById('clearFile');
const previewWrap  = document.getElementById('previewWrap');
const previewHead  = document.getElementById('previewHead');
const previewBody  = document.getElementById('previewBody');
const speedSlider  = document.getElementById('speedSlider');
const speedVal     = document.getElementById('speedVal');
const btnStart     = document.getElementById('btnStart');
const btnStop      = document.getElementById('btnStop');
const progressSec  = document.getElementById('progressSection');
const progressFill = document.getElementById('progressFill');
const statusDot    = document.getElementById('statusDot');
const statusText   = document.getElementById('statusText');
const doneCount    = document.getElementById('doneCount');
const totalCount   = document.getElementById('totalCount');
const logWrap      = document.getElementById('logWrap');

// ── Drag & drop ───────────────────────────────────────────
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});
csvInput.addEventListener('change', () => { if (csvInput.files[0]) handleFile(csvInput.files[0]); });
clearFile.addEventListener('click', resetFile);

// ── Speed slider ──────────────────────────────────────────
speedSlider.addEventListener('input', () => {
  speedVal.textContent = (speedSlider.value / 1000).toFixed(1) + 's';
});

// ── CSV Parsing ───────────────────────────────────────────
function handleFile(file) {
  if (!file.name.endsWith('.csv')) { alert('Please upload a .csv file.'); return; }
  const reader = new FileReader();
  reader.onload = e => {
    const text = e.target.result;
    const result = parseCSV(text);
    if (!result || result.length === 0) { alert('CSV appears empty or invalid.'); return; }
    parsedAgents = result;
    showFileLoaded(file.name, result);
  };
  reader.readAsText(file);
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitCSVLine(lines[i]);
    if (vals.length < 2) continue;
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (vals[idx] || '').trim().replace(/^"|"$/g, ''); });
    rows.push(obj);
  }
  return rows;
}

function splitCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') { inQuotes = !inQuotes; }
    else if (line[i] === ',' && !inQuotes) { result.push(current); current = ''; }
    else { current += line[i]; }
  }
  result.push(current);
  return result;
}

function showFileLoaded(name, rows) {
  dropZone.style.display = 'none';
  fileInfo.classList.add('visible');
  fileName.textContent = name;
  rowCount.textContent = `${rows.length} agent${rows.length !== 1 ? 's' : ''}`;

  previewHead.innerHTML = '';
  previewBody.innerHTML = '';
  const headers = Object.keys(rows[0]);
  headers.forEach(h => {
    const th = document.createElement('th');
    th.textContent = h;
    previewHead.appendChild(th);
  });
  rows.slice(0, 4).forEach(row => {
    const tr = document.createElement('tr');
    headers.forEach(h => {
      const td = document.createElement('td');
      td.textContent = row[h];
      tr.appendChild(td);
    });
    previewBody.appendChild(tr);
  });
  previewWrap.classList.add('visible');
  btnStart.disabled = false;
}

function resetFile() {
  parsedAgents = [];
  csvInput.value = '';
  dropZone.style.display = '';
  fileInfo.classList.remove('visible');
  previewWrap.classList.remove('visible');
  btnStart.disabled = true;
}

// ── Start / Stop ──────────────────────────────────────────
btnStart.addEventListener('click', startAutomation);
btnStop.addEventListener('click', stopAutomation);

async function startAutomation() {
  if (parsedAgents.length === 0) return;
  isRunning = true;

  btnStart.style.display = 'none';
  btnStop.style.display = '';
  progressSec.classList.add('visible');
  logWrap.classList.add('visible');
  logWrap.innerHTML = '';

  statusDot.classList.add('running');
  statusText.textContent = 'Running…';
  totalCount.textContent = parsedAgents.length;
  doneCount.textContent = '0';
  progressFill.style.width = '0%';

  const delay = parseInt(speedSlider.value);

  // ── Get the active tab — no URL restrictions ──────────────────────────────
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    log('⚠ No active tab found.', 'err');
    stopAutomation();
    return;
  }

  // ── Inject content script if not already present ──────────────────────────
  try {
    await chrome.tabs.sendMessage(tab.id, { action: 'PING' });
  } catch (e) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await sleep(500);
    } catch (injectErr) {
      log(`⚠ Could not inject script: ${injectErr.message}`, 'err');
      stopAutomation();
      return;
    }
  }

  log(`Starting automation for ${parsedAgents.length} agents…`, 'info');

  for (let i = 0; i < parsedAgents.length; i++) {
    if (!isRunning) { log('Stopped by user.', 'info'); break; }

    const agent = parsedAgents[i];
    const agentName = agent['Agent Name'] || agent['agent name'] || agent['AgentName'] || Object.values(agent)[0];
    const status    = agent['Status']     || agent['status']     || Object.values(agent)[1];
    const startTime = agent['Start Time'] || agent['start time'] || agent['StartTime'] || '';
    const endTime   = agent['End Time']   || agent['end time']   || agent['EndTime']   || '';

    log(`[${i+1}/${parsedAgents.length}] ${agentName} → ${status}`, 'info');

    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'UPDATE_AGENT_STATUS',
        agent: { name: agentName, status, startTime, endTime }
      });

      if (response && response.success) {
        log(`✓ ${agentName} — saved`, 'ok');
      } else {
        log(`✗ ${agentName} — ${response?.error || 'unknown error'}`, 'err');
      }
    } catch (err) {
      log(`✗ ${agentName} — ${err.message}`, 'err');
    }

    const done = i + 1;
    doneCount.textContent = done;
    progressFill.style.width = ((done / parsedAgents.length) * 100) + '%';

    if (i < parsedAgents.length - 1) await sleep(delay);
  }

  if (isRunning) {
    statusText.textContent = 'Complete ✓';
    statusDot.classList.remove('running');
    log(`✅ All done.`, 'ok');
  }
  isRunning = false;
  btnStop.style.display = 'none';
  btnStart.style.display = '';
  btnStart.textContent = '↺ Run Again';
}

function stopAutomation() {
  isRunning = false;
  statusDot.classList.remove('running');
  statusText.textContent = 'Stopped';
  btnStop.style.display = 'none';
  btnStart.style.display = '';
}

function log(msg, type = '') {
  const line = document.createElement('div');
  line.className = 'log-line ' + type;
  const time = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  line.textContent = `[${time}] ${msg}`;
  logWrap.appendChild(line);
  logWrap.scrollTop = logWrap.scrollHeight;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
