# FBLA Dashboard Automation Setup

## What the code supports now

The dashboard reads `data-sources.json` on every load and refreshes automatically every few minutes.
Each source can point to:
- local CSV files like `events25.csv` and `engagement25.csv`
- published Google Sheets CSV URLs
- mixed fallback arrays where the dashboard tries the first available path

The platform now also supports:
- multi-year analytics
- anonymous event-level forecasting
- comment theme classification
- weekly officer strategy briefs
- goal tracking

## Current config file

`data-sources.json`

Example structure:

```json
{
  "refreshIntervalMinutes": 5,
  "goals": {
    "averageAttendance": 120,
    "averageQualityScore": 78,
    "averageRetentionScore": 72,
    "totalEvents": 18
  },
  "sources": [
    {
      "yearKey": "2025",
      "label": "2024-25",
      "events": [
        "events.csv",
        "https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/export?format=csv&gid=111111111"
      ],
      "engagement": [
        "engagement.csv",
        "https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/export?format=csv&gid=222222222"
      ]
    }
  ]
}
```

## Google Sheets setup

1. Put each year's event data in its own sheet tab.
2. Put each year's engagement/feedback data in its own sheet tab.
3. In Google Sheets, publish the workbook or use the export URL for each tab.
4. Replace the paths in `data-sources.json` with the exported CSV URLs.
5. Reload the dashboard. It will pull the live sheet data automatically.

Typical URL pattern:

```text
https://docs.google.com/spreadsheets/d/SHEET_ID/export?format=csv&gid=TAB_GID
```

## Recommended n8n flow

Suggested workflow:

1. Trigger: Google Form submission, scheduled trigger, Airtable update, or webhook.
2. Validation step: make sure required columns exist and event names are standardized.
3. Optional AI step: classify comments, clean text, suggest event tags, or create short officer summaries.
4. Google Sheets node: append or update the matching yearly tab.
5. Optional notification step: send a Discord or email strategy brief to officers.

## n8n fields to keep consistent

Event CSV columns:
- `Event Name`
- `Date`
- `Attendance`
- `Event Type`
- `Month`
- `Month Name`
- optional: `School Year End`
- optional but useful: `Time` or `Start Time`

Engagement CSV columns:
- `Timestamp`
- `Rating`
- `Comment`
- `Would you attend again?`
- `Event Name`
- `How did you hear about this event?`
- `Is this your first FBLA event?`
- `Have you attended an FBLA event in the last 30 days?`
- optional: `School Year End`

## Best way to use AI in n8n

Good AI tasks:
- summarize comments into positives, friction points, and action items
- generate weekly officer briefs
- score event themes for recruitment, retention, and chapter culture
- alert officers when attendance or return intent is slipping
- recommend next-month event focus

Avoid using AI to overwrite raw attendance or ratings. Keep those as source-of-truth values.

## Privacy model

This system is intentionally anonymous.
Do not add member IDs if your chapter wants to stay fully privacy-first.
The platform is designed to work with anonymous event data and self-reported attendee signals.
