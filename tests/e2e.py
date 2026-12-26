"""Tests the whole app: the real extension in Chrome, the real server and a second friend.

    python tests/e2e.py [folder for screenshots]

Needs Google Chrome and the packages in server/requirements-dev.txt. Uses no internet and no AI.
"""

import asyncio
import functools
import html
import http.server
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import urllib.parse
import urllib.request
from pathlib import Path

import websockets
from chrome import Chrome, wait_for

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
MINUTE = 60_000


class FakeSite(http.server.SimpleHTTPRequestHandler):
    """Stands in for every website. The page title comes from ?title=, project files from /tests."""

    def do_GET(self):
        if self.path.startswith(("/tests/", "/extension/")):
            return super().do_GET()
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        title = html.escape(query.get("title", ["Some page"])[0])
        body = f"<!doctype html><title>{title}</title><h1>REAL PAGE</h1>".encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_server(port, folder):
    env = os.environ | {"CHECKER": "keyword", "DATABASE_URL": f"sqlite:///{folder}/test.db"}
    server = subprocess.Popen(
        [sys.executable, "-B", "-m", "uvicorn", "app.main:app", "--port", str(port),
         "--log-level", "warning"],
        cwd=ROOT / "server",
        env=env,
    )

    def healthy():
        try:
            return urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1).status == 200
        except OSError:
            return False

    wait_for(healthy, "the server to start")
    return server


class App:
    """The extension, opened as ordinary tabs so the test can click its buttons."""

    def __init__(self, chrome, api):
        self.chrome, self.api = chrome, api
        self.id = chrome.send("Extensions.loadUnpacked", {"path": str(ROOT / "extension")})["id"]
        self.popup = self.open("popup")

    def open(self, name):
        page = self.chrome.open(f"chrome-extension://{self.id}/pages/{name}.html")
        page.wait("document.readyState === 'complete' && Boolean(chrome.storage)")
        return page

    def state(self):
        return self.popup.js("chrome.storage.local.get('state').then((s) => s.state)") or {}

    def edit(self, code):
        """Changes saved data directly, for example to pretend time has passed."""
        self.popup.js(
            "chrome.storage.local.get('state').then(({ state }) => {"
            f"{code}; return chrome.storage.local.set({{ state }}); }})"
        )

    def pass_time(self, minutes):
        self.edit(f"state.session.startedAt -= {minutes * MINUTE}")
        self.popup.js("chrome.runtime.sendMessage({ type: 'sync' })")

    def start(self, goal, minutes, room=""):
        self.popup.fill("#goal", goal)
        self.popup.fill("#minutes", str(minutes))
        self.popup.fill("#roomMode", room)
        self.popup.click("#idle button.main")
        self.popup.wait("!document.querySelector('#active').hidden")

    def quit(self):
        self.popup.click("#quit")
        self.popup.wait("!document.querySelector('#idle').hidden")


def shot(page, name, width, height):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(SHOTS / f"{name}.png", width, height)


BLOCKED = "location.pathname === '/pages/blocked.html' && document.querySelector('#goal')?.innerText"
REAL = "document.querySelector('h1')?.innerText === 'REAL PAGE'"


def stays_open(page, seconds=2.5):
    page.wait(REAL)
    page.js(f"new Promise((done) => setTimeout(done, {seconds * 1000}))")
    assert page.js(REAL), "a page that should stay open was blocked"


def test_settings(app):
    page = app.open("options")
    page.wait("document.querySelector('#allow').value")
    shot(page, "settings", 820, 1250)
    page.fill("#block", "bad site!")
    page.click("#save")
    page.wait_text("is not a site name")
    page.fill("#allow", "docs.test")
    page.fill("#block", "https://www.social.test/feed\nother.test")
    page.fill("#depends", "videos.test")
    page.fill("#serverUrl", app.api)
    page.click("#smartChecks")
    page.click("#shareReports")
    page.click("#save")
    page.wait_text("Saved")
    assert app.state()["settings"]["block"] == ["social.test", "other.test"]
    page.close()


def test_blocking(app):
    page = app.chrome.open("http://social.test/")
    stays_open(page, 1.5)  # nothing is blocked before a session
    shot(app.popup, "popup-idle", 340, 470)
    app.start("Study biology", 50)  # the open tab is caught too
    page.wait(BLOCKED)
    page.wait_text("social.test is on your blocked list")
    shot(page, "blocked-list", 1000, 700)
    page.click("#open")
    stays_open(page)

    page.goto("http://videos.test/?title=Biology cells explained")
    stays_open(page)
    page.js("history.pushState({}, '', '/next'); document.title = 'Minecraft speedrun'")
    page.wait(BLOCKED)  # sites like YouTube change pages without reloading
    page.wait_text("does not look related")
    shot(page, "blocked-smart", 1000, 700)
    page.goto("http://videos.test/?title=Minecraft speedrun")
    page.wait(BLOCKED)
    page.click("#open")
    stays_open(page)
    page.goto("http://videos.test/?title=Funny cats")
    page.wait(BLOCKED)  # the exception was only for that one page
    page.goto("http://docs.test/?title=Holiday photos")
    stays_open(page)
    page.close()


