"""Manual-safe recovery/package utilities. Never polls a queue or starts production."""
import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import sys
import tempfile
import threading
import zipfile
from contextlib import closing

from factory_missions import PROTOCOL

VERSION = "2026-11-29-f02-mission01-1"
SMOKE = "F02-SMOKE-001"
ROOT = Path(__file__).resolve().parent


def inventory(home):
    home = Path(home).resolve()
    result = {"version": VERSION, "protocol": PROTOCOL, "home": str(home), "production_started": False,
              "config_present": (home / "config.json").is_file(), "blockers": []}
    if not result["config_present"]:
        result["blockers"] = ["ORIGINAL_CONFIG_MISSING", "COORDINATOR_UNVERIFIED", "PAIRING_UNVERIFIED"]
        return result
    # Do not print the config or read the DPAPI vault. No Bridge() initialization here.
    config = json.loads((home / "config.json").read_text(encoding="utf-8-sig"))
    dual = config.get("dual_factory", {})
    result.update({"role": dual.get("role"), "pc": dual.get("team"),
                   "factory_id": config.get("factory_id"), "coordinator_configured": bool(dual.get("coordinator_url")),
                   "account_bound": bool(config.get("factory_mission_profiles", {}).get("F02", {}).get("account_sha256"))})
    if not result["coordinator_configured"]:
        result["blockers"].append("COORDINATOR_UNVERIFIED")
    if not result["account_bound"]:
        result["blockers"].append("ACCOUNT_BINDING_REQUIRED")
    database = home / "estado/coordinador.sqlite3"
    result["database_present"] = database.is_file()
    if database.is_file():
        with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as db:
            db.execute("PRAGMA query_only=ON")
            tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            controls = ("wheel_control", "factory_control")
            result["legacy_paused"] = (all(db.execute(f"SELECT enabled FROM {table} WHERE id=1").fetchone() == (0,)
                                           for table in controls) if set(controls).issubset(tables) else None)
            result["mission_protocol_installed"] = "factory_mission_control" in tables
    return result


def package(output):
    output = Path(output).resolve()
    sources = {}
    # Package only reviewed Git index objects, never loose notes, runtime files or local secrets.
    repository = Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], cwd=ROOT, text=True).strip())
    tracked = subprocess.check_output(["git", "ls-files", "--full-name", "-z", "--", "."], cwd=ROOT).decode().split("\0")
    for name in filter(None, tracked):
        file = repository / name
        relative = file.relative_to(ROOT)
        if any(part in {"packages", "estado", "ejecuciones", "lecturas", "preparadas", "sandbox", "__pycache__", "node_modules"} for part in relative.parts):
            continue
        if file.is_symlink() or not file.is_file():
            continue
        if file.name not in {"config.example.json", "f02.example.json", ".gitignore"} and file.suffix not in {".py", ".ps1", ".cmd", ".js", ".mjs", ".html", ".md"}:
            continue
        sources[relative.as_posix()] = subprocess.check_output(["git", "show", ":" + name], cwd=repository)
    manifest = {"version": VERSION, "protocol": PROTOCOL, "production_default": "paused", "secrets_included": False,
                "files": {name: hashlib.sha256(value).hexdigest() for name, value in sorted(sources.items())}}
    sources["PACKAGE-MANIFEST.json"] = json.dumps(manifest, sort_keys=True, indent=2).encode()
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, value in sorted(sources.items()):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0)); info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, value)
    return {"version": VERSION, "path": str(output), "sha256": hashlib.sha256(output.read_bytes()).hexdigest(), "files": len(sources)}


def smoke_codex(executable, confirmation):
    if confirmation != SMOKE:
        raise ValueError("SMOKE_EXPLICIT_AUTHORIZATION_REQUIRED")
    from codex_quota import read_quota, worker_environment
    from puente import codex_command
    from factory_process import TreeProcess
    salt = secrets.token_bytes(32)
    sign = lambda value: hmac.new(salt, json.dumps(value, sort_keys=True).encode(), hashlib.sha256).hexdigest()
    quota, account = read_quota(executable, sign)
    if not account or quota["state"] != "available":
        raise ValueError("SMOKE_ACCOUNT_OR_QUOTA_UNAVAILABLE")
    with tempfile.TemporaryDirectory(prefix="go-f02-smoke-") as folder:
        answer = Path(folder) / "answer.txt"
        command = codex_command(executable, "read-only", folder, answer)
        command[1:1] = ["-c", 'model_provider="openai"', "-c", 'web_search="disabled"']
        command.insert(command.index("--json"), "--ephemeral")
        process = TreeProcess(command, cwd=folder, env=worker_environment(), stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
        chunks = []
        def drain(stream, collect=False):
            for line in stream:
                if collect and sum(map(len, chunks)) < 1024 * 1024:
                    chunks.append(line)
        readers = [threading.Thread(target=drain, args=(process.stdout, True), daemon=True),
                   threading.Thread(target=drain, args=(process.stderr,), daemon=True)]
        for reader in readers:
            reader.start()
        try:
            process.stdin.write("Sin utilizar herramientas, leer archivos, modificar datos ni contactar servicios externos, responde exactamente GO_F02_SMOKE_OK.\n")
            process.stdin.close()
            code = process.wait(timeout=90)
        except BaseException:
            process.stop()
            raise
        finally:
            for reader in readers:
                reader.join(timeout=3)
        events = [json.loads(line) for line in chunks if line.strip().startswith("{")]
        _, after = read_quota(executable, sign)
        tools = [event for event in events if event.get("item", {}).get("type") in ("command_execution", "mcp_tool_call", "web_search", "file_change")]
        passed = code == 0 and process.tree_empty and account == after and not tools and answer.is_file() and answer.read_text(encoding="utf-8-sig").strip() == "GO_F02_SMOKE_OK"
        return {"mission": SMOKE, "real_codex_turn": True, "passed": passed, "tree_empty": process.tree_empty,
                "tool_items": len(tools), "usage": [e.get("usage") for e in events if e.get("type") == "turn.completed"],
                "production_started": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    scan = sub.add_parser("inventory"); scan.add_argument("--home", required=True)
    archive = sub.add_parser("package"); archive.add_argument("--output", required=True)
    sub.add_parser("simulate")
    smoke = sub.add_parser("smoke-codex"); smoke.add_argument("--executable", required=True); smoke.add_argument("--confirm", required=True)
    args = parser.parse_args()
    if args.action == "inventory":
        result = inventory(args.home)
    elif args.action == "package":
        result = package(args.output)
    elif args.action == "simulate":
        run = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_factory_mission*.py", "-q"],
                             cwd=ROOT, capture_output=True, text=True, timeout=30)
        result = {"mission": SMOKE, "simulation_only": True, "passed": run.returncode == 0, "production_started": False}
    else:
        result = smoke_codex(args.executable, args.confirm)
    print(json.dumps(result, ensure_ascii=False))
    return 1 if result.get("passed") is False else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        # Error text can contain third-party responses/paths. Print a classification only.
        print(json.dumps({"blocked": True, "error_type": type(error).__name__, "production_started": False}))
        raise SystemExit(2)
