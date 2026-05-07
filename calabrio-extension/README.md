# Calabrio Status Automator — Chrome Extension

## 📦 Installation

1. Go to `chrome://extensions/` in Chrome
2. Enable **Developer Mode** (top-right toggle)
3. Click **"Load unpacked"** → select the `calabrio-extension` folder
4. The CA icon appears in your toolbar

---

## 📋 CSV Format

| Agent Name            | Status       | Start Time | End Time |
|-----------------------|--------------|------------|----------|
| Mihaela Acsinte       | Training     | 09:00 AM   | 10:00 AM |
| Andrei Agape          | Meeting      | 14:00 PM   | 15:00 PM |

**Allowed statuses (exact match, case-insensitive):**
Shift, Unpaid Lunch, Admin, SBS, Meeting, Training, 1:1, QA, Tech Issue, Catch Up, Mentoring, Helper, Split, Overtime

**Time format:** Match what Calabrio accepts — e.g. `9:00 AM` or `14:00`

---

## 🚀 How to Use

1. Open Calabrio → Schedules page
2. Click the **CA** extension icon
3. Upload your CSV
4. Set the speed (delay between agents — 1.5s recommended)
5. Click **▶ Start Automation**
6. **Don't switch tabs** while it's running

## ⚙️ What it does per agent

1. Scrolls through the agent list to find the name
2. Checks their checkbox
3. Clicks the activity dropdown in the toolbar
4. Selects the matching status
5. Fills in Start Time and End Time
6. Clicks Save

---

## 🔧 Troubleshooting

| Problem | Fix |
|---|---|
| Agent not found | Make sure the name in CSV matches Calabrio exactly |
| Status not found | Use exact names from the allowed list above |
| Save button not found | Reload the extension and try again |
| Time not saving | Try format `9:00 AM` — check what Calabrio accepts |
