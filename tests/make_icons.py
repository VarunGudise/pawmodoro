"""Redraws the extension icons from the pet artwork. Run it after changing petArt.js."""

import base64
import functools
import http.server
import threading
from pathlib import Path

from chrome import Chrome

ROOT = Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


files = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT)
)
threading.Thread(target=files.serve_forever, daemon=True).start()
chrome = Chrome()
try:
    page = chrome.open(f"http://127.0.0.1:{files.server_port}/tests/unit.html")
    page.wait("window.summary")
    page.send("Emulation.setDefaultBackgroundColorOverride", {"color": dict(r=0, g=0, b=0, a=0)})
    for size in (16, 48, 128):
        page.js(
            f"""import("/extension/lib/petArt.js").then(({{ petSvg }}) => {{
              document.body.style = "margin:0;background:none";
              document.documentElement.style.background = "none";
              document.body.innerHTML = petSvg({{ mood: "content", size: {size} }});
              const svg = document.querySelector("svg");
              svg.setAttribute("viewBox", "20 14 160 146");
              svg.style.display = "block";
            }})"""
        )
        clip = {"x": 0, "y": 0, "width": size, "height": size, "scale": 1}
        image = page.send("Page.captureScreenshot", {"format": "png", "clip": clip})["data"]
        (ROOT / f"extension/icons/{size}.png").write_bytes(base64.b64decode(image))
finally:
    chrome.close()
