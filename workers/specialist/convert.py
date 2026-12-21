import subprocess
import sys
from pathlib import Path

tool, extension, fmt = sys.argv[1:]
source = Path("input." + extension)
target = Path("output." + fmt)
source.write_bytes(sys.stdin.buffer.read(50 * 1024 * 1024 + 1))


def run(*args):
    subprocess.run(args, stdout=sys.stderr, check=True, timeout=110)


if tool == "presentation-converter":
    Path("result").mkdir()
    run("soffice", "--headless", "--convert-to", fmt, "--outdir", "result", source)
    target = Path("result/input." + fmt)
elif tool == "ebook-converter":
    run("ebook-convert", source, target)
elif tool == "font-converter":
    from fontTools.ttLib import TTFont
    font = TTFont(source)
    font.flavor = fmt
    font.save(target)
elif tool == "vector-converter":
    run("inkscape", source, "--export-filename=" + str(target))
elif tool == "cad-converter":
    import ezdxf
    from ezdxf.addons.drawing import Frontend, RenderContext, layout, svg
    doc = ezdxf.readfile(source)
    backend = svg.SVGBackend()
    Frontend(RenderContext(doc), backend).draw_layout(doc.modelspace(), finalize=True)
    target.write_text(backend.get_string(layout.Page(0, 0)), encoding="utf-8")
elif tool == "pdf-ocr":
    run("ocrmypdf", "--skip-text", "--jobs", "1", source, target)
else:
    raise ValueError("Unsupported converter")

if not 0 < target.stat().st_size <= 100 * 1024 * 1024:
    raise ValueError("Invalid output size")
sys.stdout.buffer.write(target.read_bytes())
