import csv
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from app import monitor as api


class MonitorTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        db = patch.object(api, "DB", Path(temp.name) / "test.db")
        db.start()
        self.addCleanup(db.stop)
        api.initialize()

    def sample(self, amps):
        return api.ingest("MCH-001", api.Sample(voltage=415, current=amps, pf=.85, seconds=5))

    def test_demo_history_and_report(self):
        low, high = self.sample(8.2), self.sample(10)
        self.assertEqual([round(low["kw"], 2), round(high["kw"], 2)], [5.01, 6.11])
        totals = api.history("MCH-001")["totals"]
        self.assertEqual(totals["alerts"], 1)
        self.assertAlmostEqual(totals["energy"], .01544424, places=8)
        self.assertAlmostEqual(totals["cost"], totals["energy"] * 8)
        rows = list(csv.DictReader(io.StringIO(api.report("MCH-001").body.decode())))
        self.assertEqual([r["alert"] for r in rows], ["0", "1"])

    def test_settings_apply_to_future_readings(self):
        original = self.sample(10)
        api.update("MCH-001", api.Settings(name="Motor", limit_kw=7, tariff=2))
        newer = self.sample(10)
        api.initialize()
        rows = api.history("MCH-001")["readings"]
        self.assertEqual(rows, [newer, original])
        self.assertEqual([r["alert"] for r in rows], [0, 1])
        self.assertAlmostEqual(newer["cost"], newer["kwh"] * 2)

    def test_machine_isolation_and_validation(self):
        item = api.Machine(code="MCH-002", name="Fan", limit_kw=2, tariff=7)
        api.create(item)
        with self.assertRaises(HTTPException) as duplicate:
            api.create(item)
        self.assertEqual(duplicate.exception.status_code, 409)
        self.sample(8.2)
        self.assertEqual(api.history(item.code)["totals"]["samples"], 0)
        with self.assertRaises(HTTPException):
            api.history("UNKNOWN")
        with self.assertRaises(ValidationError):
            api.Sample(voltage=415, current=-1, pf=.85, seconds=5)

