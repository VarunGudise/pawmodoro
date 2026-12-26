"""A tiny Chrome driver using only Python's standard library.

It starts a separate, headless Chrome with a throwaway profile and talks to it over a pipe with the
Chrome DevTools Protocol. Your own Chrome windows and data are never touched.
"""

import base64
import json
import os
import queue
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

CHROME = os.environ.get(
    "CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
)


def wait_for(check, what, seconds=10):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if value := check():
            return value
        time.sleep(0.1)
    raise AssertionError(f"Timed out waiting for: {what}")


class Page:
    def __init__(self, chrome, target_id):
        self.chrome, self.target_id = chrome, target_id
        self.session = chrome.send(
            "Target.attachToTarget", {"targetId": target_id, "flatten": True}
        )["sessionId"]
        self.send("Runtime.enable")
        self.send("Page.enable")

    def send(self, method, params=None):
        return self.chrome.send(method, params, self.session)

    def js(self, code):
        reply = self.send(
            "Runtime.evaluate",
            {"expression": code, "awaitPromise": True, "returnByValue": True, "userGesture": True},
        )
        if "exceptionDetails" in reply:
            raise AssertionError(f"{code[:80]}: {json.dumps(reply['exceptionDetails'])[:600]}")
        return reply["result"].get("value")

    def try_js(self, code):
        try:
            return self.js(code)
        except (AssertionError, RuntimeError):  # the page is between two addresses
            return None

    def wait(self, code, seconds=10):
        return wait_for(lambda: self.try_js(code), code, seconds)

    def wait_text(self, text, seconds=10):
        self.wait(f"document.body?.innerText.includes({json.dumps(text)})", seconds)

    def click(self, selector):
        self.js(f"document.querySelector({json.dumps(selector)}).click()")

    def fill(self, selector, value):
        self.js(
            f"(() => {{ const e = document.querySelector({json.dumps(selector)});"
            f"e.value = {json.dumps(value)}; e.dispatchEvent(new Event('change')); }})()"
        )

    def goto(self, url):
        self.send("Page.navigate", {"url": url})

    def screenshot(self, path, width, height):
        size = {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False}
        self.send("Emulation.setDeviceMetricsOverride", size)
        time.sleep(0.3)
        data = self.send("Page.captureScreenshot", {"format": "png"})["data"]
        Path(path).write_bytes(base64.b64decode(data))

    def close(self):
        self.chrome.send("Target.closeTarget", {"targetId": self.target_id})


class Chrome:
    def __init__(self, *flags):
        self.profile = tempfile.mkdtemp(prefix="pawmodoro-chrome-")
        chrome_reads, we_write = os.pipe()
        we_read, chrome_writes = os.pipe()
        command = [
            CHROME,
            "--headless=new",
            f"--user-data-dir={self.profile}",
            "--remote-debugging-pipe",
            "--enable-unsafe-extension-debugging",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-background-networking",
            "--disable-component-update",
            "--mute-audio",
            *flags,
            "about:blank",
        ]
        self.process = subprocess.Popen(
            ["bash", "-c", f'exec "$0" "$@" 3<&{chrome_reads} 4>&{chrome_writes}', *command],
            pass_fds=(chrome_reads, chrome_writes),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        os.close(chrome_reads)
        os.close(chrome_writes)
        self._out = os.fdopen(we_write, "wb", buffering=0)
        self._in = os.fdopen(we_read, "rb", buffering=0)
        self._replies: dict[int, queue.Queue] = {}
        self._next_id = 0
        self.problems: list[str] = []
        threading.Thread(target=self._listen, daemon=True).start()

    def _listen(self):
        buffer = b""
        while chunk := self._in.read(65536):
            *messages, buffer = (buffer + chunk).split(b"\0")
            for raw in messages:
                message = json.loads(raw)
                if message.get("id") in self._replies:
                    self._replies[message["id"]].put(message)
                elif message.get("method") == "Runtime.exceptionThrown":
                    details = message["params"]["exceptionDetails"]
                    self.problems.append(json.dumps(details)[:600])

    def send(self, method, params=None, session=None):
        self._next_id += 1
        message = {"id": self._next_id, "method": method, "params": params or {}}
        if session:
            message["sessionId"] = session
        reply = self._replies[self._next_id] = queue.Queue()
        self._out.write(json.dumps(message).encode() + b"\0")
        try:
            answer = reply.get(timeout=15)
        except queue.Empty:
            raise RuntimeError(f"Chrome did not answer {method}") from None
        if "error" in answer:
            raise RuntimeError(f"{method}: {answer['error']['message']}")
        return answer["result"]

    def open(self, url):
        return Page(self, self.send("Target.createTarget", {"url": url})["targetId"])

    def targets(self):
        return self.send("Target.getTargets")["targetInfos"]

    def close(self):
        self.process.terminate()
        try:
            self.process.wait(5)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        shutil.rmtree(self.profile, ignore_errors=True)
