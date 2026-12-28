"""SQLite persistence with atomic revisions and immutable uploaded originals."""
import json
import sqlite3
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from uuid import uuid4

from .config import DATA
from .schemas import ProjectUpdate

workspace_directory: ContextVar[Path | None] = ContextVar("workspace_directory", default=None)


class MissingProject(Exception):
    pass


class EditConflict(Exception):
    pass


class Store:
    def __init__(self, directory: Path = DATA):
        self.directory = directory
    @property
    def path(self) -> Path:
        return (workspace_directory.get() or self.directory) / "facade.sqlite3"

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS images (
                    id TEXT PRIMARY KEY,
                    original BLOB NOT NULL,
                    processed BLOB NOT NULL,
                    metadata TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    image_id TEXT REFERENCES images(id),
                    variant_of TEXT REFERENCES projects(id),
                    revision INTEGER NOT NULL DEFAULT 0,
                    design TEXT NOT NULL DEFAULT '{"regions":[],"reference":null}',
                    snapshots TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
                    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
                );
                CREATE INDEX IF NOT EXISTS project_recent ON projects(updated_at DESC, id);
                CREATE INDEX IF NOT EXISTS project_variant ON projects(variant_of, updated_at DESC);
                CREATE TABLE IF NOT EXISTS outputs (
                    project_id TEXT PRIMARY KEY REFERENCES projects(id),
                    revision INTEGER NOT NULL,
                    preview BLOB NOT NULL,
                    owners BLOB NOT NULL
                );
            """)

    def store_media(self, value: bytes) -> bytes | str:
        return value

    def load_media(self, value) -> bytes:
        return value

    def select(self, db, project_id: str) -> dict:
        row = db.execute("""
            SELECT p.*, i.metadata, o.revision AS preview_revision
            FROM projects p LEFT JOIN images i ON i.id = p.image_id
            LEFT JOIN outputs o ON o.project_id = p.id AND o.revision = p.revision
            WHERE p.id = ?
        """, (project_id,)).fetchone()
        if row is None:
            raise MissingProject
        project = dict(row)
        project.update(json.loads(project.pop("design")))
        project["snapshots"] = json.loads(project["snapshots"])
        project["image"] = json.loads(project.pop("metadata")) if project["image_id"] else None
        return project

    def get(self, project_id: str) -> dict:
        with self.connect() as db:
            return self.select(db, project_id)

    def listing(self) -> list[dict]:
        with self.connect() as db:
            return [dict(row) for row in db.execute("""
                SELECT id, name, image_id IS NOT NULL AS has_image, variant_of, created_at, updated_at
                FROM projects ORDER BY updated_at DESC, id
            """)]

    def create(self, name: str) -> dict:
        key = str(uuid4())
        with self.connect() as db:
            db.execute("INSERT INTO projects (id, name) VALUES (?, ?)", (key, name))
            return self.select(db, key)

    def duplicate(self, project_id: str, name: str) -> dict:
        key = str(uuid4())
        with self.connect() as db:
            copied = db.execute("""
                INSERT INTO projects (id, name, image_id, variant_of, design, snapshots)
                SELECT ?, ?, image_id, COALESCE(variant_of, id), design, snapshots FROM projects WHERE id = ?
            """, (key, name, project_id))
            if not copied.rowcount:
                raise MissingProject
            db.execute("""
                INSERT INTO outputs (project_id, revision, preview, owners)
                SELECT ?, 0, o.preview, o.owners FROM outputs o
                JOIN projects p ON o.project_id = p.id AND o.revision = p.revision WHERE p.id = ?
            """, (key, project_id))
            return self.select(db, key)

    def change(self, db, project_id: str, revision: int, values: dict, retain_preview: bool = False):
        # Column names come only from internal call sites. Values are always bound.
        assignments = ", ".join(f"{key} = ?" for key in values)
        changed = db.execute(f"""
            UPDATE projects SET {assignments}, revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND revision = ?
        """, (*values.values(), project_id, revision))
        if not changed.rowcount:
            self.select(db, project_id)
            raise EditConflict
        if retain_preview:
            db.execute("UPDATE outputs SET revision = ? WHERE project_id = ? AND revision = ?",
                       (revision + 1, project_id, revision))
        else:
            db.execute("DELETE FROM outputs WHERE project_id = ?", (project_id,))

    def update(self, project_id: str, state: ProjectUpdate, snapshots: dict, retain_preview: bool) -> dict:
        with self.connect() as db:
            self.change(db, project_id, state.revision, {
                "name": state.name, "design": state.model_dump_json(exclude={"name", "revision"}),
                "snapshots": json.dumps(snapshots),
            }, retain_preview)
            return self.select(db, project_id)

    def image(self, image_id: str, original: bool = False) -> bytes:
        column = "original" if original else "processed"
        with self.connect() as db:
            row = db.execute(f"SELECT {column} AS media FROM images WHERE id = ?", (image_id,)).fetchone()
        return self.load_media(row["media"])

    def replace_image(self, project_id: str, revision: int, raw: bytes, processed: bytes, metadata: dict) -> dict:
        image_id = str(uuid4())
        original, prepared = self.store_media(raw), self.store_media(processed)
        with self.connect() as db:
            db.execute("INSERT INTO images (id, original, processed, metadata) VALUES (?, ?, ?, ?)",
                       (image_id, original, prepared, json.dumps(metadata)))
            self.change(db, project_id, revision, {
                "image_id": image_id, "design": '{"regions":[],"reference":null}', "snapshots": "{}",
            })
            return self.select(db, project_id)

    def output(self, project_id: str, revision: int, column: str = "preview") -> bytes | None:
        if column not in {"preview", "owners"}:
            raise ValueError("Invalid output type.")
        with self.connect() as db:
            row = db.execute(f"SELECT {column} AS media FROM outputs WHERE project_id = ? AND revision = ?",
                             (project_id, revision)).fetchone()
        return self.load_media(row["media"]) if row else None

    def save_output(self, project_id: str, revision: int, image: bytes, owners: bytes):
        preview, mask = self.store_media(image), self.store_media(owners)
        with self.connect() as db:
            self.lock_project(db, project_id, revision)
            result = db.execute("""
                INSERT INTO outputs (project_id, revision, preview, owners)
                SELECT id, revision, ?, ? FROM projects WHERE id = ? AND revision = ?
                ON CONFLICT(project_id) DO UPDATE SET revision = excluded.revision,
                preview = excluded.preview, owners = excluded.owners
            """, (preview, mask, project_id, revision))
            if not result.rowcount:
                raise EditConflict

    def lock_project(self, db, project_id: str, revision: int):
        # SQLite serializes writes for the upsert statement.
        pass
