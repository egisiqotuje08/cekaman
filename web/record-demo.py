import sys, json, time
sys.path.insert(0, "/home/hatch/.local/lib/python3.12/site-packages")
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8791"
OUT = "/home/hatch/workspace/cekaman/demo-video"

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1280, "height": 800},
                        record_video_dir=OUT, record_video_size={"width": 1280, "height": 800})
    pg = ctx.new_page()
    pg.goto(BASE)
    pg.wait_for_timeout(2500)
    # Seller registers
    pg.fill("#nama", "Budi Santoso")
    pg.fill("#tgl", "1995-04-12")
    pg.fill("#kota", "Bandung")
    pg.fill("#rek", "Budi Santoso")
    pg.fill("#hp", "081234567890")
    pg.wait_for_timeout(1200)
    pg.click("text=Minta kode OTP")
    pg.wait_for_timeout(1500)
    out1 = pg.inner_text("#out1")
    otp = json.loads(out1)["demo_otp"]
    pg.fill("#kode", otp)
    pg.wait_for_timeout(800)
    pg.click("text=Segel data saya")
    pg.wait_for_timeout(2000)
    d = json.loads(pg.inner_text("#out1"))
    code, pin = d["seller_code"], d["pin"]
    print("seller:", code)
    # Buyer checks with correct city
    pg.fill("#code", code)
    pg.fill("#kotaklaim", "Bandung")
    pg.wait_for_timeout(800)
    pg.click("text=Cek sekarang")
    pg.wait_for_timeout(2500)
    # Buyer checks with wrong city claim
    pg.fill("#kotaklaim", "Jakarta")
    pg.click("text=Cek sekarang")
    pg.wait_for_timeout(2500)
    # Seller forgets
    pg.fill("#code2", code)
    pg.fill("#pin", pin)
    pg.wait_for_timeout(800)
    pg.click("text=Hapus (forget)")
    pg.wait_for_timeout(2000)
    # Check after forget -> refused
    pg.click("text=Cek sekarang")
    pg.wait_for_timeout(2500)
    pg.evaluate("window.scrollTo(0,0)")
    pg.wait_for_timeout(2000)
    ctx.close()
    b.close()
print("DEMO_RECORDED")
