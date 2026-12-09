"""
haquangtoan.cc - Lightweight Photo Upload & Gallery Server (Python 3.14 stdlib)
"""

from __future__ import annotations

import datetime as dt
import json
import mimetypes
import os
import re
import sqlite3
import uuid
from email.parser import BytesParser
from email.policy import default as email_default_policy
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
DATA_ROOT = Path(os.environ.get("DATA_ROOT", str(BASE_DIR)))
STATIC_DIR = BASE_DIR / "static"
UPLOAD_DIR = DATA_ROOT / "uploads"
DATA_DIR = DATA_ROOT / "data"
DB_PATH = DATA_DIR / "gallery.db"

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB per request
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
ALLOWED_MIME_PREFIXES = ("image/",)


def init_storage() -> None:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS images (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                original_name TEXT NOT NULL,
                title TEXT NOT NULL,
                tag TEXT NOT NULL DEFAULT '',
                mime_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def safe_filename(original: str) -> tuple[str, str]:
    name = Path(original).name
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        ext = ".jpg"
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(name).stem).strip("-")[:40] or "image"
    unique = uuid.uuid4().hex[:10]
    return f"{stem}-{unique}{ext}", ext


def parse_multipart(content_type: str, body: bytes) -> tuple[dict[str, str], list[dict]]:
    """Parse multipart/form-data using Python stdlib email parser."""
    header_bytes = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8")
    msg = BytesParser(policy=email_default_policy).parsebytes(header_bytes + body)

    fields: dict[str, str] = {}
    files: list[dict] = []

    if not msg.is_multipart():
        return fields, files

    for part in msg.iter_parts():
        disposition = part.get("Content-Disposition", "")
        if "form-data" not in disposition:
            continue
        name = part.get_param("name", header="content-disposition")
        filename = part.get_filename()
        payload = part.get_payload(decode=True) or b""
        if filename:
            files.append(
                {
                    "field": name or "file",
                    "filename": filename,
                    "content_type": part.get_content_type() or "application/octet-stream",
                    "data": payload,
                }
            )
        elif name:
            fields[name] = payload.decode("utf-8", errors="replace").strip()

    return fields, files


