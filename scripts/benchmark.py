"""Exercise an explicit Vite benchmark build in an isolated mobile Chromium tab."""
import argparse
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class StaticApp(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def measure(chromium, directory, frames):
    handler = partial(StaticApp, directory=str(directory))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        executable = os.getenv("CHROME_EXECUTABLE")
        browser = chromium.launch(
            executable_path=executable,
            channel=None if executable else os.getenv("CHROME_CHANNEL", "chrome"),
            args=["--enable-unsafe-swiftshader"],
        )
        try:
            page = browser.new_page(viewport={"width": 720, "height": 360},
                                    is_mobile=True, has_touch=True, device_scale_factor=1)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.add_init_script("""
                Object.defineProperty(navigator, 'deviceMemory', {value:8});
                const proto = WebGL2RenderingContext.prototype;
                const upload = proto.bufferSubData;
                window.uploads = 0;
                proto.bufferSubData = function(...args) {
                    window.uploads++;
                    return upload.apply(this, args);
                };
            """)
            page.goto(f"http://127.0.0.1:{server.server_port}/?benchFrames={frames}",
                      wait_until="domcontentloaded")
            hud = page.locator(".walk-benchmark")
            hud.wait_for(state="attached")
            page.keyboard.press("h")
            hud.wait_for(state="visible")
            page.keyboard.press("h")
            hud.wait_for(state="hidden")
            page.wait_for_timeout(4300)
            page.evaluate("window.uploads = 0")
            page.keyboard.press("F8")
            result = json.loads(page.locator(".walk-benchmark[data-result]").get_attribute(
                "data-result", timeout=240000))
            # Includes warm-up and returning to the original camera. Counts calls, not bytes.
            result["bufferSubData"] = page.evaluate("window.uploads")
            result["build"] = directory.name
            assert not errors, errors
            assert result["frames"] == frames
            print(json.dumps(result, ensure_ascii=False), flush=True)
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("builds", type=Path, nargs="+")
    parser.add_argument("--frames", type=int, default=30)
    parser.add_argument("--repeat", type=int, default=1)
    args = parser.parse_args()
    if not 12 <= args.frames <= 3600 or args.repeat < 1:
        parser.error("Use 12–3600 frames and at least one repeat")
    with sync_playwright() as driver:
        for index in range(args.repeat):
            for build in reversed(args.builds) if index % 2 else args.builds:
                if not (build / "index.html").exists():
                    parser.error(f"Missing benchmark build in {build}")
                measure(driver.chromium, build, args.frames)
