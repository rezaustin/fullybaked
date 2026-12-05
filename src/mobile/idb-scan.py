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
    print(json.dumps(found))


if __name__ == "__main__":
    a = sys.argv
    asyncio.run(main(a[1], float(a[2]), float(a[3]), int(a[4]) if len(a) > 4 else 20))
