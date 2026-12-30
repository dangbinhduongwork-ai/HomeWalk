"""Run after npm run build. Uses Python Playwright and an isolated Chromium profile."""
import json
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / os.getenv("HOMEWALK_DIST", "dist")
SAMPLE = "?mau=nha-6x20-loi-vao-tang-2"
ERR = []


class StaticApp(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def do_GET(self):
        if self.path.startswith("/HomeWalk/"):
            self.path = self.path[len("/HomeWalk"):]
        super().do_GET()

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass


def open_sample(context, base):
    page = context.new_page()
    page.set_default_timeout(25000)
    page.on("pageerror", lambda e: ERR.append(str(e)))
    page.goto(base + SAMPLE)
    expect(page.locator("#house-name")).to_contain_text("6 × 20")
    expect(page.locator("#editor-undo")).to_be_disabled()
    return page


PATTERNS = '''window.patterns=[];
      const post=Worker.prototype.postMessage;
      Worker.prototype.postMessage=function(message,...args){
          if(message.kind)patterns.push(message.kind);
          return post.call(this,message,...args)
      }'''


def homepage(browser, base):
    context = browser.new_context()
    page = context.new_page()
    page.add_init_script(PATTERNS)
    page.on("pageerror", lambda e: ERR.append(str(e)))
    requests = []
    page.on("console", lambda m: ERR.append(m.text) if "Shader Error" in m.text else None)
    page.on("request", lambda r: requests.append(r.url) if ".json" in r.url else None)
    page.route("**/*.json*", lambda route: route.abort())
    page.goto(base)
    expect(page.locator("#house-name")).to_contain_text("6 × 20")
    expect(page.locator("#walk-tab")).to_have_attribute("aria-selected", "true")
    expect(page.locator("#walk canvas").first).to_be_visible(timeout=25000)
    expect(page.get_by_label("Góc nhìn 3D", exact=True).locator("option[value=garden]")).to_have_count(1)
    page.wait_for_function("""() => performance.getEntriesByType('resource')
        .some(r => r.name.endsWith('/garden/meadow.webp') && r.decodedBodySize > 0)""")
    assert sorted(page.evaluate("patterns")) == ['brick','concrete','fabric','ground','paint']
    assert not requests, requests
    draft = "localStorage.getItem('homewalk.house.v1')"
    assert page.evaluate(draft) is None
    page.click("#editor-tab")
    expect(page.locator("#editor-undo")).to_be_disabled()
    page.click("#editor-projects")
    page.click("[data-new]")
    expect(page.locator("#house-name")).to_have_text("Nhà mới")
    saved = page.evaluate(draft)
    assert saved and not json.loads(saved)["rooms"]
    page.goto(base)
    expect(page.locator("#walk canvas").first).to_be_visible(timeout=25000)
    expect(page.locator("#house-name")).to_contain_text("6 × 20")
    expect(page.locator("#editor-tab")).to_contain_text("Bản đang sửa")
    assert page.evaluate(draft) == saved
    page.click("#editor-tab")
    expect(page.locator("#house-name")).to_have_text("Nhà mới")
    assert page.evaluate(draft) == saved
    page.click("#browse-samples")
    expect(page.locator(".sample-list a")).to_have_count(5)
    page.click('[data-sample="nha-6x20-phong-ngu-3"]')
    expect(page.locator("#house-name")).to_contain_text("Phòng ngủ thứ 3")
    expect(page.locator("#walk-tab")).to_have_attribute("aria-selected", "true")
    expect(page.locator("#walk canvas").first).to_be_visible(timeout=25000)
    assert page.evaluate(draft) == saved
    page.click(".walk-mode")
    rooms = page.locator('.walk-actions select:has(option[value="t2-ngu-3"])')
    expect(rooms.locator('[value="t2-ban-cong"]')).to_have_count(0)
    rooms.select_option("t2-ngu-3")
    expect(page.locator(".walk-location")).to_contain_text("Phòng ngủ 3")
    page.click("#editor-tab")
    page.click("#editor-projects")
    page.click("[data-new]")
    expect(page.locator("#house-name")).to_have_text("Nhà mới")
    assert page.evaluate(draft) == saved
    page.goto(base + "?mau=nha-6x20-phong-ngu-3&xem=3d")
    expect(page.locator("#house-name")).to_contain_text("Phòng ngủ thứ 3")
    expect(page.locator("#editor-label")).to_have_text("Bản đang sửa")
    page.click("#editor-tab")
    expect(page.locator("#house-name")).to_have_text("Nhà mới")
    assert page.evaluate(draft) == saved
    context.close()

    phone = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                                has_touch=True)
    phone.add_init_script("""Object.defineProperty(window, 'localStorage', {
        get() {throw new DOMException('blocked', 'SecurityError')} });""")
    # Simulate an incomplete MRT implementation and ensure all maps reach the worker.
    phone.add_init_script(PATTERNS)
    phone.add_init_script('''const param=WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter=function(key){
          return key===this.MAX_DRAW_BUFFERS?1:param.call(this,key)
      };''')
    page = phone.new_page()
    page.on("pageerror", lambda e: ERR.append(str(e)))
    page.goto(base + "HomeWalk/")
    expect(page.locator("#walk canvas").first).to_be_visible(timeout=25000)
    expect(page.locator("#house-name")).to_contain_text("6 × 20")
    assert len(set(page.evaluate('patterns'))) == 10
    page.tap("#browse-samples")
    expect(page.locator(".sample-card[aria-current]")).to_contain_text("Ban công sau")
    assert page.locator(".sample-picker").evaluate("d => d.scrollWidth <= d.clientWidth")
    page.tap(".sample-toggle")
    expect(page.locator(".sample-list .sample-floors")).to_have_count(5)
    page.tap(".sample-toggle")
    expect(page.locator('[data-sample="nha-6x20-phong-ngu-3"] img')).to_be_visible()
    page.keyboard.press("Escape")
    page.add_init_script("""const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
            return kind === 'webgl2' ? null : original.call(this, kind, ...args);
        };""")
    page.reload()
    expect(page.locator("#walk .sample-floors figure svg")).to_have_count(2, timeout=15000)
    expect(page.locator("#walk .sample-floors svg").first).to_be_visible()
    phone.close()
    print("Homepage OK")


