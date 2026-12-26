"""Measures how often the page checker agrees with your own labels.

    CHECKER=claude python -m evals.run_eval      (uses your API key and costs a little money)
    CHECKER=keyword python -m evals.run_eval     (free, for comparison)

Add rows to pages.csv first. Aim for about 200 pages from your real browsing, with several goals.
"""

import csv
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app.checker import CheckerUnavailable, get_checker
from app.config import settings

PAGES = Path(__file__).with_name("pages.csv")


def judge(row: dict) -> bool | None:
    try:
        return get_checker().check(row["goal"], row["domain"], row["title"]).relevant
    except CheckerUnavailable as error:
        print(f"no answer: {row['title']} ({error})")
        return None


def main() -> None:
    with PAGES.open(newline="") as file:
        rows = list(csv.DictReader(file))
    get_checker()  # create it once before the threads start
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(judge, rows))

    right = wrongly_blocked = missed = 0
    for row, answer in zip(rows, answers, strict=True):
        expected = row["relevant"] == "yes"
        if answer is None:
            continue
        if answer == expected:
            right += 1
        elif expected:
            wrongly_blocked += 1
            print(f"wrongly blocked: [{row['goal']}] {row['title']}")
        else:
            missed += 1
            print(f"missed distraction: [{row['goal']}] {row['title']}")

    answered = right + wrongly_blocked + missed
    model = settings.ai_model if settings.checker == "claude" else settings.checker
    print(f"\n{model}: {answered} of {len(rows)} pages answered")
    if answered:
        print(f"correct: {right / answered:.0%}")
        print(f"useful pages wrongly blocked: {wrongly_blocked}")
        print(f"distractions missed: {missed}")


if __name__ == "__main__":
    main()
