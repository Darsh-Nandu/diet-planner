"""The finished page and the backend on one address. Build the page first, then from the project folder:

    uv run uvicorn web.serve:site --port 8000

The page is at / and the backend answers under /api, exactly as `app.main` defines it.
"""
from contextlib import asynccontextmanager
from pathlib import Path

from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from app.main import app as backend

DIST = Path(__file__).parent / "dist"
if not (DIST / "index.html").exists():
    raise SystemExit("There is no built page yet. Run `npm --prefix web run build` first.")

# Everything comes from this address. Pictures are drawn in the page, so they arrive as data.
POLICY = "; ".join(["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
                    "connect-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"])
HEADERS = {"Content-Security-Policy": POLICY, "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
           "Permissions-Policy": "camera=(), microphone=(), geolocation=()"}


class Page(StaticFiles):
    async def get_response(self, path, scope):
        r = await super().get_response(path, scope)
        # Files in assets/ have a new name whenever they change. Everything else is checked on each visit.
        r.headers.update(HEADERS | {"Cache-Control": "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"})
        return r


async def closed(_):
    return JSONResponse({"error": {"code": "not_found", "message": "Not found."}}, 404)


@asynccontextmanager
async def lifespan(_):
    async with backend.router.lifespan_context(backend):  # a mounted app does not start by itself
        yield


site = Starlette(lifespan=lifespan, routes=[*(Route(f"/api/{p}", closed) for p in ("docs", "redoc", "openapi.json")), Mount("/api", backend), Mount("/", Page(directory=DIST, html=True))])
