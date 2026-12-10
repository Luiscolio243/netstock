"""Legacy mode (--excel): also appends each serial to the old workbook while the team moves to NetStock."""

from __future__ import annotations

import datetime as dt
import time
from copy import copy

from .config import ExcelConfig
from .console import beep, say


class ExcelWriter:
    def __init__(self, cfg: ExcelConfig):
        import openpyxl  # only needed in --excel mode

        self._openpyxl = openpyxl
        self.cfg = cfg
        if not cfg.path.exists():
            raise FileNotFoundError(f"No encontré el Excel {cfg.path}. Ajusta excel.path en config.yaml.")
        self.serials = self._existing_serials()

    def _existing_serials(self) -> set[str]:
        ws = self._openpyxl.load_workbook(self.cfg.path)[self.cfg.sheet]
        return {
            str(ws.cell(r, 4).value).strip().upper()
            for r in range(self.cfg.first_row, ws.max_row + 1)
            if ws.cell(r, 4).value
        }

    def append(self, serial: str, branch: str) -> int | None:
        """Adds a row (date, branch, serial, statuses) copying the first data row's format. None if repeated."""
        if serial.upper() in self.serials:
            return None
        first = self.cfg.first_row
        while True:
            wb = self._openpyxl.load_workbook(self.cfg.path)
            ws = wb[self.cfg.sheet]
            row = first
            while ws.cell(row, 4).value not in (None, ""):
                row += 1
            for col in range(2, 8):
                src, dst = ws.cell(first, col), ws.cell(row, col)
                if row != first and src.has_style:
                    dst.font, dst.border, dst.fill = copy(src.font), copy(src.border), copy(src.fill)
                    dst.alignment, dst.number_format = copy(src.alignment), src.number_format
            if not ws.cell(row, 2).value:
                ws.cell(row, 2).value = dt.datetime.combine(dt.date.today(), dt.time())
            if branch and not ws.cell(row, 3).value:
                ws.cell(row, 3).value = branch
            ws.cell(row, 4).value = serial
            if not ws.cell(row, 5).value:
                ws.cell(row, 5).value = self.cfg.status_initial
            if not ws.cell(row, 6).value:
                ws.cell(row, 6).value = self.cfg.status_final
            try:
                wb.save(self.cfg.path)
                self.serials.add(serial.upper())
                return row
            except PermissionError:
                say("    [!] El Excel está abierto. Ciérralo y lo guardo solo...")
                beep(False)
                time.sleep(4)
