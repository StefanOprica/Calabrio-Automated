// content.js — Calabrio WFM Automation
// Runs inside https://mteuno03.teleopticloud.com

// ── Listen for messages from popup.js ────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'UPDATE_AGENT_STATUS') {
    handleAgent(message.agent)
      .then(result => sendResponse(result))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (message.action === 'PING') {
    sendResponse({ ok: true });
    return true;
  }
});

// ── Main handler for one agent row ───────────────────────────────────────────
// Each CSV row = one activity to add. Same agent can appear multiple times.
async function handleAgent({ name, status, startTime, endTime }) {

  // ── VALIDATION: Skip incomplete rows ─────────────────────────────────────
  const hasName = name && String(name).trim() !== '';
  const hasStatus = status && String(status).trim() !== '';
  const hasStart = startTime && String(startTime).trim() !== '';
  const hasEnd = endTime && String(endTime).trim() !== '';

  if (!hasName || !hasStatus || !hasStart || !hasEnd) {
    return {
      success: false,
      skipped: true,
      error: `Skipped incomplete row — missing: ${[
        !hasName && 'Agent Name',
        !hasStatus && 'Status',
        !hasStart && 'Start Time',
        !hasEnd && 'End Time'
      ].filter(Boolean).join(', ')}`
    };
  }

  // ── VALIDATION: Skip "Shift" status ────────────────────────────────────────
  const normalizedStatus = String(status).trim().toLowerCase();
  if (normalizedStatus === 'shift') {
    return {
      success: false,
      skipped: true,
      error: `Skipped row — "Shift" status is not allowed`
    };
  }

  // ── Step 1: Find the agent checkbox (scroll if needed) ───────────────────
  const checkbox = await findAgentCheckbox(name);
  if (!checkbox) return { success: false, error: `Agent "${name}" not found on page` };

  // ── NEW: Scroll the agent row into view so user can see it ────────────────
  scrollAgentIntoView(checkbox);

  // ── Step 2: Uncheck everyone first ───────────────────────────────────────
  await uncheckAllAgents();
  await sleep(300);

  // ── Step 3: Check ONLY this agent and verify ──────────────────────────────
  checkbox.click();
  await sleep(600);

  // Security check: confirm the checkbox is actually checked
  if (!checkbox.checked) {
    // Try once more with a direct property set
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(600);
  }

  if (!checkbox.checked) {
    return { success: false, error: `Could not check checkbox for "${name}"` };
  }

  // Confirm only ONE agent is checked
  const checkedCount = document.querySelectorAll('input[name$="-checkbox"]:checked').length;
  if (checkedCount !== 1) {
    await uncheckAllAgents();
    return { success: false, error: `Expected 1 checked agent, found ${checkedCount} — aborted for safety` };
  }

  // ── Step 4: Wait for toolbar to appear ───────────────────────────────────
  await waitFor('nz-select[nzid="activityPicker"]', 4000);
  await sleep(500);

  // ── Step 5: Find the activity dropdown ──────────────────────────────────
  // Target exactly nzid="activityPicker" — confirmed via DevTools
  const activitySelect = document.querySelector('nz-select[nzid="activityPicker"]');
  if (!activitySelect) return { success: false, error: 'Activity picker (nzid="activityPicker") not found' };

  // ── Step 5: Open dropdown and select the status — no validation, use CSV value as-is ──
  await selectNzOption(activitySelect, status);
  await sleep(400);

  // ── Step 6: Fill start and end times ─────────────────────────────────────
  const timeInputs = document.querySelectorAll('input.ant-input[aria-autocomplete="list"]');
  if (timeInputs.length >= 1 && startTime) await fillTimeInput(timeInputs[0], startTime);
  if (timeInputs.length >= 2 && endTime) await fillTimeInput(timeInputs[1], endTime);
  await sleep(300);

  // ── Step 7: Save ──────────────────────────────────────────────────────────
  const saveBtn = findSaveButton();
  if (!saveBtn) return { success: false, error: 'Save button not found' };
  saveBtn.click();
  await sleep(700);

  // ── Step 8: Uncheck the agent after saving ────────────────────────────────
  await uncheckAllAgents();
  await sleep(200);

  return { success: true };
}

