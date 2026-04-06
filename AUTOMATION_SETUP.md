# FBLA Dashboard Automation Setup

## What the code supports now

The dashboard reads `data-sources.json` on every load and refreshes automatically every few minutes.
Each source can point to:
- local CSV files like `events25.csv` and `engagement25.csv`
- published Google Sheets CSV URLs
- mixed fallback arrays where the dashboard tries the first available path

## Current config file

`data-sources.json`

Example structure:

```json
{
  "refreshIntervalMinutes": 5,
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
    },
    {
      "yearKey": "2026",
      "label": "2025-26",
      "events": [
        "events26.csv"
      ],
      "engagement": [
        "engagement26.csv"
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

Use n8n when you want AI-assisted updates, validation, or syncing from forms/databases.

Suggested workflow:

1. Trigger: Google Form submission, scheduled trigger, Airtable update, or webhook.
2. Optional AI step: classify the event, clean comments, or generate tags/recommendations.
3. Validation step: make sure required columns exist and event names are standardized.
4. Google Sheets node: append or update the matching yearly tab.
5. Optional notification step: send a Discord/email summary to officers.

## n8n fields to keep consistent

Event CSV columns:
- `Event Name`
- `Date`
- `Attendance`
- `Event Type`
- `Month`
- `Month Name`
- optional: `School Year End`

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
- suggest event categories when officers forget to tag them
- summarize comments into positives, friction points, and action items
- score event themes for recruitment, retention, and competition prep
- generate officer alerts when a month's engagement drops below target

Avoid using AI to overwrite raw attendance or ratings. Keep those as source-of-truth values.

## Recommendation engine direction

The dashboard already generates strategy recommendations from:
- engagement index trends
- return intent
- first-time conversion
- returning member rate
- monthly and event-type performance

Next upgrade ideas if you want to keep going:
- add member-level IDs to measure true person-to-person retention instead of attendance momentum
- add recommendation weights by chapter goal like recruitment, competition success, or retention
- let n8n write a weekly `strategy-summary.json` file with AI recommendations for officers
- add a "goal mode" selector in the dashboard for Recruitment, Retention, Service, and Competition
