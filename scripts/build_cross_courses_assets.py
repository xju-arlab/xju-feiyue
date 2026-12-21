#!/usr/bin/env python3
"""Merge scraped JWXT cross-major courses + existing Fall 附件3 Excel into:
1. Canonical seed JSONs committed under `backend/data/cross_courses/`
2. Matching Spring `.xlsx` at `frontend/public/downloads/xju-2024-cross-disciplinary-courses-junior-spring.xlsx`
   (reusing exact styles/theme/column structure from the Fall 附件3 Excel)
3. Updated `frontend/src/features/credits/crossDisciplinaryData.ts`
"""
from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
FALL_XLSX = ROOT / "frontend/public/downloads/xju-2024-cross-disciplinary-courses-junior-fall.xlsx"
SPRING_XLSX = ROOT / "frontend/public/downloads/xju-2024-cross-disciplinary-courses-junior-spring.xlsx"
DATA_DIR = ROOT / "backend/data/cross_courses"
TS_OUT = ROOT / "frontend/src/features/credits/crossDisciplinaryData.ts"

FALL_SEM = "2026-2027学年第一学期"
SPRING_SEM = "2026-2027学年第二学期"
SPRING_WINDOW = "2026-12-21 10:00 → 2026-12-26 23:59"

BROWSER_OUTPUTS = Path(
    "/Users/winbeau/.gemini/antigravity/brain/dbdd39c5-5c91-4c02-a291-57de2b38d8ca/browser_sandbox/outputs"
)
CHUNK_SPECS = [
    ("step_106.json", "rows_0_29"),
    ("step_108.json", "rows_30_69"),
    ("step_122.json", "rows_70_99"),
    ("step_112.json", "rows_0_39"),
    ("step_114.json", "rows_40_79"),
    ("step_116.json", "rows_80_99"),
    ("step_118.json", "rows_0_34"),
    ("step_120.json", "rows_35_55"),
]

HEADERS_SPRING_RAW = [
    "序号",
    "课程",
    "学分",
    "类别",
    "承担单位",
    "上课班号",
    "上课班级名称",
    "限选人数",
    "已选/免听",
    "可选人数",
    "周次",
    "任课教师",
    "上课时间",
    "上课地点",
    "状态",
    "操作",
]


def is_cs_dept(dept: str) -> bool:
    return "计算机" in dept


def parse_fall_xlsx() -> list[dict]:
    """Read Fall 附件3 Sheet3 + Sheet2 note column."""
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(FALL_XLSX) as z:
        sst_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        sst = [
            "".join(t.text or "" for t in si.findall(".//s:t", ns))
            for si in sst_root.findall("s:si", ns)
        ]

        def read_sheet(xml_path: str) -> list[dict[str, str]]:
            root = ET.fromstring(z.read(xml_path))
            out = []
            for r in root.findall(".//s:sheetData/s:row", ns):
                vals: dict[str, str] = {}
                for c in r.findall("s:c", ns):
                    col = "".join(ch for ch in c.attrib["r"] if ch.isalpha())
                    v = c.find("s:v", ns)
                    if v is not None and v.text is not None:
                        vals[col] = sst[int(v.text)] if c.attrib.get("t") == "s" else v.text
                out.append(vals)
            return out

        # Map (code, teacher, campus) -> Sheet2 col J system category
        sheet2_cats: dict[tuple[str, str], str] = {}
        for row in read_sheet("xl/worksheets/sheet2.xml")[1:]:
            code = (row.get("C") or "").strip()
            teacher = (row.get("E") or "").strip()
            j_cat = (row.get("J") or "").strip()
            if code and j_cat and j_cat != "#N/A":
                sheet2_cats[(code, teacher)] = j_cat

        records: list[dict] = []
        section = "同校区学科交叉课"
        for row in read_sheet("xl/worksheets/sheet1.xml")[3:]:
            a = (row.get("A") or "").strip()
            if "跨校区" in a:
                section = "跨校区学科交叉课"
                continue
            dept = (row.get("B") or "").strip()
            code = (row.get("C") or "").strip()
            if not dept or not code or code == "课程代码":
                continue
            name = (row.get("D") or "").strip()
            teachers = (row.get("E") or "").strip()
            category = (row.get("F") or "").strip()
            weeks = (row.get("G") or "").strip()
            campus = (row.get("H") or "").strip()
            note = (row.get("I") or "").strip()
            sys_cat = sheet2_cats.get((code, teachers), "")
            if sys_cat and not note:
                note = sys_cat
            if section == "跨校区学科交叉课":
                note = f"跨校区；{note}" if note else "跨校区"
            records.append(
                {
                    "semester": FALL_SEM,
                    "source": "attachment3_fall",
                    "seq": int(float(a)) if re.match(r"^\d+(\.\d+)?$", a) else None,
                    "dept": dept,
                    "code": code,
                    "name": name,
                    "credit": None,
                    "category": category,
                    "class_no": "",
                    "class_name": "",
                    "capacity": None,
                    "enrolled": "",
                    "available": None,
                    "weeks": weeks,
                    "teachers": teachers,
                    "schedule": "",
                    "location": "",
                    "campus": campus,
                    "is_cs_college": is_cs_dept(dept),
                    "note": note,
                }
            )
    return records


