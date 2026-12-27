"""Local Playwright Chromium controller for autonomous browser verification."""

from __future__ import annotations

import base64
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class BrowserAgent:
    """Controls a local headless/headed Chromium instance via Playwright."""

    def __init__(self, workspace_root: str | Path) -> None:
        self.root = Path(workspace_root).resolve()
        self.screenshots_dir = self.root / ".zerogravity" / "screenshots"
        self._playwright = None
        self._browser = None
        self._page = None
        self.console_logs: list[dict[str, str]] = []
        self.network_errors: list[dict[str, str]] = []
        self.current_url: str = ""

    async def ensure_page(self) -> Any:
        if self._page is not None:
            return self._page
        try:
            from playwright.async_api import async_playwright
        except ImportError as exc:
            raise RuntimeError(
                "Playwright is not installed. Run scripts/setup.sh or `pip install playwright && playwright install chromium`."
            ) from exc

        self._playwright = await async_playwright().start()
        self._browser = await self._playwright.chromium.launch(headless=True)
        context = await self._browser.new_context(viewport={"width": 1280, "height": 800})
        page = await context.new_page()

        page.on(
            "console",
            lambda msg: self.console_logs.append(
                {"type": msg.type, "text": msg.text}
            ),
        )
        page.on(
            "pageerror",
            lambda err: self.console_logs.append(
                {"type": "pageerror", "text": str(err)}
            ),
        )
        page.on(
            "requestfailed",
            lambda req: self.network_errors.append(
                {"url": req.url, "failure": req.failure or "failed"}
            ),
        )

        self._page = page
        return page

    async def navigate(self, url: str) -> dict[str, Any]:
        page = await self.ensure_page()
        self.console_logs.clear()
        self.network_errors.clear()
        resp = await page.goto(url, wait_until="networkidle", timeout=20000)
        self.current_url = page.url
        title = await page.title()
        screenshot = await self.screenshot("navigate")
        return {
            "url": self.current_url,
            "status": resp.status if resp else None,
            "title": title,
            "screenshot": screenshot,
            "console_logs": self.console_logs[-20:],
            "network_errors": self.network_errors[-20:],
        }

    async def click(self, selector: str) -> dict[str, Any]:
        page = await self.ensure_page()
        await page.click(selector, timeout=10000)
        self.current_url = page.url
        screenshot = await self.screenshot("click")
        return {"clicked": selector, "url": self.current_url, "screenshot": screenshot}

    async def fill(self, selector: str, value: str) -> dict[str, Any]:
        page = await self.ensure_page()
        await page.fill(selector, value, timeout=10000)
        screenshot = await self.screenshot("fill")
        return {"filled": selector, "screenshot": screenshot}

    async def evaluate(self, expression: str) -> dict[str, Any]:
        page = await self.ensure_page()
        result = await page.evaluate(expression)
        return {"result": result}

    async def inspect_dom(self) -> dict[str, Any]:
        page = await self.ensure_page()
        snapshot = await page.evaluate(
            """() => ({
                title: document.title,
                url: window.location.href,
                headings: Array.from(document.querySelectorAll('h1,h2,h3')).map(e => e.innerText.trim()).slice(0, 20),
                buttons: Array.from(document.querySelectorAll('button,a')).map(e => ({
                    tag: e.tagName,
                    text: (e.innerText || '').trim().slice(0, 60),
                    id: e.id || null
                })).slice(0, 30),
                bodyText: (document.body?.innerText || '').slice(0, 2000)
            })"""
        )
        return {
            "dom": snapshot,
            "console_logs": self.console_logs[-20:],
            "network_errors": self.network_errors[-20:],
        }

    async def screenshot(self, label: str = "verify") -> dict[str, Any]:
        page = await self.ensure_page()
        self.screenshots_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        filename = f"{stamp}_{label}.png"
        out_path = self.screenshots_dir / filename
        raw_bytes = await page.screenshot(path=str(out_path), full_page=True)
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        return {
            "path": str(out_path.relative_to(self.root)),
            "base64": b64,
        }

    async def close(self) -> None:
        if self._browser is not None:
            await self._browser.close()
            self._browser = None
            self._page = None
        if self._playwright is not None:
            await self._playwright.stop()
            self._playwright = None