def desktop(browser, base):
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    a = open_sample(context, base)
    b = open_sample(context, base)
    assert not a.evaluate("performance.getEntriesByType('resource').some(r=>r.name.includes('three-renderer'))")
    for tab in (a, b):
        tab.click("#takeoff-tab")
        tab.wait_for_selector("#takeoff-prices input")
    prices = "#takeoff-prices input"
    a.locator(prices).nth(0).fill("12400")
    b.locator(prices).nth(1).fill("2600")
    expect(b.locator(prices).nth(0)).to_have_value("12400")
    expect(a.locator(prices).nth(1)).to_have_value("2600")
    a.reload()
    a.click("#takeoff-tab")
    expect(a.locator(prices).nth(0)).to_have_value("12400")
    expect(a.locator(prices).nth(1)).to_have_value("2600")
    b.locator(prices).nth(1).fill("")
    expect(a.locator(prices).nth(1)).to_have_value("")
    b.close()
    a.check("#takeoff-items")
    expect(a.locator("#takeoff-prices")).to_contain_text("Đồ vật và cây")
    with a.expect_download() as download:
        a.click("#takeoff-export")
    csv = download.value.path().read_text(encoding="utf-8-sig")
    assert '"Sơn trần","","","m²",184.2228,' in csv
    a.click("#editor-tab")
    a.click("#editor-projects")
    a.click("[data-check]")
    expect(a.locator("[data-findings]")).to_contain_text("Chưa phát hiện")
    a.click("[data-close]")
    a.click("#editor-sample")
    a.click('button[data-sample="nha-6x20-phong-ngu-3"]')
    expect(a.locator("#house-name")).to_contain_text("Phòng ngủ thứ 3")
    a.click("#editor-undo")
    expect(a.locator("#house-name")).to_contain_text("Lối vào tầng 2")
    a.click("#editor-house-fit")

    def plan_xy(x, y):
        return a.evaluate("""([x,y]) => {
          const matrix=document.querySelector('.editor-svg .plan-wall').getScreenCTM();
          const p=new DOMPoint(x,y).matrixTransform(matrix);
          return [p.x,p.y]
        }""", [x, y])

    def table_xy():
        return a.evaluate("""() => {
          const key=Object.keys(localStorage).find(k=>k.endsWith('house.v1'));
          return JSON.parse(localStorage.getItem(key)).furniture.find(f=>f.id==='t1-ban-an').position
        }""")

    a.mouse.move(*plan_xy(2.39, 16.84))
    a.mouse.down()
    a.mouse.move(*plan_xy(3.39, 16.84), steps=9)
    a.mouse.up()
    assert table_xy() == [3.4, 16.8]
    a.click("#editor-undo")
    assert table_xy() == [2.39, 16.84]
    expect(a.locator("#editor-undo")).to_be_disabled()
    a.mouse.click(*plan_xy(3.2, 2.1))
    a.click("#editor-room-fit")
    a.click("#editor-fit")
    a.click("[data-tool=door]")
    assert a.evaluate("""() => {
      const surface=document.querySelector('#editor-surface');
      const wall=surface.querySelector('.plan-wall');
      const rect=wall.getBoundingClientRect();
      for(let i=0;i<60;i++) surface.dispatchEvent(new PointerEvent('pointermove',{
        clientX:rect.x+rect.width/2, clientY:rect.y+rect.height/2
      }));
      return wall.isConnected && !!surface.querySelector('.plan-wall.plan-selected')
    }""")
    a.click("#blueprint-tab")
    a.wait_for_selector(".blueprint-primary:enabled")
    a.evaluate("""() => {
       const button=document.querySelector('.blueprint-primary');
       button.click(); button.click();
    }""")
    expect(a.locator(".blueprint-status").first).to_contain_text("Đã hủy")
    with a.expect_download() as download:
        a.get_by_role("button", name="Xuất DXF", exact=True).click()
    dxf = download.value.path().read_text(encoding="utf-8")
    assert dxf.startswith("0\nSECTION") and dxf.rstrip().endswith("EOF")
    for quality, label, count, pixels in [("print", "PDF tờ này", 1, 4200),
                                         ("compact", "Xuất PDF", 9, 2100)]:
        a.select_option("#pdf-quality", quality)
        with a.expect_download() as download:
            a.get_by_role("button", name=label, exact=True).click()
        pdf = download.value.path().read_bytes()
        assert pdf.startswith(b"%PDF-") and len(re.findall(rb"/Type /Page\b", pdf)) == count
        assert re.search(rb"/(Height|Width) " + str(pixels).encode(), pdf)
        print(label, len(pdf), "bytes")
    a.click("#editor-tab")
    data = json.loads((ROOT / "public/samples/nha-6x20-loi-vao-tang-2.json").read_text("utf8"))
    data["meta"]["name"] = "Imported"
    a.set_input_files("#editor-file", {"name": "large.json", "mimeType": "application/json",
                                       "buffer": json.dumps(data).encode() + b" " * 270000})
    expect(a.locator("#house-name")).to_have_text("Imported")
    a.click("#editor-undo")
    expect(a.locator("#house-name")).to_contain_text("6 × 20")
    a.click("#editor-split")
    a.click("#editor-live .walk-mode")
    a.locator("#editor-surface").focus()
    a.keyboard.press("b")
    expect(a.locator("[data-tool=box]")).to_have_attribute("aria-pressed", "true")
    expect(a.locator(".walk-blueprint")).to_be_hidden()
    a.locator("#editor-live canvas").first.focus()
    a.keyboard.press("b")
    expect(a.locator(".walk-blueprint")).to_be_visible()
    context.close()
    print("Desktop OK")


