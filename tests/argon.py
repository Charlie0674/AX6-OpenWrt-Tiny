"""Offline checks for the optional Argon build step."""
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "argon"))
from apply import BEGIN, CSS, END, apply, compose

BASE = b'[data-argon-mode] .main-left .cbi-section { color: var(--surface-color) }'


class ArgonTests(unittest.TestCase):
    def test_switch_and_restore(self):
        with tempfile.TemporaryDirectory() as temp:
            package = Path(temp)
            dest = package / CSS
            dest.parent.mkdir(parents=True)
            dest.write_bytes(BASE)
            for name in ("Makefile", "header.ut", "menu.js", "config"):
                (package / name).write_bytes(b"unchanged")

            def snapshot():
                return {p: p.read_bytes() for p in package.rglob("*") if p.is_file()}

            original = snapshot()
            self.assertEqual(apply(package, "original"), 0)
            for style in ("v1", "v2", "v3", "v1"):
                apply(package, style)
                css = dest.read_bytes()
                self.assertTrue(css.startswith(BASE + BEGIN))
                self.assertTrue(css.endswith(END))
                self.assertEqual(css.count(BEGIN), 1)
                self.assertEqual(css.count(END), 1)
                extra = css[len(BASE + BEGIN):-len(END)]
                self.assertIn(b"logged-in", extra)
                self.assertNotRegex(extra.lower(), rb"@import|url\s*\(|javascript:|pointer-events\s*:")
                self.assertNotRegex(extra.lower(), rb"display\s*:\s*none|visibility\s*:\s*hidden")
                self.assertEqual(set(re.findall(rb"\bcontent\s*:\s*([^;}]+)", extra)), {b'""'})
                self.assertEqual(apply(package, style), 0)
                self.assertEqual(snapshot(), {**original, dest: css})
            apply(package, "original")
            self.assertEqual(snapshot(), original)

    def test_refuse_unexpected_sources(self):
        for data in (b"other", BASE + BEGIN, BASE + END, BASE + BEGIN + END + b"edits"):
            with self.assertRaises(ValueError):
                compose(data, "v1")
        with self.assertRaises(ValueError):
            compose(BASE, "../v1")


if __name__ == "__main__":
    unittest.main()