// ── NEW: Scroll the agent row into view with highlight ────────────────────────
function scrollAgentIntoView(checkbox) {
  try {
    // Find the row container (usually a parent div or tr)
    let row = checkbox.closest('tr') || checkbox.closest('[class*="row"]') || checkbox.closest('div');
    
    // If no specific row found, use the checkbox itself
    if (!row) row = checkbox;

    // Smooth scroll into the center of the viewport
    row.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });

    // Add a temporary highlight effect so user can spot it easily
    const originalOutline = row.style.outline;
    const originalBackground = row.style.backgroundColor;
    
    row.style.outline = '3px solid #1890ff';
    row.style.backgroundColor = 'rgba(24, 144, 255, 0.15)';
    row.style.transition = 'outline 0.3s, background-color 0.3s';
    
    // Remove highlight after 2 seconds
    setTimeout(() => {
      row.style.outline = originalOutline;
      row.style.backgroundColor = originalBackground;
    }, 2000);

  } catch (e) {
    // Fallback: just scroll the checkbox itself
    checkbox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// ── Find an agent checkbox by name, scrolling if needed ──────────────────────
async function findAgentCheckbox(name) {
  const normalName = name.trim().toLowerCase();

  let cb = searchVisibleAgents(normalName);
  if (cb) return cb;

  const container = findScrollContainer();
  if (container) container.scrollTop = 0;
  await sleep(400);

  for (let i = 0; i < 80; i++) {
    cb = searchVisibleAgents(normalName);
    if (cb) return cb;

    if (!container) break;
    const prev = container.scrollTop;
    container.scrollTop += 250;
    await sleep(250);
    if (container.scrollTop === prev) break;
  }

  return null;
}

// ── Search visible agent rows by name ────────────────────────────────────────
function searchVisibleAgents(normalName) {
  const nameEls = document.querySelectorAll('[id$="-name"]');
  for (const el of nameEls) {
    const text = (el.textContent || '').trim().toLowerCase();
    if (text === normalName || text.includes(normalName)) {
      const guid = el.id.replace(/-name$/, '');
      const checkbox = document.querySelector(`input[name="${guid}-checkbox"]`);
      if (checkbox) return checkbox;
    }
  }
  return null;
}

// ── Find the scrollable agent list container ──────────────────────────────────
function findScrollContainer() {
  const known = [
    '.cdk-virtual-scroll-viewport',
    '.ant-table-body',
    '[class*="schedule-scroll"]',
    '[class*="agent-list"]'
  ];
  for (const sel of known) {
    const el = document.querySelector(sel);
    if (el && el.scrollHeight > el.clientHeight) return el;
  }
  for (const el of document.querySelectorAll('*')) {
    const s = window.getComputedStyle(el);
    if (
      (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight + 100
    ) return el;
  }
  return document.documentElement;
}

// ── Uncheck all currently checked agents ─────────────────────────────────────
async function uncheckAllAgents() {
  const checked = document.querySelectorAll('input[name$="-checkbox"]:checked');
  for (const cb of checked) { cb.click(); await sleep(100); }
}

// ── Open nz-select, type to search, press Enter to confirm ──────────────────
async function selectNzOption(selectEl, statusText) {
  // Click to open the dropdown and focus the search input
  selectEl.click();
  await sleep(400);

  // The search input appears inside the dropdown after opening
  const searchInput = selectEl.querySelector('input.ant-select-selection-search-input')
    || document.querySelector('nz-select[nzid="activityPicker"] input');

  if (!searchInput) throw new Error('Search input not found in activity picker');

  // Type the status text — this filters the list
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  nativeSetter.call(searchInput, statusText);
  searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  searchInput.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(600); // wait for filtering

  // Press Enter to select the first filtered result
  searchInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', keyCode: 13 }));
  searchInput.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter', keyCode: 13 }));
  await sleep(300);
}

// ── Fill a time input (Angular-safe) ─────────────────────────────────────────
async function fillTimeInput(input, timeValue) {
  input.focus();
  await sleep(100);
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  nativeSetter.call(input, '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  nativeSetter.call(input, timeValue);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter' }));
  input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab', keyCode: 9 }));
  await sleep(200);
}

// ── Find Save button ──────────────────────────────────────────────────────────
function findSaveButton() {
  for (const btn of document.querySelectorAll('button')) {
    if ((btn.textContent || '').trim().toLowerCase() === 'save') return btn;
  }
  return document.querySelector('.ant-btn-primary');
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function waitFor(selector, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const el = document.querySelector(selector);
    if (el) return resolve(el);
    const obs = new MutationObserver(() => {
      const found = document.querySelector(selector);
      if (found) { obs.disconnect(); resolve(found); }
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { obs.disconnect(); reject(new Error(`Timeout: ${selector}`)); }, timeout);
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
