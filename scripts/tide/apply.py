"""Select one visual layer in a staged Tide package, without editing LuCI code."""
import argparse
from pathlib import Path
from tempfile import NamedTemporaryFile

CSS = Path("htdocs/luci-static/tide/cascade.css")
BEGIN = b"\n/* BEGIN AX6 TIDE SKIN */\n"
END = b"\n/* END AX6 TIDE SKIN */\n"
STYLES = ("original", "v1", "v2", "v3")


def compose(source, style):
    if style not in STYLES:
        raise ValueError("Unknown Tide style")
    base, marker, tail = source.partition(BEGIN)
    if END in base or (marker and (BEGIN in tail or tail.count(END) != 1 or not tail.endswith(END))):
        raise ValueError("Unexpected edits in or after the Tide style block")
    if style == "original":
        return base
    if not all(key in base for key in (b"header.tide", b"#topmenu", b"#tide-mode",
                                       b"[data-darkmode=true]", b"--paper:", b"--card:")):
        raise ValueError("Unrecognized Tide cascade.css")
    palette = Path(__file__).with_name(style + ".css").read_bytes()
    common = Path(__file__).with_name("common.css").read_bytes()
    return base + BEGIN + palette + common + END


def apply(package, style):
    dest = package / CSS
    if not (package / "Makefile").is_file() or not dest.is_file():
        raise ValueError("Tide package missing. Integrate the Tide source before selecting AX6_TIDE_STYLE.")
    if dest.is_symlink() or package.resolve() not in dest.resolve().parents:
        raise ValueError("Expected a local Tide stylesheet")
    source = dest.read_bytes()
    result = compose(source, style)
    if result == source:
        return
    with NamedTemporaryFile(dir=dest.parent, delete=False) as temp:
        path = Path(temp.name)
        try:
            temp.write(result)
            temp.flush()
            path.chmod(dest.stat().st_mode & 0o777)
            path.replace(dest)
        finally:
            path.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("style", choices=STYLES)
    args = parser.parse_args()
    apply(args.package, args.style)
    print(f"Tide {args.style}: {CSS}")
