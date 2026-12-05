#!/usr/bin/env python3
# idb-scan.py — reads what VoiceOver can reach inside web content (WKWebView, Capacitor, Cordova, React Native web
# views) on the iOS Simulator. `idb ui describe-all` stops at the web view; hit-testing points reaches into it.
# Scans the screen on a grid through one idb client (fast), skipping points inside elements already found.
#   python3 idb-scan.py <udid> <width> <height> [step]   → JSON list of elements (idb's describe-point shape)
import asyncio, json, logging, sys
from idb.grpc.management import ClientManager as GrpcClientManager


async def main(udid, w, h, step):
    found, seen = [], set()

    def inside(x, y):
        for e in found:
            f = e.get("frame") or {}
            if f.get("width", 0) < w * 0.9 and f.get("x", 0) <= x <= f.get("x", 0) + f.get("width", 0) and f.get("y", 0) <= y <= f.get("y", 0) + f.get("height", 0):
                return True
        return False

    async with GrpcClientManager(logger=logging.getLogger("idb")).from_udid(udid=udid) as client:
        async def at(x, y):
            try:
                return json.loads((await client.accessibility_info(point=(x, y), nested=False)).json)
            except Exception:
                return None

        xs = list(range(step // 2, int(w), step))
        for y in range(step // 2, int(h), max(8, step * 2 // 3)):
            pts = [(x, y) for x in xs if not inside(x, y)]
            for e in await asyncio.gather(*(at(x, y) for x, y in pts)):
                if not e or e.get("type") in (None, "Application", "Window"):
                    continue
                f = e.get("frame") or {}
                key = (e.get("AXLabel"), e.get("type"), round(f.get("x", 0)), round(f.get("y", 0)), round(f.get("width", 0)))
                if key in seen:
                    continue
                seen.add(key)
                found.append(e)

        # A web view reports a link's or button's frame as its text, not the box people tap (an icon above the word,
        # padding around it). For small controls, hit-test around the frame: points that still land on the same
        # control are part of its real target. The result is `hitFrame`, what a finger actually reaches.
        def actionable(e):
            t = e.get("traits") or []
            return "Button" in t or "Link" in t or e.get("type") in ("Button", "Link")
        async def grow(e):
            f = e["frame"]; x0, y0, x1, y1 = f["x"], f["y"], f["x"] + f["width"], f["y"] + f["height"]
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            probes = [(cx, y0 - d) for d in (6, 12, 18, 24)] + [(cx, y1 + d) for d in (6, 12, 18, 24)] + [(x0 - d, cy) for d in (6, 12, 18)] + [(x1 + d, cy) for d in (6, 12, 18)]
            probes = [(px, py) for px, py in probes if 0 <= px < w and 0 <= py < h]
            hits = await asyncio.gather(*(at(round(px), round(py)) for px, py in probes))
            for (px, py), r in zip(probes, hits):
                if r and r.get("AXLabel") == e.get("AXLabel") and r.get("type") == e.get("type"):
                    x0, y0, x1, y1 = min(x0, px), min(y0, py), max(x1, px), max(y1, py)
            if (x1 - x0, y1 - y0) != (f["width"], f["height"]):
                e["hitFrame"] = {"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0}
        small = [e for e in found if actionable(e) and min((e.get("frame") or {}).get("width", 0), (e.get("frame") or {}).get("height", 0)) < 44]
        await asyncio.gather(*(grow(e) for e in small))
    print(json.dumps(found))


if __name__ == "__main__":
    a = sys.argv
    asyncio.run(main(a[1], float(a[2]), float(a[3]), int(a[4]) if len(a) > 4 else 20))
