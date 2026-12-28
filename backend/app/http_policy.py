"""Reject nonlocal browser writes and bound request payloads before parsing."""
import re

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .config import MAX_STATE, MAX_UPLOAD, PUBLIC_ORIGIN

LOCAL_ORIGIN = re.compile(r"https?://(?:localhost|127\.0\.0\.1)(?::\d{1,5})?")


def problem(status: int, message: str, **details) -> JSONResponse:
    return JSONResponse({"message": message, **details}, status_code=status)


class RequestPolicy:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def protected_send(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                if scope["path"].startswith("/api/"):
                    headers["Cache-Control"] = "no-store"
            await send(message)

        if scope["method"] not in {"POST", "PUT", "PATCH", "DELETE"}:
            await self.app(scope, receive, protected_send)
            return

        headers = Headers(scope=scope)
        origin = headers.get("origin")
        if (PUBLIC_ORIGIN and origin != PUBLIC_ORIGIN) or (not PUBLIC_ORIGIN and origin and not LOCAL_ORIGIN.fullmatch(origin)):
            await problem(403, "Open Facade Studio at its configured address before making changes.")(scope, receive, protected_send)
            return

        # The upload route streams and bounds binary data itself.
        upload = scope["path"].endswith("/image")
        limit = MAX_UPLOAD if upload else MAX_STATE
        length = headers.get("content-length")
        if length is not None:
            if not length.isdecimal():
                await problem(400, "Invalid request length.")(scope, receive, protected_send)
                return
            if len(length.lstrip("0")) > 12 or int(length.lstrip("0") or "0") > limit:
                message = f"Choose a photo under {MAX_UPLOAD / 1024**2:g} MB." if upload else "The request exceeds the allowed size."
                await problem(413, message)(scope, receive, protected_send)
                return
        if upload:
            await self.app(scope, receive, protected_send)
            return

        buffered = bytearray()
        while True:
            part = await receive()
            if part["type"] == "http.disconnect":
                return
            body = part.get("body", b"")
            if len(buffered) + len(body) > limit:
                await problem(413, "The request exceeds the allowed size.")(scope, receive, protected_send)
                return
            buffered.extend(body)
            if not part.get("more_body"):
                break

        first = True

        async def replay():
            nonlocal first
            if first:
                first = False
                return {"type": "http.request", "body": bytes(buffered), "more_body": False}
            return await receive()

        await self.app(scope, replay, protected_send)
