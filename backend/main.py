"""Minimal Route53 clone backend: FastAPI + SQLite.

Run:  uvicorn main:app --reload --port 8000
Demo login: admin / admin123
"""
import secrets
import sqlite3
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

DB_PATH = "route53.db"
RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA", "SOA"]

app = FastAPI(title="Route53 Clone API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------- database ----------
def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
    finally:
        conn.close()


@app.on_event("startup")
def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS hosted_zones (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            type TEXT NOT NULL DEFAULT 'Public',
            comment TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            zone_id INTEGER NOT NULL REFERENCES hosted_zones(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            type TEXT NOT NULL,
            value TEXT NOT NULL,
            ttl INTEGER NOT NULL DEFAULT 300,
            routing_policy TEXT NOT NULL DEFAULT 'Simple',
            created_at TEXT NOT NULL,
            UNIQUE (zone_id, name, type)
        );
        """
    )
    conn.execute(
        "INSERT OR IGNORE INTO users (username, password) VALUES (?, ?)",
        ("admin", "admin123"),
    )
    conn.commit()
    conn.close()


# ---------- auth (mocked) ----------
class LoginIn(BaseModel):
    username: str
    password: str


def current_user(
    authorization: Optional[str] = Header(None), db: sqlite3.Connection = Depends(get_db)
) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Not authenticated")
    token = authorization.split(" ", 1)[1]
    row = db.execute("SELECT username FROM sessions WHERE token = ?", (token,)).fetchone()
    if not row:
        raise HTTPException(401, "Invalid or expired session")
    return row["username"]


@app.post("/api/auth/login")
def login(body: LoginIn, db: sqlite3.Connection = Depends(get_db)):
    user = db.execute(
        "SELECT * FROM users WHERE username = ? AND password = ?",
        (body.username, body.password),
    ).fetchone()
    if not user:
        raise HTTPException(401, "Incorrect username or password")
    token = secrets.token_hex(24)
    db.execute(
        "INSERT INTO sessions (token, username, created_at) VALUES (?, ?, ?)",
        (token, user["username"], now()),
    )
    db.commit()
    return {"token": token, "username": user["username"]}


@app.post("/api/auth/logout")
def logout(
    authorization: Optional[str] = Header(None),
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    token = authorization.split(" ", 1)[1]
    db.execute("DELETE FROM sessions WHERE token = ?", (token,))
    db.commit()
    return {"ok": True}


@app.get("/api/auth/me")
def me(user: str = Depends(current_user)):
    return {"username": user}


# ---------- hosted zones ----------
class ZoneIn(BaseModel):
    name: str
    type: str = "Public"
    comment: str = ""


class ZoneUpdate(BaseModel):
    comment: str = ""


def clean_zone_name(name: str) -> str:
    name = name.strip().lower().rstrip(".")
    if not name or "." not in name or " " in name:
        raise HTTPException(422, "Invalid domain name")
    return name


def zone_or_404(db: sqlite3.Connection, zone_id: int) -> sqlite3.Row:
    zone = db.execute("SELECT * FROM hosted_zones WHERE id = ?", (zone_id,)).fetchone()
    if not zone:
        raise HTTPException(404, "Hosted zone not found")
    return zone


ZONE_SELECT = """
    SELECT z.*, (SELECT COUNT(*) FROM records r WHERE r.zone_id = z.id) AS record_count
    FROM hosted_zones z
"""


@app.get("/api/zones")
def list_zones(
    search: str = "",
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    rows = db.execute(
        ZONE_SELECT + " WHERE z.name LIKE ? ORDER BY z.name", (f"%{search.strip()}%",)
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/zones", status_code=201)
def create_zone(
    body: ZoneIn, db: sqlite3.Connection = Depends(get_db), _: str = Depends(current_user)
):
    name = clean_zone_name(body.name)
    if body.type not in ("Public", "Private"):
        raise HTTPException(422, "Type must be Public or Private")
    try:
        cur = db.execute(
            "INSERT INTO hosted_zones (name, type, comment, created_at) VALUES (?, ?, ?, ?)",
            (name, body.type, body.comment, now()),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(409, "A hosted zone with this name already exists")
    zone_id = cur.lastrowid
    # Like real Route53, every new zone gets default NS and SOA records.
    defaults = [
        ("NS", "ns-1.awsdns-01.org.\nns-2.awsdns-02.co.uk.\nns-3.awsdns-03.com.\nns-4.awsdns-04.net.", 172800),
        ("SOA", "ns-1.awsdns-01.org. awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400", 900),
    ]
    for rtype, value, ttl in defaults:
        db.execute(
            "INSERT INTO records (zone_id, name, type, value, ttl, created_at) VALUES (?,?,?,?,?,?)",
            (zone_id, name, rtype, value, ttl, now()),
        )
    db.commit()
    return dict(db.execute(ZONE_SELECT + " WHERE z.id = ?", (zone_id,)).fetchone())


@app.get("/api/zones/{zone_id}")
def get_zone(
    zone_id: int, db: sqlite3.Connection = Depends(get_db), _: str = Depends(current_user)
):
    zone_or_404(db, zone_id)
    return dict(db.execute(ZONE_SELECT + " WHERE z.id = ?", (zone_id,)).fetchone())


@app.put("/api/zones/{zone_id}")
def update_zone(
    zone_id: int,
    body: ZoneUpdate,
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    zone_or_404(db, zone_id)
    db.execute("UPDATE hosted_zones SET comment = ? WHERE id = ?", (body.comment, zone_id))
    db.commit()
    return dict(db.execute(ZONE_SELECT + " WHERE z.id = ?", (zone_id,)).fetchone())


@app.delete("/api/zones/{zone_id}")
def delete_zone(
    zone_id: int, db: sqlite3.Connection = Depends(get_db), _: str = Depends(current_user)
):
    zone_or_404(db, zone_id)
    db.execute("DELETE FROM hosted_zones WHERE id = ?", (zone_id,))
    db.commit()
    return {"ok": True}


# ---------- records ----------
class RecordIn(BaseModel):
    name: str = ""  # subdomain prefix; empty means the zone apex
    type: str
    value: str
    ttl: int = 300
    routing_policy: str = "Simple"


def full_record_name(zone_name: str, name: str) -> str:
    name = name.strip().lower().rstrip(".")
    if not name or name == zone_name:
        return zone_name
    if name.endswith("." + zone_name):
        return name
    return f"{name}.{zone_name}"


def validate_record(body: RecordIn):
    if body.type not in RECORD_TYPES:
        raise HTTPException(422, f"Type must be one of {', '.join(RECORD_TYPES)}")
    if not body.value.strip():
        raise HTTPException(422, "Value is required")
    if body.ttl < 0 or body.ttl > 2147483647:
        raise HTTPException(422, "TTL must be between 0 and 2147483647")


@app.get("/api/zones/{zone_id}/records")
def list_records(
    zone_id: int,
    search: str = "",
    type: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    zone_or_404(db, zone_id)
    where = "zone_id = ? AND (name LIKE ? OR value LIKE ?)"
    params: list = [zone_id, f"%{search.strip()}%", f"%{search.strip()}%"]
    if type:
        where += " AND type = ?"
        params.append(type)
    total = db.execute(f"SELECT COUNT(*) FROM records WHERE {where}", params).fetchone()[0]
    rows = db.execute(
        f"SELECT * FROM records WHERE {where} ORDER BY name, type LIMIT ? OFFSET ?",
        params + [page_size, (page - 1) * page_size],
    ).fetchall()
    return {"items": [dict(r) for r in rows], "total": total, "page": page, "page_size": page_size}


@app.post("/api/zones/{zone_id}/records", status_code=201)
def create_record(
    zone_id: int,
    body: RecordIn,
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    zone = zone_or_404(db, zone_id)
    validate_record(body)
    try:
        cur = db.execute(
            "INSERT INTO records (zone_id, name, type, value, ttl, routing_policy, created_at)"
            " VALUES (?,?,?,?,?,?,?)",
            (zone_id, full_record_name(zone["name"], body.name), body.type,
             body.value.strip(), body.ttl, body.routing_policy, now()),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(409, "A record with this name and type already exists")
    db.commit()
    return dict(db.execute("SELECT * FROM records WHERE id = ?", (cur.lastrowid,)).fetchone())


@app.put("/api/zones/{zone_id}/records/{record_id}")
def update_record(
    zone_id: int,
    record_id: int,
    body: RecordIn,
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    zone = zone_or_404(db, zone_id)
    validate_record(body)
    if not db.execute(
        "SELECT 1 FROM records WHERE id = ? AND zone_id = ?", (record_id, zone_id)
    ).fetchone():
        raise HTTPException(404, "Record not found")
    try:
        db.execute(
            "UPDATE records SET name=?, type=?, value=?, ttl=?, routing_policy=? WHERE id=?",
            (full_record_name(zone["name"], body.name), body.type, body.value.strip(),
             body.ttl, body.routing_policy, record_id),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(409, "A record with this name and type already exists")
    db.commit()
    return dict(db.execute("SELECT * FROM records WHERE id = ?", (record_id,)).fetchone())


@app.delete("/api/zones/{zone_id}/records/{record_id}")
def delete_record(
    zone_id: int,
    record_id: int,
    db: sqlite3.Connection = Depends(get_db),
    _: str = Depends(current_user),
):
    zone_or_404(db, zone_id)
    cur = db.execute("DELETE FROM records WHERE id = ? AND zone_id = ?", (record_id, zone_id))
    if cur.rowcount == 0:
        raise HTTPException(404, "Record not found")
    db.commit()
    return {"ok": True}
