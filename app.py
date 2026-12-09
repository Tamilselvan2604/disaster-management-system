"""
Disaster Management System - live report monitor.

Reads live-chat style messages (sample feed by default), runs each one through
the trained classifier in model.py, and serves a small JSON API for the page:

    GET  /                    the dashboard
    GET  /api/health          status, model name, row counts
    GET  /api/metrics         holdout scores per category
    GET  /api/stream          the sample live-chat feed
    POST /api/analyze         {"text": "..."} -> category + urgency
    POST /api/reports         {"text": "..."} -> same, saved as a report

Reports are kept in memory, so a restart clears them.

Run:  python app.py
"""

import json
import os
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

import model

ROOT = Path(__file__).parent
DATA = ROOT / "data"
PUBLIC = {".html", ".css", ".js", ".json", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico"}

app = Flask(__name__, static_folder=None)

bundle = model.train()
REPORTS = []


def read_json(name):
    path = DATA / name
    return json.loads(path.read_text()) if path.exists() else None


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/<path:filename>")
def assets(filename):
    """Serve page files only, never the Python source."""
    if Path(filename).suffix.lower() not in PUBLIC:
        return jsonify({"error": "not found"}), 404
    return send_from_directory(ROOT, filename)


@app.get("/api/health")
def health():
    stream = read_json("stream.json") or {}
    return jsonify({
        "ok": True,
        "model": bundle["name"],
        "categories": bundle["categories"],
        "trainedRows": bundle["metrics"]["rows"],
        "sampleComments": len(stream.get("comments", [])),
        "channel": stream.get("channel"),
        "reports": len(REPORTS),
    })


@app.get("/api/metrics")
def metrics():
    return jsonify({
        "model": bundle["name"],
        "metrics": bundle["metrics"],
    })


@app.get("/api/stream")
def stream():
    data = read_json("stream.json")
    if not data:
        return jsonify({"error": "data/stream.json is missing"}), 503
    return jsonify({
        "channel": data.get("channel"),
        "note": data.get("note"),
        "count": len(data.get("comments", [])),
        "comments": [
            {"id": i + 1, "author": c.get("author", "viewer"), "text": c.get("text", "")}
            for i, c in enumerate(data.get("comments", []))
        ],
    })


def body_text():
    payload = request.get_json(silent=True) or {}
    return str(payload.get("text", ""))[:400]


@app.post("/api/analyze")
def analyze():
    text = body_text().strip()
    if not text:
        return jsonify({"error": "send JSON like {\"text\": \"comment\"}"}), 400
    return jsonify(model.classify(bundle, text))


@app.post("/api/reports")
def add_report():
    text = body_text().strip()
    if not text:
        return jsonify({"error": "send JSON like {\"text\": \"comment\"}"}), 400

    result = model.classify(bundle, text)
    report = {
        "id": len(REPORTS) + 1,
        "createdAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "category": result["category"],
        "confidence": result["confidence"],
        "urgency": result["urgency"],
        "urgent": result["urgent"],
        "text": result["text"],
        "top": result["top"],
    }
    REPORTS.append(report)
    return jsonify(report), 201


@app.get("/api/reports")
def list_reports():
    return jsonify({
        "count": len(REPORTS),
        "critical": sum(1 for r in REPORTS if r["urgent"]),
        "reports": list(reversed(REPORTS[-50:])),
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 3002)), debug=False)
