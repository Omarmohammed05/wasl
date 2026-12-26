#!/usr/bin/env python3
"""Writes test fixtures from independent reference implementations:
  arabic.json  — shaping (arabic_reshaper) and visual order (python-bidi)
  qr.json      — QR matrices (python-qrcode)
  barcode.json — Code 128 / Code 39 / EAN-13 patterns (python-barcode)
Run: pip install arabic_reshaper python-bidi qrcode python-barcode
"""
import json, os
from arabic_reshaper import ArabicReshaper
_RESHAPER = ArabicReshaper(configuration={'delete_harakat': False, 'support_ligatures': True})
from bidi.algorithm import get_display
import qrcode
from qrcode.constants import ERROR_CORRECT_L, ERROR_CORRECT_M, ERROR_CORRECT_Q, ERROR_CORRECT_H
import barcode
from barcode.writer import SVGWriter

OUT = "packages/escpos/test/fixtures"
os.makedirs(OUT, exist_ok=True)

SAMPLES = [
    "سلام", "مطعم النيل", "الإجمالي", "لا", "الضريبة 14%", "قهوة تركي",
    "شاي بالنعناع", "فاتورة ضريبية", "١٢٣", "ABC", "بصل", "أرز", "لحم",
    "بسلة", "كشري كبير", "إجمالي الفاتورة 245.50 ج.م", "عدد 3 أصناف",
    "أهلاً وسهلاً", "الفاتورة رقم 1042", "٢٠٢٦", "شكرًا لزيارتكم",
]
arabic = []
for s in SAMPLES:
    shaped = _RESHAPER.reshape(s)
    arabic.append({
        "text": s,
        "shaped": [ord(c) for c in shaped],
        "visual": get_display(shaped),
    })
json.dump(arabic, open(f"{OUT}/arabic.json", "w"), ensure_ascii=False, indent=1)

lv = {"L": ERROR_CORRECT_L, "M": ERROR_CORRECT_M, "Q": ERROR_CORRECT_Q, "H": ERROR_CORRECT_H}
QR_CASES = [
    ("https://invoicing.eta.gov.eg/i/abc123", "M", 2),
    ("https://invoicing.eta.gov.eg/i/abc123", "L", 4),
    ("كشري كبير - 45.00 ج.م", "M", 1),
    ("https://eta.gov.eg/receipt?uuid=8f14e45fceea167a5a36dedd4bea2543&total=245.50", "Q", 6),
    ("https://eta.gov.eg/r/1", "H", 0),
    ("inv-1042-receipt", "L", 3),
    ("https://swiftpos.pages.dev", "M", 5),
]
qr = []
for text, ec, mask in QR_CASES:
    q = qrcode.QRCode(version=None, error_correction=lv[ec], mask_pattern=mask, box_size=1, border=0)
    q.add_data(text.encode("utf-8"), optimize=0)
    q.make(fit=True)
    qr.append({"text": text, "ec": ec, "mask": mask, "version": q.version,
               "rows": ["".join("1" if v else "0" for v in row) for row in q.modules]})
json.dump(qr, open(f"{OUT}/qr.json", "w"), ensure_ascii=False, indent=1)

def bits(sym, data):
    b = barcode.get(sym, data, writer=SVGWriter())
    return "".join(b.build()[0])

from barcode.charsets import code39 as c39
bc = {
    "code128": [{"data": d, "bits": bits("code128", d)} for d in ["ABC-123", "ORDER-ABC"]],
    "code128c": [{"data": d, "bits": bits("code128", d)} for d in ["04501234", "20261226"]],
    "code39": {
        "edge": c39.EDGE,
        "patterns": {ch: pat for ch, (idx, pat) in c39.MAP.items()},
    },
    "ean13": [{"data": d, "bits": bits("ean13", d)} for d in ["590123412345", "622103123456"]],
}
json.dump(bc, open(f"{OUT}/barcode.json", "w"), ensure_ascii=False, indent=1)
print("fixtures written")