def load_spring_raw_rows() -> list[list[str]]:
    raw_cache = DATA_DIR / "2026-2027-2-raw.json"
    if all((BROWSER_OUTPUTS / fname).exists() for fname, _ in CHUNK_SPECS):
        rows: list[list[str]] = []
        for fname, key in CHUNK_SPECS:
            d = json.loads((BROWSER_OUTPUTS / fname).read_text(encoding="utf-8"))["value"]
            rows.extend(d[key])
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        raw_cache.write_text(
            json.dumps(
                {
                    "semester": SPRING_SEM,
                    "timeWindow": SPRING_WINDOW,
                    "sourceUrl": "/xjdxjw/student/wsxk.wnjzyxk.html?menucode=S2020210&bqflag=1",
                    "queryEndpoint": "/xjdxjw/taglib/DataTable.jsp?tableId=5929188",
                    "headers": HEADERS_SPRING_RAW,
                    "rowCount": len(rows),
                    "rows": rows,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        return rows
    if raw_cache.exists():
        return json.loads(raw_cache.read_text(encoding="utf-8"))["rows"]
    raise FileNotFoundError("No browser chunk files or cached raw JSON found.")


def group_spring_offerings(raw_rows: list[list[str]]) -> list[dict]:
    """Merge multi-week/multi-teacher continuation rows into one offering per class section."""
    offerings: list[dict] = []
    for r in raw_rows:
        (
            seq,
            course,
            credit,
            cat,
            dept,
            class_no,
            class_name,
            cap,
            enrolled,
            avail,
            weeks,
            teacher,
            time_str,
            loc,
            _status,
            _op,
        ) = [c.strip() for c in r]

        cm = re.search(r"\(([^()]*校区)\)\s*$", loc)
        campus = cm.group(1) if cm else ""

        if course:
            m = re.match(r"^\[([^\]]+)\]\s*(.+)$", course)
            code, name = (m.group(1).strip(), m.group(2).strip()) if m else ("", course)
            offerings.append(
                {
                    "semester": SPRING_SEM,
                    "source": "jwxt_wnjzyxk_spring",
                    "seq": int(seq) if seq.isdigit() else None,
                    "dept": dept,
                    "code": code,
                    "name": name,
                    "credit": float(credit) if credit else None,
                    "category": cat,
                    "class_no": class_no,
                    "class_name": class_name,
                    "capacity": int(cap) if cap.isdigit() else None,
                    "enrolled": enrolled,
                    "available": int(avail) if avail.lstrip("-").isdigit() else None,
                    "weeks_list": [weeks] if weeks else [],
                    "teachers_list": [teacher] if teacher else [],
                    "times_list": [time_str] if time_str else [],
                    "locs_list": [loc] if loc else [],
                    "campus": campus,
                    "is_cs_college": is_cs_dept(dept),
                }
            )
        elif class_no:
            prev = offerings[-1]
            offerings.append(
                {
                    "semester": SPRING_SEM,
                    "source": "jwxt_wnjzyxk_spring",
                    "seq": int(seq) if seq.isdigit() else None,
                    "dept": prev["dept"],
                    "code": prev["code"],
                    "name": prev["name"],
                    "credit": prev["credit"],
                    "category": prev["category"],
                    "class_no": class_no,
                    "class_name": class_name or prev["class_name"],
                    "capacity": int(cap) if cap.isdigit() else None,
                    "enrolled": enrolled,
                    "available": int(avail) if avail.lstrip("-").isdigit() else None,
                    "weeks_list": [weeks] if weeks else [],
                    "teachers_list": [teacher] if teacher else [],
                    "times_list": [time_str] if time_str else [],
                    "locs_list": [loc] if loc else [],
                    "campus": campus or prev["campus"],
                    "is_cs_college": prev["is_cs_college"],
                }
            )
        else:
            prev = offerings[-1]
            if weeks and weeks not in prev["weeks_list"]:
                prev["weeks_list"].append(weeks)
            if teacher and teacher not in prev["teachers_list"]:
                prev["teachers_list"].append(teacher)
            if time_str and time_str not in prev["times_list"]:
                prev["times_list"].append(time_str)
            if loc and loc not in prev["locs_list"]:
                prev["locs_list"].append(loc)
            if not prev["campus"] and campus:
                prev["campus"] = campus

    normalized: list[dict] = []
    for o in offerings:
        weeks_str = "、".join(o["weeks_list"])
        teachers_str = " ".join(o["teachers_list"])
        times_str = "；".join(o["times_list"])
        locs_str = "；".join(o["locs_list"])
        credit_fmt = (
            str(int(o["credit"]))
            if o["credit"] is not None and float(o["credit"]).is_integer()
            else (f"{o['credit']:.1f}" if o["credit"] is not None else "")
        )
        note_parts = []
        if credit_fmt:
            note_parts.append(f"{credit_fmt}学分")
        if o["class_no"]:
            note_parts.append(f"班号{o['class_no']}")
        if o["class_name"]:
            note_parts.append(o["class_name"])
        if times_str:
            note_parts.append(times_str)
        if locs_str:
            note_parts.append(locs_str.replace(f"({o['campus']})", "").strip() if o["campus"] else locs_str)
        if o["is_cs_college"]:
            note_parts.append("计算机学院，不计入计科外学院学科交叉")
        normalized.append(
            {
                "semester": o["semester"],
                "source": o["source"],
                "seq": o["seq"],
                "dept": o["dept"],
                "code": o["code"],
                "name": o["name"],
                "credit": o["credit"],
                "category": o["category"],
                "class_no": o["class_no"],
                "class_name": o["class_name"],
                "capacity": o["capacity"],
                "enrolled": o["enrolled"],
                "available": o["available"],
                "weeks": weeks_str,
                "teachers": teachers_str,
                "schedule": times_str,
                "location": locs_str,
                "campus": o["campus"],
                "is_cs_college": o["is_cs_college"],
                "note": "；".join(note_parts),
            }
        )
    return normalized


def col_letter(idx: int) -> str:
    """1-based column index -> Excel column letters."""
    out = ""
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        out = chr(65 + rem) + out
    return out


class SharedStrings:
    def __init__(self) -> None:
        self._items: list[str] = []
        self._index: dict[str, int] = {}

    def add(self, text: str) -> int:
        if text not in self._index:
            self._index[text] = len(self._items)
            self._items.append(text)
        return self._index[text]

    def to_xml(self) -> bytes:
        parts = [
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(self._items)}" uniqueCount="{len(self._items)}">',
        ]
        for s in self._items:
            esc = escape(s)
            preserve = ' xml:space="preserve"' if (s.startswith(" ") or s.endswith(" ") or "\n" in s) else ""
            parts.append(f"<si><t{preserve}>{esc}</t></si>")
        parts.append("</sst>")
        return "".join(parts).encode("utf-8")


def cell_xml(ref: str, val: str | int | float | None, style: int, sst: SharedStrings) -> str:
    if val is None or val == "":
        return f'<c r="{ref}" s="{style}"/>'
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return f'<c r="{ref}" s="{style}"><v>{val}</v></c>'
    idx = sst.add(str(val))
    return f'<c r="{ref}" s="{style}" t="s"><v>{idx}</v></c>'


def build_sheet_xml(
    *,
    cols_widths: list[float],
    rows: list[tuple[list[tuple[str | int | float | None, int]], float | None]],
    merges: list[str],
    freeze_y: int,
    autofilter: str | None,
    sst: SharedStrings,
    tab_selected: bool = False,
    landscape: bool = True,
) -> bytes:
    max_col = max(len(r[0]) for r in rows) if rows else len(cols_widths)
    dim = f"A1:{col_letter(max_col)}{len(rows)}"
    sel_attr = ' tabSelected="1"' if tab_selected else ""
    parts = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
        f'<dimension ref="{dim}"/>',
        "<sheetViews>",
        f'<sheetView{sel_attr} workbookViewId="0">',
        f'<pane ySplit="{freeze_y}" topLeftCell="A{freeze_y + 1}" activePane="bottomLeft" state="frozen"/>',
        '<selection pane="bottomLeft" activeCell="A' + str(freeze_y + 1) + '" sqref="A' + str(freeze_y + 1) + '"/>',
        "</sheetView>",
        "</sheetViews>",
        '<sheetFormatPr defaultColWidth="10" defaultRowHeight="16"/>',
        "<cols>",
    ]
    for i, w in enumerate(cols_widths, start=1):
        parts.append(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>')
    parts.append("</cols>")
    parts.append("<sheetData>")
    for r_idx, (cells, height) in enumerate(rows, start=1):
        ht_attr = f' ht="{height}" customHeight="1"' if height else ""
        parts.append(f'<row r="{r_idx}" spans="1:{len(cells)}"{ht_attr}>')
        for c_idx, (val, style) in enumerate(cells, start=1):
            parts.append(cell_xml(f"{col_letter(c_idx)}{r_idx}", val, style, sst))
        parts.append("</row>")
    parts.append("</sheetData>")
    if autofilter:
        parts.append(f'<autoFilter ref="{autofilter}"/>')
    if merges:
        parts.append(f'<mergeCells count="{len(merges)}">')
        for m in merges:
            parts.append(f'<mergeCell ref="{m}"/>')
        parts.append("</mergeCells>")
    orient = "landscape" if landscape else "portrait"
    parts.append(
        '<pageMargins left="0.5" right="0.3" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>'
        f'<pageSetup paperSize="9" fitToHeight="0" orientation="{orient}"/>'
        "</worksheet>"
    )
    return "".join(parts).encode("utf-8")


def write_spring_xlsx(offerings: list[dict], raw_rows: list[list[str]]) -> None:
    """Write Spring .xlsx reusing exact styles.xml & theme1.xml from Fall 附件3."""
    with zipfile.ZipFile(FALL_XLSX) as zf:
        styles_xml = zf.read("xl/styles.xml")
        theme_xml = zf.read("xl/theme/theme1.xml")

    sst = SharedStrings()

    # Sheet3 (main, matching Fall 附件3 layout & styles verbatim)
    by_dept = sorted(offerings, key=lambda o: (o["dept"], o["code"], o["class_no"], o["teachers"]))
    s3_rows: list[tuple[list[tuple[str | int | float | None, int]], float | None]] = [
        (
            [
                (f"附件3 ：学科交叉课（跨专业选修课）课表（{SPRING_SEM}）", 16),
                ("", 17), ("", 18), ("", 18), ("", 19), ("", 19), ("", 20), ("", 16), ("", 16),
            ],
            35,
        ),
        (
            [
                (
                    f"要选“学科交叉课”的学生，选择“选课(外年级/专业)”功能（仅支持电脑端）选课。数据采自教务系统（{SPRING_SEM}，时间区段：{SPRING_WINDOW}）。",
                    21,
                ),
                ("", 21), ("", 21), ("", 21), ("", 21), ("", 21), ("", 21), ("", 21), ("", 21),
            ],
            22,
        ),
        (
            [
                ("序号", 2),
                ("承担单位", 3),
                ("课程代码", 3),
                ("课程名称", 3),
                ("主讲教师姓名", 4),
                ("课程类别", 3),
                ("上课周次", 3),
                ("校区", 5),
                ("备注", 5),
            ],
            22,
        ),
    ]
    for i, o in enumerate(by_dept, start=1):
        s3_rows.append(
            (
                [
                    (i, 6),
                    (o["dept"], 7),
                    (o["code"], 8),
                    (o["name"], 7),
                    (o["teachers"], 7),
                    (o["category"], 7),
                    (o["weeks"], 8),
                    (o["campus"], 7),
                    (o["note"], 7),
                ],
                None,
            )
        )
    sheet1_bytes = build_sheet_xml(
        cols_widths=[6, 28, 12, 26, 18, 22, 12, 11, 46],
        rows=s3_rows,
        merges=["A1:I1", "A2:I2"],
        freeze_y=3,
        autofilter=f"A3:I{len(s3_rows)}",
        sst=sst,
        tab_selected=True,
    )

    # Sheet2 (sorted by course code, matching Fall Sheet2)
    by_code = sorted(offerings, key=lambda o: (o["code"], o["dept"], o["class_no"], o["teachers"]))
    s2_rows: list[tuple[list[tuple[str | int | float | None, int]], float | None]] = [
        (
            [
                ("序号", 2),
                ("承担单位", 3),
                ("课程代码", 3),
                ("课程名称", 3),
                ("主讲教师姓名", 4),
                ("课程类别", 3),
                ("上课周次", 3),
                ("校区", 5),
                ("学分", 5),
                ("上课时间与地点", 5),
            ],
            22,
        )
    ]
    for i, o in enumerate(by_code, start=1):
        time_loc = " ".join(p for p in [o["schedule"], o["location"]] if p)
        s2_rows.append(
            (
                [
                    (i, 6),
                    (o["dept"], 7),
                    (o["code"], 8),
                    (o["name"], 7),
                    (o["teachers"], 7),
                    (o["category"], 7),
                    (o["weeks"], 8),
                    (o["campus"], 7),
                    (o["credit"], 6),
                    (time_loc, 7),
                ],
                None,
            )
        )
    sheet2_bytes = build_sheet_xml(
        cols_widths=[6, 28, 12, 26, 18, 22, 12, 11, 7, 42],
        rows=s2_rows,
        merges=[],
        freeze_y=1,
        autofilter=f"A1:J{len(s2_rows)}",
        sst=sst,
    )

    # Sheet1 (full 15-col JWXT raw snapshot across all 256 rows, preserving continuation rows)
    raw_headers = HEADERS_SPRING_RAW[:15]
    s1_rows: list[tuple[list[tuple[str | int | float | None, int]], float | None]] = [
        ([(h, 3 if idx > 0 else 2) for idx, h in enumerate(raw_headers)], 22)
    ]
    for r in raw_rows:
        cells: list[tuple[str | int | float | None, int]] = []
        for idx in range(15):
            val: str | int | float | None = r[idx]
            if idx == 0 and val.isdigit():
                val = int(val)
            elif idx == 2 and val:
                try:
                    val = float(val)
                except ValueError:
                    pass
            elif idx in (7, 9) and val.lstrip("-").isdigit():
                val = int(val)
            cells.append((val, 6 if idx in (0, 2, 7, 9) else 7))
        s1_rows.append((cells, None))
    sheet3_bytes = build_sheet_xml(
        cols_widths=[6, 28, 7, 22, 28, 9, 18, 8, 9, 8, 10, 14, 18, 26, 8],
        rows=s1_rows,
        merges=[],
        freeze_y=1,
        autofilter=f"A1:O{len(s1_rows)}",
        sst=sst,
    )

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
        "</Types>"
    ).encode("utf-8")

    rels_root = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    ).encode("utf-8")

    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        "<sheets>"
        '<sheet name="Sheet3" sheetId="1" r:id="rId1"/>'
        '<sheet name="Sheet2" sheetId="2" r:id="rId2"/>'
        '<sheet name="Sheet1" sheetId="3" r:id="rId3"/>'
        "</sheets>"
        "</workbook>"
    ).encode("utf-8")

    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>'
        '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>'
        '<Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
        "</Relationships>"
    ).encode("utf-8")

    SPRING_XLSX.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(SPRING_XLSX, "w", compression=zipfile.ZIP_DEFLATED) as zout:
        zout.writestr("[Content_Types].xml", content_types)
        zout.writestr("_rels/.rels", rels_root)
        zout.writestr("xl/workbook.xml", workbook_xml)
        zout.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        zout.writestr("xl/styles.xml", styles_xml)
        zout.writestr("xl/theme/theme1.xml", theme_xml)
        zout.writestr("xl/sharedStrings.xml", sst.to_xml())
        zout.writestr("xl/worksheets/sheet1.xml", sheet1_bytes)
        zout.writestr("xl/worksheets/sheet2.xml", sheet2_bytes)
        zout.writestr("xl/worksheets/sheet3.xml", sheet3_bytes)


