"""Run with python3 -B scripts/tide/test_skins.py, with or without Tide sources."""
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from apply import BEGIN, CSS, END, apply, compose

SOURCE = Path(__file__).resolve().parents[2] / "packages/luci-theme-tide"
FIXTURE = b"header.tide{} #topmenu{} #tide-mode{} :root[data-darkmode=true]{--paper:#eee;--card:white}"


class SkinTests(unittest.TestCase):
    def test_only_staged_css_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            pkg = Path(tmp) / "luci-theme-tide"
            dest = pkg / CSS
            if SOURCE.is_dir():
                shutil.copytree(SOURCE, pkg)
            else:
                dest.parent.mkdir(parents=True)
                dest.write_bytes(FIXTURE)
                (pkg / "Makefile").touch()

            def snapshot():
                return {p: p.read_bytes() for p in pkg.rglob("*") if p.is_file()}

            original = snapshot()
            styles = set()
            for name in ("v1", "v2", "v3", "v1"):
                apply(pkg, name)
                css = dest.read_bytes()
                styles.add(css)
                self.assertTrue(css.startswith(original[dest] + BEGIN))
                self.assertTrue(css.endswith(END))
                self.assertEqual((css.count(BEGIN), css.count(END)), (1, 1))
                extra = css[len(original[dest] + BEGIN):-len(END)]
                self.assertIn(b"[data-darkmode=true]", extra)
                self.assertNotRegex(extra.replace(b"url(logo.svg)", b"").lower(), rb"@import|url\s*\(")
                declarations = re.findall(rb"[;{]\s*([\w-]+)\s*:", extra, re.M)
                for key in declarations:
                    if not key.startswith(b"--"):
                        self.assertIn(key, b"background background-image background-color color border-radius box-shadow outline-color".split())
                apply(pkg, name)
                self.assertEqual(snapshot(), {**original, dest: css})
            self.assertEqual(len(styles), 3)
            apply(pkg, "original")
            self.assertEqual(snapshot(), original)

    def test_invalid_input(self):
        for data in (b"unrelated", FIXTURE + BEGIN, FIXTURE + END, FIXTURE + BEGIN + END + b"edits"):
            with self.assertRaises(ValueError):
                compose(data, "v1")
        with self.assertRaises(ValueError):
            compose(FIXTURE, "../other")


if __name__ == "__main__":
    unittest.main()
