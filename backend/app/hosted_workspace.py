"""Isolate anonymous hosted demo workspaces by a signed browser cookie."""
from asyncio import Semaphore
from functools import lru_cache
from hmac import compare_digest, digest
from secrets import token_hex
from threading import Lock
import re

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.requests import Request

from .database import Store, workspace_directory
from .http_policy import problem

COOKIE = "__Host-facade-workspace"


class HostedWorkspace:
    def __init__(self, app, store: Store, secret: bytes):
        self.app = app
        self.store = store
        self.secret = secret
        self.initialize_lock = Lock()
        self.image_slot = Semaphore(1)

    def signature(self, identifier: str) -> str:
        return digest(self.secret, identifier.encode("ascii"), "sha256").hex()

    @lru_cache(maxsize=256)
    def initialize(self, identifier: str):
        with self.initialize_lock:
            self.store.initialize()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]
        project_api = path == "/api/projects" or path.startswith("/api/projects/")
        home = path == "/" and scope["method"] == "GET"
        if not project_api and not home:
            return await self.app(scope, receive, send)

        value = Request(scope).cookies.get(COOKIE, "")
        identifier, _, signature = value.partition(".")
        if (not re.fullmatch(r"[a-f0-9]{48}", identifier) or not re.fullmatch(r"[a-f0-9]{64}", signature)
                or not compare_digest(self.signature(identifier), signature)):
            if not home:
                return await problem(403, "Open the application homepage to start a private demo workspace.")(scope, receive, send)
            identifier = token_hex(24)
            value = identifier + "." + self.signature(identifier)

            async def set_cookie(message):
                if message["type"] == "http.response.start":
                    headers = MutableHeaders(scope=message)
                    headers["Cache-Control"] = "no-store"
                    headers.append("Set-Cookie", f"{COOKIE}={value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800")
                await send(message)

            return await self.app(scope, receive, set_cookie)

        token = workspace_directory.set(self.store.directory / "workspaces" / identifier)
        try:
            if project_api:
                await run_in_threadpool(self.initialize, identifier)
            workload = path.endswith(("/image", "/preview", "/estimate", "/report")) or (
                "/mask" in path or "/agent/alternatives/" in path
            )
            if project_api and workload:
                async with self.image_slot:
                    await self.app(scope, receive, send)
            else:
                await self.app(scope, receive, send)
        finally:
            workspace_directory.reset(token)
