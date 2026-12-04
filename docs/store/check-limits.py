"""Checks the store listing fields in sv.md and en.md against the stores' character limits."""
import re, sys, pathlib

here = pathlib.Path(__file__).parent
bad = 0
for f in ("sv.md", "en.md"):
    text = (here / f).read_text(encoding="utf-8")
    for m in re.finditer(r"\*\*([^*]+)\*\* \(max (\d+)[^)]*\)\s*\n\s*\n```\n(.*?)\n```", text, re.S):
        label, limit, value = m.group(1), int(m.group(2)), m.group(3)
        n = len(value)
        extra = ""
        if label.lower().startswith(("nyckelord", "keywords")):
            n = len(value.encode("utf-8"))  # Apple counts keyword bytes; å, ä, ö take two
            extra = " bytes"
            if " " in value:
                print(f"{f}: {label}: remove spaces"); bad += 1
        ok = n <= limit
        bad += not ok
        print(f"{'ok ' if ok else 'TOO LONG'} {f}: {label}: {n}/{limit}{extra}")
sys.exit(1 if bad else 0)