def write_ts_data(fall_records: list[dict], spring_offerings: list[dict]) -> None:
    cs_map: dict[str, dict] = {}
    non_cs_map: dict[str, dict] = {}

    for rec in [*fall_records, *spring_offerings]:
        code = rec["code"].strip()
        dept = rec["dept"].strip()
        name = rec["name"].strip()
        cat = rec["category"].strip()
        sem = rec["semester"]
        if not code:
            continue
        if rec["is_cs_college"]:
            entry = cs_map.setdefault(code, {"code": code, "name": name, "dept": dept, "semesters": []})
            if sem not in entry["semesters"]:
                entry["semesters"].append(sem)
        else:
            # Do not put core-only courses (e.g. 129000048 软件学院 核心课-24) into auto-elective matcher.
            if "核心课" in cat and "选修" not in cat and "学科交叉" not in cat:
                continue
            entry = non_cs_map.setdefault(code, {"code": code, "name": name, "dept": dept, "semesters": []})
            if sem not in entry["semesters"]:
                entry["semesters"].append(sem)

    cs_list = sorted(cs_map.values(), key=lambda x: x["code"])
    non_cs_list = sorted(non_cs_map.values(), key=lambda x: x["code"])

    content = f"""/**
 * 学科交叉课（跨专业选修课）课表 —— 大三上（附件3）+ 大三下（教务选课(外年级/专业)）合并参考清单。
 *
 * 注意：
 * 1. 数据同步自后端数据库 `cross_disciplinary_courses` 表（seed 来源：backend/data/cross_courses/）。
 * 2. 对计算机科学与技术专业学生，学科交叉 4 学分（且不少于 2 门）必须选修【其他学院】课程，
 *    计算机科学与技术学院（网络空间安全学院）自身开设的课程（含 122 开头及本院跨院列表中的 100048/100513 等）不计入这 4 学分。
 */

export type CrossDisciplinaryRefCourse = {{
  code: string
  name: string
  dept: string
  semesters?: readonly string[]
}}

/** 大三第一学期（2026-2027学年第一学期）原始 Excel 课表下载地址。 */
export const CROSS_DISCIPLINARY_XLSX_URL = '/downloads/xju-2024-cross-disciplinary-courses-junior-fall.xlsx'
export const CROSS_DISCIPLINARY_XLSX_NAME = '附件3-学科交叉课（跨专业选修课）课表（大三第一学期参考）.xlsx'

/** 大三第二学期（2026-2027学年第二学期）跨专业选修 Excel 课表下载地址。 */
export const CROSS_DISCIPLINARY_SPRING_XLSX_URL = '/downloads/xju-2024-cross-disciplinary-courses-junior-spring.xlsx'
export const CROSS_DISCIPLINARY_SPRING_XLSX_NAME = '附件3-学科交叉课（跨专业选修课）课表（2026-2027学年第二学期）.xlsx'

/** 计算机学院开设的课程（共 {len(cs_list)} 门）：对计科学生不计入「外学院学科交叉 4 学分」。 */
export const CS_COLLEGE_EXCLUDED_CROSS_COURSES: readonly CrossDisciplinaryRefCourse[] = {json.dumps(cs_list, ensure_ascii=False, indent=2)}

export const CS_COLLEGE_EXCLUDED_CROSS_CODES: ReadonlySet<string> = new Set(
  CS_COLLEGE_EXCLUDED_CROSS_COURSES.map((c) => c.code),
)

/** 其他学院开设的学科交叉 / 跨专业选修参考课程（共 {len(non_cs_list)} 门，合并 2026-2027 第一、二学期）。 */
export const NON_CS_CROSS_DISCIPLINARY_REF_COURSES: readonly CrossDisciplinaryRefCourse[] = {json.dumps(non_cs_list, ensure_ascii=False, indent=2)}

export const NON_CS_CROSS_DISCIPLINARY_BY_CODE: ReadonlyMap<
  string,
  CrossDisciplinaryRefCourse
> = new Map(NON_CS_CROSS_DISCIPLINARY_REF_COURSES.map((c) => [c.code, c]))
"""
    TS_OUT.write_text(content, encoding="utf-8")


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fall_records = parse_fall_xlsx()
    raw_rows = load_spring_raw_rows()
    spring_offerings = group_spring_offerings(raw_rows)

    (DATA_DIR / "courses.json").write_text(
        json.dumps(
            {
                "semesters": [FALL_SEM, SPRING_SEM],
                "springTimeWindow": SPRING_WINDOW,
                "courses": [*fall_records, *spring_offerings],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    write_spring_xlsx(spring_offerings, raw_rows)
    write_ts_data(fall_records, spring_offerings)

    print(f"Fall records: {len(fall_records)}")
    print(f"Spring offerings: {len(spring_offerings)} (from {len(raw_rows)} raw rows)")
    print(f"Total DB seed records: {len(fall_records) + len(spring_offerings)}")
    print(f"Wrote {SPRING_XLSX} ({SPRING_XLSX.stat().st_size} bytes)")
    print(f"Wrote {TS_OUT}")


if __name__ == "__main__":
    main()
