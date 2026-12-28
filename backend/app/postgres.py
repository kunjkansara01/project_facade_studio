"""Postgres metadata and private S3-compatible media for the hosted app."""
import os
from contextlib import closing, contextmanager
from urllib.parse import urlsplit
from uuid import uuid4

from .config import PUBLIC_ORIGIN
from .database import EditConflict, Store, workspace_directory

UTC_TIMESTAMP = """to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')"""
WORKSPACE = "current_setting('facade.workspace', true)"
SCHEMA = f"""
CREATE TABLE IF NOT EXISTS facade.images (
    workspace text NOT NULL DEFAULT {WORKSPACE}, id text NOT NULL,
    original text NOT NULL, processed text NOT NULL, metadata text NOT NULL,
    PRIMARY KEY (workspace, id)
);
CREATE TABLE IF NOT EXISTS facade.projects (
    workspace text NOT NULL DEFAULT {WORKSPACE}, id text PRIMARY KEY,
    name text NOT NULL, image_id text, variant_of text, revision integer NOT NULL DEFAULT 0,
    design text NOT NULL DEFAULT '{{"regions":[],"reference":null}}',
    snapshots text NOT NULL DEFAULT '{{}}',
    created_at text NOT NULL DEFAULT {UTC_TIMESTAMP},
    updated_at text NOT NULL DEFAULT {UTC_TIMESTAMP},
    UNIQUE (workspace, id),
    FOREIGN KEY (workspace, image_id) REFERENCES facade.images(workspace, id),
    FOREIGN KEY (workspace, variant_of) REFERENCES facade.projects(workspace, id)
);
CREATE INDEX IF NOT EXISTS facade_project_recent ON facade.projects(workspace, updated_at DESC, id);
CREATE TABLE IF NOT EXISTS facade.outputs (
    workspace text NOT NULL DEFAULT {WORKSPACE}, project_id text PRIMARY KEY,
    revision integer NOT NULL, preview text NOT NULL, owners text NOT NULL,
    FOREIGN KEY (workspace, project_id) REFERENCES facade.projects(workspace, id)
);
"""


class PostgresConnection:
    def __init__(self, db):
        self.db = db

    def execute(self, query, parameters=()):
        sql = query.replace("?", "%s").replace("strftime('%Y-%m-%dT%H:%M:%fZ','now')", UTC_TIMESTAMP)
        return self.db.execute(sql, parameters)


class PostgresStore(Store):
    def __init__(self, url, client, bucket):
        super().__init__()
        self.url = url
        self.client = client
        self.bucket = bucket

    @classmethod
    def from_environment(cls):
        import boto3
        from botocore.config import Config

        if not PUBLIC_ORIGIN:
            raise ValueError("Postgres mode requires hosted HTTPS settings.")
        endpoint = os.environ["FACADE_S3_ENDPOINT"]
        if urlsplit(endpoint).scheme != "https":
            raise ValueError("The storage endpoint must use HTTPS.")
        client = boto3.client(
            "s3", endpoint_url=endpoint, region_name=os.environ["FACADE_S3_REGION"],
            aws_access_key_id=os.environ["FACADE_S3_ACCESS_KEY"],
            aws_secret_access_key=os.environ["FACADE_S3_SECRET_KEY"],
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                          request_checksum_calculation="when_required",
                          response_checksum_validation="when_required",
                          connect_timeout=10, read_timeout=30),
        )
        return cls(os.environ["FACADE_DATABASE_URL"], client, os.environ["FACADE_S3_BUCKET"])

    def open_database(self):
        import certifi
        import psycopg
        from psycopg.rows import dict_row

        return psycopg.connect(self.url, sslmode="verify-full", sslrootcert=certifi.where(),
                               connect_timeout=10, prepare_threshold=None, row_factory=dict_row)

    def initialize(self):
        if workspace_directory.get() is not None:
            return
        with self.open_database() as db:
            db.execute("SELECT pg_advisory_xact_lock(348313453)")
            db.execute("""
                DO $$
                BEGIN
                    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'facade_runtime') THEN
                        CREATE ROLE facade_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
                    END IF;
                    EXECUTE format('GRANT facade_runtime TO %I', current_user);
                END $$;
            """)
            db.execute("CREATE SCHEMA IF NOT EXISTS facade")
            db.execute(SCHEMA)
            db.execute("GRANT USAGE ON SCHEMA facade TO facade_runtime")
            for table in ("images", "projects", "outputs"):
                db.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON facade.{table} TO facade_runtime")
                db.execute(f"ALTER TABLE facade.{table} ENABLE ROW LEVEL SECURITY")
                db.execute(f"ALTER TABLE facade.{table} FORCE ROW LEVEL SECURITY")
                db.execute(f"DROP POLICY IF EXISTS private_workspace ON facade.{table}")
                db.execute(f"CREATE POLICY private_workspace ON facade.{table} USING (workspace = {WORKSPACE})")
            self.use_runtime_role(db)

    @staticmethod
    def use_runtime_role(db):
        db.execute("SET LOCAL ROLE facade_runtime")
        allowed = db.execute("SELECT NOT (rolsuper OR rolbypassrls) AS isolated FROM pg_roles WHERE rolname = current_user").fetchone()
        if not allowed or not allowed["isolated"]:
            raise RuntimeError("The Facade Studio runtime role must enforce row security.")

    @contextmanager
    def connect(self):
        path = workspace_directory.get()
        if path is None:
            raise RuntimeError("Postgres access requires a verified workspace.")
        with self.open_database() as db:
            db.execute("SET LOCAL ROLE facade_runtime")
            db.execute("SET LOCAL search_path TO facade, pg_catalog")
            db.execute("SELECT set_config('facade.workspace', %s, true)", (path.name,))
            yield PostgresConnection(db)

    def select(self, db, project_id):
        project = super().select(db, project_id)
        project.pop("workspace", None)
        return project

    def lock_project(self, db, project_id, revision):
        if not db.execute("SELECT 1 FROM projects WHERE id = ? AND revision = ? FOR UPDATE",
                          (project_id, revision)).fetchone():
            raise EditConflict

    def store_media(self, value):
        key = f"{workspace_directory.get().name}/{uuid4().hex}"
        self.client.put_object(Bucket=self.bucket, Key=key, Body=value)
        return key

    def load_media(self, value):
        with closing(self.client.get_object(Bucket=self.bucket, Key=value)["Body"]) as body:
            return body.read()
