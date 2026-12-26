"""Builds docs/demo.gif: the real `npx wasl demo` command, its real output, and
the receipt it actually writes. Text and image come from the command itself.
"""
from PIL import Image, ImageDraw, ImageFont
import subprocess, shutil, os, sys

MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
W, H = 780, 470
TERM_W = 470
PAD = 22

INK = (232, 230, 224)
DIM = (143, 154, 166)
GREEN = (127, 209, 192)
BG = (20, 22, 26)
PAPER = (251, 250, 247)

font = ImageFont.truetype(MONO, 16)
font_small = ImageFont.truetype(MONO, 13)

# 1. Run the real command in a scratch directory and keep what it says.
work = "/tmp/gifdemo"
shutil.rmtree(work, ignore_errors=True)
os.makedirs(work)
subprocess.run(["npm", "init", "-y"], cwd=work, capture_output=True, text=True)
subprocess.run(["npm", "install", "../../packages/escpos"],
               cwd=work, capture_output=True, text=True)
res = subprocess.run(
    ["npx", "wasl", "demo", "--out", "receipt.png"],
    cwd=work, capture_output=True, text=True,
)
stdout = res.stdout.strip()
if res.returncode != 0 or not os.path.exists(os.path.join(work, "receipt.png")):
    sys.exit(f"demo failed: {res.returncode} {stdout} {res.stderr}")

receipt = Image.open(os.path.join(work, "receipt.png")).convert("L")
# fit the receipt into the right-hand paper column
max_h = H - 2 * PAD
scale = max_h / receipt.height
receipt = receipt.resize((max(1, int(receipt.width * scale)), max_h), Image.LANCZOS)
receipt = receipt.convert("RGB")

command = "npx wasl demo --out receipt.png"

def base_frame():
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    # paper column
    d.rectangle([TERM_W, 0, W, H], fill=(238, 236, 230))
    return im, d

def terminal_lines(im, d, typed, show_output, show_cursor=True):
    y = PAD + 6
    d.text((PAD, y - 6), "receipt-demo", font=font_small, fill=DIM)
    y += 26
    d.text((PAD, y), "$", font=font, fill=GREEN)
    d.text((PAD + 22, y), typed, font=font, fill=INK)
    if show_cursor and not show_output:
        w = d.textlength(typed, font=font)
        d.rectangle([PAD + 24 + w, y + 2, PAD + 32 + w, y + 18], fill=INK)
    if show_output:
        d.text((PAD, y + 30), stdout, font=font, fill=DIM)
        d.text((PAD, y + 56), "$", font=font, fill=GREEN)
        d.rectangle([PAD + 24, y + 58, PAD + 32, y + 74], fill=INK)

frames = []
durations = []

# 2. Typing.
for i in range(len(command) + 1):
    im, d = base_frame()
    terminal_lines(im, d, command[:i], False)
    frames.append(im)
    durations.append(45)
# pause on the finished command
for _ in range(6):
    im, d = base_frame()
    terminal_lines(im, d, command, False)
    frames.append(im)
    durations.append(60)

# 3. Output, then the receipt slides in.
for step in range(7):
    im, d = base_frame()
    terminal_lines(im, d, command, True)
    h = int(receipt.height * (step / 6))
    if h > 4:
        piece = receipt.crop((0, receipt.height - h, receipt.width, receipt.height))
        x = TERM_W + (W - TERM_W - receipt.width) // 2
        im.paste(piece, (x, H - h - PAD))
    frames.append(im)
    durations.append(90)

# 4. Hold on the result.
im, d = base_frame()
terminal_lines(im, d, command, True, show_cursor=False)
x = TERM_W + (W - TERM_W - receipt.width) // 2
im.paste(receipt, (x, PAD))
frames.append(im)
durations.append(2600)

out = sys.argv[1] if len(sys.argv) > 1 else "demo.gif"
frames[0].save(out, save_all=True, append_images=frames[1:], duration=durations,
               loop=0, optimize=True)
print(f"{out}: {len(frames)} frames, {os.path.getsize(out) / 1024:.0f} KB")
print(f"command output was: {stdout!r}")
