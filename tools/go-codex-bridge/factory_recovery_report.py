"""Read-only, content-minimized handoff report. Does not initialize the bridge."""
import argparse
import json
from pathlib import Path
import sqlite3


def recovery_report(database):
    uri = Path(database).resolve().as_uri() + "?mode=ro"
    db = sqlite3.connect(uri, uri=True)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}

        def rows(table, fields, condition="1", order=""):
            if table not in tables:
                return {"unavailable": table}
            columns = {row[1] for row in db.execute("PRAGMA table_info(" + table + ")")}
            selected = [field for field in fields if field in columns]
            return [dict(row) for row in db.execute(
                "SELECT " + ",".join(selected) + " FROM " + table + " WHERE " + condition + order
            )]

        return {
            "checkpoint": rows("wheel_checkpoints", ["id", "grant_id", "phase"],
                               order=" ORDER BY id DESC LIMIT 1"),
            "jobs": rows("jobs", ["id", "state", "pid"], "state IN ('running','detached')"),
            "operations": rows("operations", ["id", "action", "state"],
                               "state NOT IN ('prepared','verified')"),
            "stages": rows("wheel_stages", ["grant_id", "letter", "state", "operation_id"],
                           "state!='verified'"),
            "grants": rows("wheel_grants", ["grant_id", "card_id", "state", "reason"],
                           "state IN ('working','blocked','credit_wait')"),
        }
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("database", type=Path)
    args = parser.parse_args()
    print(json.dumps(recovery_report(args.database), ensure_ascii=False, indent=2))