def test_breaks(app):
    assert app.popup.js("document.querySelector('#breakButton').disabled")
    app.pass_time(30)
    app.popup.wait("!document.querySelector('#breakButton').disabled")
    shot(app.popup, "popup-focus", 340, 440)
    app.popup.click("#breakButton")
    app.popup.wait_text("Break time")
    shot(app.popup, "popup-break", 340, 420)
    page = app.chrome.open("http://other.test/")
    stays_open(page)
    # End the break in 3 seconds with the popup's help removed: Chrome's own alarm must do it.
    app.edit(
        "state.session.breakEndsAt = Date.now() + 3000;"
        "chrome.alarms.create('event', { when: Date.now() + 3050 })"
    )
    page.wait(BLOCKED, 15)
    page.close()


def test_survives_shutdown(app):
    """Chrome stops extension code when it is quiet. The next page must still be blocked."""
    worker = next(t for t in app.chrome.targets() if t["type"] == "service_worker")
    app.chrome.send("Target.closeTarget", {"targetId": worker["targetId"]})
    page = app.chrome.open("http://other.test/")
    page.wait(BLOCKED)
    page.close()


def test_finish_and_report(app):
    app.pass_time(60)
    app.popup.wait_text("Done! 50 focused minutes, +60 XP")
    app.popup.wait_text("Level up!")
    shot(app.popup, "popup-done", 340, 520)
    state = app.state()
    assert state["session"] is None and state["pet"]["xp"] == 60
    wait_for(lambda: not app.state()["unsent"], "the session to reach the server")
    page = app.open("report")
    page.wait("!document.querySelector('#report').hidden")
    assert page.js("document.querySelector('#minutes').innerText") == "50"
    page.wait_text("videos.test")
    shot(page, "report", 820, 1150)
    page.close()


def request(url, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body or {}).encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=5))


async def friend(app, code, token):
    url = f"{app.api.replace('http', 'ws')}/v1/rooms/{code}/ws"
    hello = {"token": token, "name": "<b>Ben</b>", "level": 5, "status": "focusing"}
    see = functools.partial(asyncio.to_thread, app.popup.wait_text)
    async with websockets.connect(url) as ws:
        await ws.send(json.dumps(hello))
        await see("<b>Ben</b> (level 5)")  # shown as text, not run as HTML
        await asyncio.to_thread(shot, app.popup, "popup-room", 340, 580)
    offline = "document.querySelector('#members .offline')"
    await asyncio.to_thread(app.popup.wait, f"Boolean({offline})")
    async with websockets.connect(url) as ws:
        await ws.send(json.dumps(hello))
        await asyncio.to_thread(app.popup.wait, f"!{offline}")
        await ws.send(json.dumps({"status": "finished"}))
        await see("finished!")
        await asyncio.to_thread(app.pass_time, 30)
        await see("Everyone finished!")


def test_friends(app):
    before = app.state()["pet"]["xp"]
    app.start("Essay", 25, room="new")
    code = app.state()["room"]["code"]
    token = request(f"{app.api}/v1/devices")["token"]
    asyncio.run(friend(app, code, token))
    wait_for(lambda: app.state()["pet"]["xp"] == before + 35 + 15, "the group bonus")
    app.popup.click("#leave")
    app.popup.wait("document.querySelector('#room').hidden")


def test_wrong_room(app):
    app.popup.fill("#roomCode", "zzzzzz")
    app.start("Essay", 25, room="join")
    app.popup.wait_text("doesn't exist")
    app.quit()


def test_server_down(app, server):
    app.start("Study biology", 25)
    server.terminate()
    server.wait()
    page = app.chrome.open("http://videos.test/?title=Biology once more")
    page.wait(BLOCKED, 20)  # falls back to the "depends" list
    page.goto("http://unknown.test/?title=Anything")
    stays_open(page)
    page.close()
    app.quit()
    app.popup.wait_text("You kept 0 XP")
    assert len(app.state()["unsent"]) == 1, "the session should wait for the server"


def test_logic(chrome, port):
    page = chrome.open(f"http://127.0.0.1:{port}/tests/unit.html")
    page.wait("window.summary")
    summary = page.js("window.summary")
    assert summary["total"] > 0 and not summary["failed"], summary["failed"]
    page.close()


def main():
    site = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(FakeSite, directory=ROOT)
    )
    threading.Thread(target=site.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory() as folder:
        port = free_port()
        server = start_server(port, folder)
        chrome = Chrome(f"--host-resolver-rules=MAP *.test 127.0.0.1:{site.server_port}")
        try:
            app = App(chrome, f"http://127.0.0.1:{port}")
            steps = [
                ("logic", lambda: test_logic(chrome, site.server_port)),
                ("settings", lambda: test_settings(app)),
                ("blocking", lambda: test_blocking(app)),
                ("breaks", lambda: test_breaks(app)),
                ("survives shutdown", lambda: test_survives_shutdown(app)),
                ("finish and report", lambda: test_finish_and_report(app)),
                ("friends", lambda: test_friends(app)),
                ("wrong room", lambda: test_wrong_room(app)),
                ("server down", lambda: test_server_down(app, server)),
            ]
            for name, step in steps:  # in order: later steps build on earlier ones
                step()
                print(f"ok   {name}", flush=True)
            assert not chrome.problems, chrome.problems
            print("ok   no errors on any page")
        finally:
            chrome.close()
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
