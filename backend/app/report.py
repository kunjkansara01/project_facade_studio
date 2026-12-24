"""Downloadable estimate from the same backend results used by the workspace."""
from datetime import datetime, timezone
from io import BytesIO
from xml.sax.saxutils import escape

from PIL import Image
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image as PDFImage
from reportlab.platypus import KeepTogether, LongTable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .images import encode

INK = colors.HexColor("#232d26")
MUTED = colors.HexColor("#526358")
LINE = colors.HexColor("#dfe6dd")
SAGE = colors.HexColor("#edf2ea")

STYLES = {
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=29, leading=34, textColor=INK, spaceAfter=10),
    "heading": ParagraphStyle("heading", fontName="Helvetica-Bold", fontSize=15, leading=19, textColor=INK, spaceAfter=8, keepWithNext=True),
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=9.5, leading=14, textColor=MUTED, spaceAfter=6, splitLongWords=True),
    "note": ParagraphStyle("note", fontName="Helvetica", fontSize=8.5, leading=11.5, textColor=MUTED, spaceAfter=4),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=8, leading=10.5, textColor=INK, splitLongWords=True),
    "label": ParagraphStyle("label", fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=MUTED),
    "amount": ParagraphStyle("amount", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=INK, alignment=TA_RIGHT),
}


def paragraph(value, style="body"):
    return Paragraph(escape(str(value)), STYLES[style])


def number(value):
    if value is None:
        return "Pending"
    rounded = f"{value:,.2f}"
    return f"{value:,.4f}" if value and rounded == "0.00" else rounded


def photograph(data: bytes, width: float, max_height: float):
    with Image.open(BytesIO(data)) as image:
        height = min(width * image.height / image.width, max_height)
        actual_width = height * image.width / image.height
        return PDFImage(BytesIO(encode(image.convert("RGB"), "JPEG")), width=actual_width, height=height)


def grid(headers, rows, widths):
    contents = [[paragraph(value, "label") for value in headers]]
    contents.extend([[paragraph(value, "cell") for value in row] for row in rows])
    table = LongTable(contents, colWidths=widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), SAGE), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8faf7")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return table


def footer(canvas, document):
    canvas.setStrokeColor(LINE)
    canvas.line(16 * mm, 15 * mm, document.pagesize[0] - 16 * mm, 15 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(16 * mm, 10 * mm, "Facade Studio  /  Advisory renovation estimate")
    canvas.drawRightString(document.pagesize[0] - 16 * mm, 10 * mm, str(document.page))


def create_report(project: dict, original: bytes, preview: bytes, result: dict) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=(210 * mm, 297 * mm), leftMargin=16 * mm, rightMargin=16 * mm,
                            topMargin=15 * mm, bottomMargin=19 * mm, title=project["name"], author="Facade Studio")
    width = doc.width - 12
    photo_height = 125 if len(result["rows"]) <= 3 else 160
    story = [paragraph("FACADE STUDIO   /   RENOVATION REPORT", "label"), Spacer(1, 10),
             paragraph(project["name"], "title"),
             paragraph(f'Generated {datetime.now(timezone.utc):%d %B %Y, %H:%M UTC}  |  Saved revision {project["revision"]}'),
             Spacer(1, 10)]
    pairs = [[paragraph("Original photograph", "label"), paragraph("Conceptual material preview", "label")],
             [photograph(original, width / 2 - 12, photo_height), photograph(preview, width / 2 - 12, photo_height)]]
    images = Table(pairs, colWidths=[width / 2] * 2, hAlign="LEFT")
    images.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (0, 1), (-1, 1), "CENTER"),
                                ("BACKGROUND", (0, 0), (-1, 0), SAGE)]))
    story.extend([KeepTogether([images, Spacer(1, 13)]), paragraph("Measurement and materials", "heading")])
    reference = project.get("reference")
    if reference:
        story.append(paragraph(f'{reference["label"]}: {number(reference["feet"])} ft ({reference["method"]}), '
                               f'{result["scale"]:.6f} ft per processed pixel.'))
    else:
        story.append(paragraph("Photo reference pending. Direct net measurements apply where supplied."))
    rows = []
    costs = []
    for row in result["rows"]:
        measurement = f'{number(row["measurement"])} {row["basis"]}' if row["measurement"] is not None else "Pending"
        quantity = f'{number(row.get("quantity"))} {row.get("unit", "")}' if row.get("material") else "-"
        detail = "-"
        if row["material"]:
            detail = (f'{row["coverage"]:g} {row["basis"]}/{row["unit"]} | {row["coats"]} coat(s) | '
                      f'{row["waste"]:g}% waste')
        rows.append((row["region"], f'{measurement} | {row["method"]}', row["material"] or "Unassigned", detail, quantity))
        if row["material"]:
            costs.append((row["region"], number(row.get("material_rate")), number(row.get("labour_rate")),
                          number(row.get("material_cost")), number(row.get("labour_cost")), number(row.get("total"))))
    story.append(grid(["Region", "Net measurement", "Material", "Coverage and wastage", "Required"],
                      rows, [width * part for part in (.19, .27, .18, .22, .14)]))
    story.extend([Spacer(1, 15), paragraph("Cost breakdown (INR)", "heading")])
    story.append(grid(["Region", "Material rate", "Labour rate", "Materials", "Labour", "Total"], costs,
                      [width * part for part in (.25, .15, .15, .15, .15, .15)]))
    story.extend([Spacer(1, 10), paragraph("Category totals", "heading")])
    story.append(grid(["Category", "Materials", "Labour", "Total"],
                      [(g["category"], number(g["material_cost"]), number(g["labour_cost"]), number(g["total"]))
                       for g in result["categories"]], [width * part for part in (.4, .2, .2, .2)]))
    total = f'INR {number(result["grand_total"])}'
    story.extend([Spacer(1, 9), paragraph(f"Estimated total  /  {total}", "amount"), Spacer(1, 12)])
    story.append(KeepTogether([paragraph("Assumptions and limitations", "heading"),
                               *(paragraph(value, "note") for value in result["assumptions"])]))
    story.extend(paragraph(value, "note") for value in result["warnings"])
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()
