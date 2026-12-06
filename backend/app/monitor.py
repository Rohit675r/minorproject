"""Local industrial monitoring API. Each sample represents one measured interval."""
import csv
import io
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from datetime import datetime, timezone
from math import sqrt

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/v1")
DB = Path(os.environ.get("SMARTENERGY_DB", Path(__file__).resolve().parents[1] / "smartenergy.db"))


@contextmanager
def database():
    conn = sqlite3.connect(DB, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            conn.execute("PRAGMA foreign_keys=ON")
            yield conn
    finally:
        conn.close()


def initialize():
    with database() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS machines (
            code TEXT PRIMARY KEY, name TEXT NOT NULL, limit_kw REAL NOT NULL, tariff REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS readings (
            id INTEGER PRIMARY KEY, code TEXT NOT NULL REFERENCES machines(code), recorded TEXT NOT NULL,
            voltage REAL NOT NULL, current REAL NOT NULL, pf REAL NOT NULL, seconds REAL NOT NULL,
            kw REAL NOT NULL, kwh REAL NOT NULL, cost REAL NOT NULL, limit_kw REAL NOT NULL, alert INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS machine_history ON readings(code, id);
        """)
        db.execute("INSERT OR IGNORE INTO machines VALUES ('MCH-001','Workshop motor',5.5,8)")


class Settings(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    limit_kw: float = Field(gt=0, le=100000)
    tariff: float = Field(ge=0, le=10000)


class Machine(Settings):
    code: str = Field(pattern=r"^[A-Z0-9][A-Z0-9-]{0,29}$")


class Sample(BaseModel):
    voltage: float = Field(gt=0, le=50000)
    current: float = Field(ge=0, le=10000)
    pf: float = Field(gt=0, le=1)
    seconds: float = Field(gt=0, le=3600)


def machine(db, code):
    row = db.execute("SELECT * FROM machines WHERE code=?", (code,)).fetchone()
    if row is None:
        raise HTTPException(404, "Unknown machine")
    return row


@router.get("/machines")
def machines():
    with database() as db:
        return [dict(r) for r in db.execute("SELECT * FROM machines ORDER BY code")]


@router.post("/machines", status_code=201)
def create(item: Machine):
    with database() as db:
        try:
            db.execute("INSERT INTO machines VALUES (?,?,?,?)", (item.code, item.name, item.limit_kw, item.tariff))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Machine code already exists")
    return item


@router.put("/machines/{code}")
def update(code: str, item: Settings):
    with database() as db:
        machine(db, code)
        db.execute("UPDATE machines SET name=?,limit_kw=?,tariff=? WHERE code=?", (item.name, item.limit_kw, item.tariff, code))
    return item


@router.post("/machines/{code}/readings", status_code=201)
def ingest(code: str, sample: Sample):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        m = machine(db, code)
        kw = sqrt(3) * sample.voltage * sample.current * sample.pf / 1000
        kwh = kw * sample.seconds / 3600
        values = (code, datetime.now(timezone.utc).isoformat(), sample.voltage, sample.current,
                  sample.pf, sample.seconds, kw, kwh, kwh * m["tariff"], m["limit_kw"], int(kw > m["limit_kw"]))
        cursor = db.execute("INSERT INTO readings(code,recorded,voltage,current,pf,seconds,kw,kwh,cost,limit_kw,alert) VALUES (?,?,?,?,?,?,?,?,?,?,?)", values)
        return dict(db.execute("SELECT * FROM readings WHERE id=?", (cursor.lastrowid,)).fetchone())


@router.get("/machines/{code}/history")
def history(code: str):
    with database() as db:
        db.execute("BEGIN")
        machine(db, code)
        totals = db.execute("SELECT COUNT(*) samples, COALESCE(SUM(kwh),0) energy, COALESCE(SUM(cost),0) cost, COALESCE(SUM(alert),0) alerts FROM readings WHERE code=?", (code,)).fetchone()
        rows = db.execute("SELECT * FROM readings WHERE code=? ORDER BY id DESC LIMIT 100", (code,))
        return {"totals": dict(totals), "readings": [dict(r) for r in rows]}


@router.get("/machines/{code}/report.csv")
def report(code: str):
    with database() as db:
        machine(db, code)
        rows = db.execute("SELECT * FROM readings WHERE code=? ORDER BY id", (code,))
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow([c[0] for c in rows.description])
        writer.writerows(rows)
        return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{code}-history.csv"'})

