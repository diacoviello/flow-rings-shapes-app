"""Write full-sized cut files for every shape: SVG, DXF and tiled letter PDFs.

Run tools/shapes.py first. Output goes to templates/.
"""
import json
import math
import shutil
from pathlib import Path

import ezdxf
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "templates"
MM = 72 / 25.4
TILE_W, TILE_H = 190, 250                      # printed area per letter page in mm
MARGIN_X, MARGIN_Y = (215.9 - TILE_W) / 2, 17


def write_svg(path, rings):
    d = " ".join("M" + "L".join(f"{x + 260:.2f},{260 - y:.2f}" for x, y in r[:-1]) + "Z" for r in rings)
    path.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="520mm" height="520mm" '
                    f'viewBox="0 0 520 520"><path d="{d}" fill="none" stroke="#f00" stroke-width="0.1"/></svg>')


def write_dxf(path, rings):
    doc = ezdxf.new("R2010")
    doc.units = ezdxf.units.MM
    doc.header["$MEASUREMENT"] = 1
    doc.layers.add("CUT", color=1)
    for r in rings:
        doc.modelspace().add_lwpolyline([tuple(p) for p in r[:-1]], close=True, dxfattribs={"layer": "CUT"})
    doc.saveas(path)


def write_pdf(path, name, rings):
    xs, ys = zip(*rings[0])
    cols = math.ceil((max(xs) - min(xs) + 4) / TILE_W)
    rows = math.ceil((max(ys) - min(ys) + 4) / TILE_H)
    left = (min(xs) + max(xs)) / 2 - cols * TILE_W / 2
    bottom = (min(ys) + max(ys)) / 2 - rows * TILE_H / 2
    c = canvas.Canvas(str(path), pagesize=letter, invariant=1)
    c.setTitle(f"{name} full-size template")

    def frame():
        p = c.beginPath()
        p.rect(MARGIN_X * MM, MARGIN_Y * MM, TILE_W * MM, TILE_H * MM)
        return p

    for row in range(rows):
        for col in range(cols):
            dx = MARGIN_X - (left + col * TILE_W)
            dy = MARGIN_Y - (bottom + (rows - 1 - row) * TILE_H)
            c.saveState()
            c.setStrokeGray(.6)
            c.setDash(3, 3)
            c.setLineWidth(.5)
            c.drawPath(frame())
            c.setDash()
            c.clipPath(frame(), stroke=0, fill=0)
            p = c.beginPath()
            for r in rings:
                p.moveTo((r[0][0] + dx) * MM, (r[0][1] + dy) * MM)
                for x, y in r[1:-1]:
                    p.lineTo((x + dx) * MM, (y + dy) * MM)
                p.close()
            c.setFillGray(.88)
            c.setStrokeGray(0)
            c.setLineWidth(.7)
            c.drawPath(p, fill=1, stroke=1, fillMode=0)
            c.setLineWidth(.4)                 # cross on the balance point
            c.line((dx - 10) * MM, dy * MM, (dx + 10) * MM, dy * MM)
            c.line(dx * MM, (dy - 10) * MM, dx * MM, (dy + 10) * MM)
            c.restoreState()
            c.setFont("Helvetica", 9)
            c.drawString(MARGIN_X * MM, 8 * MM, f"{name}   row {row + 1} of {rows}, column {col + 1} of {cols}   "
                         "Print at 100%. Trim on the dashed line and butt edges.")
            c.setLineWidth(.8)
            c.line(MARGIN_X * MM, 272 * MM, (MARGIN_X + 100) * MM, 272 * MM)
            for q in (0, 100):
                c.line((MARGIN_X + q) * MM, 270.5 * MM, (MARGIN_X + q) * MM, 273.5 * MM)
            c.drawString((MARGIN_X + 103) * MM, 271 * MM, "must measure 100 mm")
            c.showPage()
    c.save()


def main():
    shapes = json.loads((ROOT / "data/shapes.json").read_text())
    if OUT.exists():
        shutil.rmtree(OUT)
    for d in ("svg", "dxf", "pdf-letter"):
        (OUT / d).mkdir(parents=True)
    for i, s in enumerate(shapes, 1):
        stem = "reference-12-point-star" if s["id"] == "your-star" else f"{i:02d}-{s['id']}"
        write_svg(OUT / "svg" / f"{stem}.svg", s["rings"])
        write_dxf(OUT / "dxf" / f"{stem}.dxf", s["rings"])
        write_pdf(OUT / "pdf-letter" / f"{stem}.pdf", s["name"], s["rings"])
    print(f"Wrote {len(shapes)} shapes to {OUT}")


if __name__ == "__main__":
    main()