def mobile(browser, base):
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                                  has_touch=True, device_scale_factor=2)
    context.add_init_script("""Object.defineProperty(window, 'localStorage', {
        get() {throw new DOMException('blocked','SecurityError')} });""")
    context.add_init_script("Object.defineProperty(navigator,'deviceMemory',{value:8})")
    page = open_sample(context, base + "HomeWalk/")
    with page.expect_download() as download:
        page.tap("#editor-unsaved button")
    assert json.loads(download.value.path().read_bytes())["rooms"]
    before = page.locator("#editor-zoom").inner_text()
    page.tap("#editor-house-fit")
    assert page.locator("#editor-zoom").inner_text() != before
    page.tap("#blueprint-tab")
    page.tap("#sheet-options")
    expect(page.locator("#pdf-quality")).to_have_value("compact")
    page.keyboard.press("Escape")
    page.tap("#walk-tab")
    page.tap(".walk-mode")
    quality = page.get_by_label('Chất lượng đồ họa', exact=True)
    expect(quality).to_have_value('medium')
    previous = page.locator('.walk-location').text_content()
    page.tap(".walk-fullscreen")
    try:
        page.set_viewport_size({"width": 844, "height": 390})
    except Exception as err:
        if "setWindowBounds" not in str(err):
            raise
        cdp = context.new_cdp_session(page)
        cdp.send(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 844,
                "height": 390,
                "deviceScaleFactor": 2,
                "mobile": True,
                "screenOrientation": {"type": "landscapePrimary", "angle": 90},
            },
        )
    expect(page.locator(".walk-fullscreen")).to_contain_text("Thoát")
    page.evaluate("""() => {
        const gl=document.querySelector('#walk canvas').getContext('webgl2');
        window.loss=gl.getExtension('WEBGL_lose_context');
        if(!loss)throw Error('WEBGL_lose_context required');
        window.drawCount=0;
        window.oldCanvas=gl.canvas;
        const proto=WebGL2RenderingContext.prototype;
        for(const k of ['drawElements','drawArrays']){
            const draw=proto[k];
            proto[k]=function(...args){
                if(drawCount <= 100 && this.canvas!==oldCanvas && this.canvas.isConnected
                   && !this.getParameter(this.FRAMEBUFFER_BINDING)) drawCount++;
                return draw.apply(this,args)
            }
        }
        loss.loseContext()
    }""")
    expect(page.locator(".walk-context-notice")).to_be_visible()
    page.evaluate("drawCount=0;loss.restoreContext()")
    expect(page.locator(".walk-context-notice")).to_be_hidden(timeout=15000)
    page.wait_for_function("drawCount>100")
    expect(quality).to_have_value('low')
    assert page.locator('.walk-location').text_content() == previous
    assert not page.evaluate("document.querySelector('#walk canvas').getContext('webgl2').getContextAttributes().antialias")
    expect(page.locator(".walk-fullscreen")).to_contain_text("Thoát")
    page.tap(".meter-toggle")
    page.tap(".meter-snap")
    expect(page.locator(".meter-snap")).to_have_attribute("aria-pressed", "true")
    page.mouse.move(285, 213)
    page.mouse.down()
    page.mouse.move(490, 230, steps=4)
    page.mouse.up()
    expect(page.locator(".meter-value")).to_contain_text("m")
    page.tap(".meter-toggle")
    expect(page.locator(".walk-meter")).to_be_hidden()
    page.tap(".walk-fullscreen")
    destinations = page.locator(".walk-actions select").first
    destinations.select_option("living:t2-khach")
    expect(page.locator(".walk-location")).to_contain_text("Phòng khách")
    expect(page.locator('#walk canvas')).to_have_attribute("aria-label", "Góc nhìn thứ nhất")
    page.locator("[data-previous]").evaluate("button => button.click()")
    expect(page.locator('#walk canvas')).to_have_attribute("aria-label", "Góc nhìn thứ ba")
    destinations.select_option("stair:thang-chu-u:mid")
    expect(page.locator(".walk-location")).to_contain_text("Cầu thang")
    destinations.select_option("entrance:t1-bep")
    expect(page.locator(".walk-location")).to_contain_text("Bếp")
    expect(destinations.locator('[value="entrance:t2-ban-cong"]')).to_have_count(0)
    page.locator("[data-previous]").evaluate("button => button.click()")
    expect(page.locator(".walk-location")).to_contain_text("Cầu thang")
    context.close()
    print("Mobile OK")


if __name__ == "__main__":
    assert (DIST / "index.html").exists(), "Run npm run build first"
    with ThreadingHTTPServer(("127.0.0.1", 0), StaticApp) as server, sync_playwright() as driver:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/"
        executable = os.getenv("CHROME_EXECUTABLE")
        channel = os.getenv("CHROME_CHANNEL", "chrome")
        browser = driver.chromium.launch(
            executable_path=executable,
            channel=None if (executable or not channel) else channel,
            args=["--enable-unsafe-swiftshader"],
        )
        try:
            homepage(browser, base)
            desktop(browser, base)
            mobile(browser, base)
            assert not ERR, ERR
        finally:
            browser.close()
            server.shutdown()