class GalleryHandler(BaseHTTPRequestHandler):
    server_version = "HaQuangToanCC/1.0"

    def log_message(self, format: str, *args) -> None:
        # Clean concise logging
        print(f"[{self.log_date_time_string()}] {self.address_string()} - {format % args}")

    def send_json(self, status: int, data: dict | list) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def send_file(self, path: Path, cache_control: str = "public, max-age=3600") -> None:
        if not path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return
        mime, _ = mimetypes.guess_type(str(path))
        if not mime:
            mime = "application/octet-stream"
        data = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/health":
            self.send_json(HTTPStatus.OK, {"status": "ok", "site": "haquangtoan.cc"})
            return

        if path == "/api/images":
            qs = parse_qs(parsed.query)
            q = (qs.get("q", [""])[0]).strip().lower()
            tag = (qs.get("tag", [""])[0]).strip().lower()

            with get_db() as conn:
                rows = conn.execute(
                    "SELECT * FROM images ORDER BY created_at DESC"
                ).fetchall()

            items = []
            for r in rows:
                item = dict(r)
                if q and q not in item["title"].lower() and q not in item["original_name"].lower() and q not in item["tag"].lower():
                    continue
                if tag and item["tag"].lower() != tag:
                    continue
                item["url"] = f"/uploads/{item['filename']}"
                items.append(item)

            self.send_json(HTTPStatus.OK, {"images": items, "total": len(items)})
            return

        if path.startswith("/uploads/"):
            rel = path[len("/uploads/"):]
            # Prevent path traversal
            if "/" in rel or "\\" in rel or ".." in rel or not rel:
                self.send_error(HTTPStatus.BAD_REQUEST, "Invalid filename")
                return
            self.send_file(UPLOAD_DIR / rel, cache_control="public, max-age=86400")
            return

        if path == "/" or path == "/index.html":
            self.send_file(STATIC_DIR / "index.html", cache_control="no-cache")
            return

        if path.startswith("/static/"):
            rel = path[len("/static/"):]
            if ".." in rel or "\\" in rel or not rel:
                self.send_error(HTTPStatus.BAD_REQUEST, "Invalid path")
                return
            self.send_file(STATIC_DIR / rel, cache_control="no-cache")
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Not found")

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/api/upload":
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return

        content_type = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in content_type:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Expected multipart/form-data"})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid Content-Length"})
            return

        if content_length <= 0 or content_length > MAX_UPLOAD_BYTES:
            self.send_json(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                {"error": f"Kích thước tải lên tối đa là {MAX_UPLOAD_BYTES // (1024 * 1024)} MB."},
            )
            return

        body = self.rfile.read(content_length)
        fields, files = parse_multipart(content_type, body)

        if not files:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Không tìm thấy file ảnh nào."})
            return

        custom_title = fields.get("title", "").strip()
        tag = fields.get("tag", "").strip()[:40]
        uploaded = []
        errors = []

        with get_db() as conn:
            for f in files:
                orig = f["filename"]
                ext = Path(orig).suffix.lower()
                mime = f["content_type"].lower()
                data = f["data"]

                if ext not in ALLOWED_EXTENSIONS and not mime.startswith(ALLOWED_MIME_PREFIXES):
                    errors.append(f"{orig}: định dạng không được hỗ trợ.")
                    continue
                if not data:
                    errors.append(f"{orig}: file rỗng.")
                    continue

                stored_name, final_ext = safe_filename(orig)
                if mime == "application/octet-stream":
                    guessed, _ = mimetypes.guess_type(stored_name)
                    mime = guessed or "image/jpeg"

                target = UPLOAD_DIR / stored_name
                target.write_bytes(data)

                image_id = uuid.uuid4().hex[:12]
                title = custom_title if (custom_title and len(files) == 1) else Path(orig).stem
                created_at = dt.datetime.now(dt.timezone.utc).isoformat()

                conn.execute(
                    """
                    INSERT INTO images (id, filename, original_name, title, tag, mime_type, size_bytes, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (image_id, stored_name, orig, title, tag, mime, len(data), created_at),
                )
                uploaded.append(
                    {
                        "id": image_id,
                        "filename": stored_name,
                        "original_name": orig,
                        "title": title,
                        "tag": tag,
                        "mime_type": mime,
                        "size_bytes": len(data),
                        "created_at": created_at,
                        "url": f"/uploads/{stored_name}",
                    }
                )
            conn.commit()

        if not uploaded:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "; ".join(errors) or "Tải lên thất bại."})
            return

        self.send_json(
            HTTPStatus.CREATED,
            {"uploaded": uploaded, "errors": errors, "count": len(uploaded)},
        )

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        prefix = "/api/images/"
        if not parsed.path.startswith(prefix):
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return

        image_id = parsed.path[len(prefix):].strip("/")
        if not image_id or "/" in image_id:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid image ID"})
            return

        with get_db() as conn:
            row = conn.execute("SELECT filename FROM images WHERE id = ?", (image_id,)).fetchone()
            if not row:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": "Không tìm thấy ảnh."})
                return
            filename = row["filename"]
            conn.execute("DELETE FROM images WHERE id = ?", (image_id,))
            conn.commit()

        file_path = UPLOAD_DIR / filename
        if file_path.is_file():
            file_path.unlink()

        self.send_json(HTTPStatus.OK, {"deleted": image_id})


def run(host: str = "0.0.0.0", port: int = 8080) -> None:
    init_storage()
    server = ThreadingHTTPServer((host, port), GalleryHandler)
    print(f"haquangtoan.cc server running at http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    run(port=port)
