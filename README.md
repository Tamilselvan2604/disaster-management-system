# Disaster Management System

A live report monitor for disaster response. It reads comments from a busy live
chat, finds the disaster type in each message, and marks the messages where
people need help now.

The demo ships with a saved sample chat, so it runs with no API key. Each
comment goes to a trained classifier, and the page turns the output into counts,
a category chart, an alert card and a time-stamped report log.

Author: Tamilselvan M, B.Tech Artificial Intelligence and Data Science

## Results from the real run

The model trains on 149 hand-written comments. It is scored on 30 comments that
it never sees during training (80/20 split, stratified by category).

| Metric | Value |
| --- | --- |
| Category accuracy | 83.3% |
| Macro F1, 6 categories | 0.845 |
| Critical precision | 72.2% |
| Critical recall | 92.9% |
| Critical F1 | 0.813 |

Per category on the holdout:

| Category | Precision | Recall | F1 | Test rows |
| --- | --- | --- | --- | --- |
| Cyclone | 0.800 | 0.800 | 0.800 | 5 |
| Earthquake | 1.000 | 0.800 | 0.889 | 5 |
| Fire | 1.000 | 1.000 | 1.000 | 5 |
| Flood | 0.500 | 0.800 | 0.615 | 6 |
| Landslide | 1.000 | 0.750 | 0.857 | 3 |
| General chat | 0.909 | 0.909 | 0.909 | 6 |

Flood is the weakest class because rain, water and drain words also show up in
cyclone and landslide messages. The sample is small, so one test comment is
about three points. Run `python model.py` to print these numbers again.

## Model

- Text to numbers: TF-IDF over single words and word pairs.
- Category model: logistic regression, six classes (cyclone, earthquake, fire,
  flood, landslide, other). Balanced class weights, C = 6.
- Urgency model: a second logistic regression on the same features. Target is
  "critical" (people trapped, injured, or property falling) against "routine".
- Output: the top category with its probability, the top three categories, the
  critical probability, and a word-count cut at 60 tokens.
- Both models refit on all 149 rows before the app starts, so the page uses the
  full sample. The holdout is only for the scores above.

## What the page does

- KPI row: comments read, disaster reports, critical count, top category.
- Live chat feed: each comment arrives with its category and urgency chips,
  coloured by disaster type.
- Category bar chart and an urgency doughnut, both live.
- Alert card: the last critical message with its confidence, author and time.
- Report log: newest first, time, category, urgency and the comment text.
- Comment checker: paste any comment to see the top three categories, the
  confidence bar and the urgency call.
- Controls: pause, play, speed (0.5x, 1x, 2x) and reset.
- Dark theme, responsive down to phone width.

## Files

- index.html: page markup
- style.css: layout and theme
- app.js: stream loop, API calls, charts with Chart.js, tables
- app.py: Flask app, page plus a small JSON API, keeps the report list in memory
- model.py: reads the CSV, trains two logistic regressions, prints the metrics
- data/training.csv: 149 labelled comments with a critical flag
- data/stream.json: 36 sample live-chat comments

## Run it

```bash
pip install -r requirements.txt
python app.py
```

The app prints its local address. Open that address in a browser. The model
trains in about a second at startup, so there is no build step.

`python model.py` prints the holdout metrics and three example predictions.

## API

| Route | Method | Returns |
| --- | --- | --- |
| /api/health | GET | status, model name, categories, row counts, channel |
| /api/metrics | GET | holdout scores, per category and overall |
| /api/stream | GET | the sample chat: channel, note, comments |
| /api/analyze | POST | category, confidence, top three, urgency for one comment |
| /api/reports | POST | same, saved to the report log |
| /api/reports | GET | saved reports, newest first, with a critical count |

Send JSON to the two POST routes: `{"text": "water entered our house"}`.
Only web files are served. The Python source returns 404.

## Tech

Python, Flask, scikit-learn, HTML, CSS, vanilla JavaScript and Chart.js.

## Limits and next steps

- The chat is a saved sample. To use a real stream, add the YouTube Data API
  live-chat feed and pass each message to the same endpoint.
- The classifier knows words, not places. It does not read a location or a
  phone number yet, so a next step is named-entity extraction for place names.
- 149 training comments is small. More real, labelled comments from past events
  would help, and flood needs the most work.
- No database: reports are lost on restart. A small database would let the page
  show a full event history.

## Note

Study project. Do not use the output as the only input for a real emergency
decision. Call the local emergency service for real incidents.
