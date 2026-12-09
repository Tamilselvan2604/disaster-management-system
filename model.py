"""
Disaster report classifier.

Takes one live-chat comment and returns:
  * a disaster category: flood, earthquake, fire, cyclone, landslide, other
  * an urgency flag: critical or routine

Both are learned models: TF-IDF word features (1 and 2 grams) into a logistic
regression. Training data is data/training.csv, 149 hand-written comments.

Training also scores an 80/20 holdout split by category, so the page can show
honest numbers next to the predictions.

Run:  python model.py        prints the holdout metrics
"""

import csv
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_recall_fscore_support
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).parent
TRAIN_CSV = ROOT / "data" / "training.csv"

CATEGORIES = ["cyclone", "earthquake", "fire", "flood", "landslide", "other"]


def load_rows(path=TRAIN_CSV):
    """Read the labelled comments from the CSV."""
    rows = []
    with Path(path).open(newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            text = (row.get("text") or "").strip()
            if not text:
                continue
            rows.append({
                "text": text,
                "label": (row.get("label") or "other").strip().lower(),
                "urgent": int(row.get("urgent") or 0),
            })
    return rows


def _vectorizer():
    return TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)


def _classifier():
    # C is high because the training set is small. Balanced classes stop the
    # model from always answering "other".
    return LogisticRegression(max_iter=2000, C=6.0, class_weight="balanced")


def _holdout_metrics(texts, labels, urgent):
    x_train, x_test, y_train, y_test, u_train, u_test = train_test_split(
        texts, labels, urgent, test_size=0.2, random_state=42, stratify=labels
    )

    vec = _vectorizer()
    x_tr = vec.fit_transform(x_train)
    x_te = vec.transform(x_test)

    category = _classifier().fit(x_tr, y_train)
    pred = category.predict(x_te)

    precision, recall, f1, support = precision_recall_fscore_support(
        y_test, pred, labels=CATEGORIES, zero_division=0
    )

    confusion = {a: {b: 0 for b in CATEGORIES} for a in CATEGORIES}
    for truth, guess in zip(y_test, pred):
        confusion[truth][guess] += 1

    urgency = _classifier().fit(x_tr, u_train)
    u_pred = urgency.predict(x_te)
    u_p, u_r, u_f, _ = precision_recall_fscore_support(
        u_test, u_pred, labels=[1], zero_division=0
    )

    return {
        "rows": len(texts),
        "testRows": len(x_test),
        "categories": len(CATEGORIES),
        "categoryAccuracy": round(float(accuracy_score(y_test, pred)), 4),
        "categoryMacroF1": round(float(f1_score(y_test, pred, average="macro", zero_division=0)), 4),
        "urgentPrecision": round(float(u_p[0]), 4),
        "urgentRecall": round(float(u_r[0]), 4),
        "urgentF1": round(float(u_f[0]), 4),
        "perCategory": {
            c: {
                "precision": round(float(precision[i]), 3),
                "recall": round(float(recall[i]), 3),
                "f1": round(float(f1[i]), 3),
                "support": int(support[i]),
            }
            for i, c in enumerate(CATEGORIES)
        },
        "confusion": confusion,
        "split": "80/20, random_state 42, stratified by category",
    }


def train(path=TRAIN_CSV):
    """Score on the holdout, then fit on all rows for live use."""
    vectorizer = _vectorizer()  # metrics use their own copy

    rows = load_rows(path)
    texts = [r["text"] for r in rows]
    labels = [r["label"] for r in rows]
    urgent = [r["urgent"] for r in rows]

    metrics = _holdout_metrics(texts, labels, urgent)

    full_vec = vectorizer.fit_transform(texts)
    category = _classifier().fit(full_vec, labels)
    urgency = _classifier().fit(full_vec, urgent)

    return {
        "vectorizer": vectorizer,
        "category": category,
        "urgency": urgency,
        "metrics": metrics,
        "name": "TF-IDF (1-2 grams) + logistic regression",
        "categories": list(category.classes_),
    }


def classify(bundle, text):
    """Predict the category and the urgency of one comment."""
    text = (text or "").strip()
    if not text:
        return {"error": "empty comment"}

    words = text.split()
    if len(words) > 60:
        text = " ".join(words[:60])

    features = bundle["vectorizer"].transform([text])

    probabilities = bundle["category"].predict_proba(features)[0]
    classes = list(bundle["category"].classes_)
    order = probabilities.argsort()[::-1]
    top = [
        {"label": classes[i], "probability": round(float(probabilities[i]), 4)}
        for i in order[:3]
    ]

    urgency_proba = bundle["urgency"].predict_proba(features)[0]
    urgent_col = list(bundle["urgency"].classes_).index(1)
    is_urgent = float(urgency_proba[urgent_col]) >= 0.5

    return {
        "text": text,
        "category": top[0]["label"],
        "confidence": top[0]["probability"],
        "top": top,
        "urgentProbability": round(float(urgency_proba[urgent_col]), 4),
        "urgent": is_urgent,
        "urgency": "Critical" if is_urgent else "Routine",
        "isDisaster": top[0]["label"] != "other",
    }


if __name__ == "__main__":
    import json

    result = train()
    print(json.dumps(result["metrics"], indent=2))
    print("\ncategory counts:")
    rows = load_rows()
    for name in CATEGORIES:
        print(f"  {name:11s} {sum(1 for r in rows if r['label'] == name)}")
    for sample in [
        "we are on the roof and the water is rising please help",
        "cracks in the wall after the shaking this morning",
        "hello sir watching from trichy good morning",
    ]:
        print("\n", sample, "->", json.dumps(classify(result, sample)))
