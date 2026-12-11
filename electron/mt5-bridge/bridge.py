"""Read-only MetaTrader 5 adapter. Credentials arrive only through stdin.

Protocol: one {id, command, params} JSON object per line; one response per line.
Official API: https://www.mql5.com/en/docs/python_metatrader5
No order placement, modification, or cancellation command is exposed.
"""

import importlib
import json
import math
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone

MAX_REQUEST_BYTES = 64 * 1024
MAX_RESPONSE_BYTES = 16 * 1024 * 1024
ID_FIELDS = frozenset(("login", "ticket", "order", "position_id", "identifier"))
TIMEFRAMES = {"M1": ("TIMEFRAME_M1", 60), "M5": ("TIMEFRAME_M5", 300), "M15": ("TIMEFRAME_M15", 900),
              "H1": ("TIMEFRAME_H1", 3600), "H4": ("TIMEFRAME_H4", 14400), "D1": ("TIMEFRAME_D1", 86400)}
SYMBOL_ALIASES = {"XAUUSD": ("GOLD",), "XAGUSD": ("SILVER",), "US30": ("DJ30", "DJI30", "WS30", "US30CASH", "DOW30"),
                  "NAS100": ("USTEC", "NDX100", "US100", "NAS100CASH", "NQ100")}
MAX_TIME = 4133980799


class BridgeError(Exception):
    """Contains a fixed, non-sensitive error code only."""


def object_fields(value, required):
    if not isinstance(value, dict) or set(value) != set(required):
        raise BridgeError("VALIDATION_ERROR")
    return value


def bounded_text(value, limit, allow_empty=False):
    if not isinstance(value, str) or len(value) > limit or "\0" in value:
        raise BridgeError("VALIDATION_ERROR")
    if not allow_empty and not value.strip():
        raise BridgeError("VALIDATION_ERROR")
    return value


def json_value(value, field=None):
    """Convert MT5 named tuples, preserving 64-bit identifiers as decimal strings."""
    if field in ID_FIELDS:
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise BridgeError("MT5_BRIDGE_ERROR")
        return str(value)
    if hasattr(value, "_asdict"):
        value = value._asdict()
    if isinstance(value, dict):
        return {key: json_value(item, key) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_value(item) for item in value]
    if isinstance(value, float) and not math.isfinite(value):
        raise BridgeError("MT5_BRIDGE_ERROR")
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    raise BridgeError("MT5_BRIDGE_ERROR")


def normalized_symbol(value):
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def nth_sunday(year, month, n):
    day = datetime(year, month, 1, tzinfo=timezone.utc)
    day += timedelta(days=(6 - day.weekday()) % 7)
    return day + timedelta(weeks=n - 1)


def default_server_offset(now):
    """Most Forex servers use GMT+2, or GMT+3 while US daylight saving time is active."""
    moment = datetime.fromtimestamp(now, timezone.utc)
    dst_start = nth_sunday(moment.year, 3, 2) + timedelta(hours=7)
    dst_end = nth_sunday(moment.year, 11, 1) + timedelta(hours=6)
    return 3 * 3600 if dst_start <= moment < dst_end else 2 * 3600


def utc_date(value):
    bounded_text(value, 40)
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None or parsed.year < 1970:
            raise ValueError()
        return parsed.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        raise BridgeError("VALIDATION_ERROR") from None


class Bridge:
    def __init__(self, api=None):
        self.api = api
        self.identity = None
        self.market_attached = False
        self.symbols = {}
        self.offset = None

    def load_api(self):
        if self.api is None:
            try:
                self.api = importlib.import_module("MetaTrader5")
            except (ImportError, OSError):
                raise BridgeError("MT5_PACKAGE_MISSING") from None
        return self.api

    def api_error(self, connecting=False):
        # Descriptions can contain paths or credentials; never return or log them.
        try:
            code = self.api.last_error()[0]
        except Exception:
            code = None
        if code == -6:
            return BridgeError("MT5_AUTH_FAILED")
        if code == -10005:
            return BridgeError("MT5_TIMEOUT")
        if connecting:
            return BridgeError("MT5_TERMINAL_MISSING")
        return BridgeError("MT5_NOT_CONNECTED")

    def disconnect(self):
        self.identity = None
        self.market_attached = False
        self.symbols = {}
        if self.api is not None:
            try:
                self.api.shutdown()
            except Exception:
                pass
        return None

    def checked_account(self):
        if self.api is None or self.identity is None:
            raise BridgeError("MT5_NOT_CONNECTED")
        terminal = self.api.terminal_info()
        if terminal is None or not terminal.connected:
            self.disconnect()
            raise BridgeError("MT5_NOT_CONNECTED")
        account = self.api.account_info()
        if account is None:
            error = self.api_error()
            self.disconnect()
            raise error
        if (str(account.login), account.server) != self.identity:
            self.disconnect()
            raise BridgeError("MT5_ACCOUNT_MISMATCH")
        # Return only the fields used by the application, not the holder's name.
        result = json_value({key: getattr(account, key) for key in (
            "login", "server", "currency", "trade_mode", "balance", "equity"
        )})
        if hasattr(account, "trade_allowed"):
            result["trade_allowed"] = bool(account.trade_allowed)
        return result

    def connect(self, params):
        params = object_fields(params, ("login", "server", "password", "terminalPath"))
        login = bounded_text(params["login"], 20)
        if not re.fullmatch(r"[1-9][0-9]{0,19}", login) or int(login) > 18446744073709551615:
            raise BridgeError("VALIDATION_ERROR")
        server = bounded_text(params["server"], 200).strip()
        password = bounded_text(params["password"], 1024)
        terminal_path = bounded_text(params["terminalPath"], 2048, True).strip()
        if terminal_path and (not terminal_path.lower().endswith(".exe") or not os.path.isfile(terminal_path)):
            raise BridgeError("MT5_TERMINAL_MISSING")
        api = self.load_api()
        self.disconnect()
        try:
            kwargs = dict(login=int(login), password=password, server=server, timeout=30000)
            success = api.initialize(terminal_path, **kwargs) if terminal_path else api.initialize(**kwargs)
            if not success:
                raise self.api_error(connecting=True)
            self.identity = (login, server)
            return self.checked_account()
        except BridgeError:
            self.disconnect()
            raise
        except Exception:
            error = self.api_error(connecting=True)
            self.disconnect()
            raise error from None
        finally:
            # No credential cache is retained between requests.
            password = None
            params = None

    def attach_market(self):
        """Attach to the terminal that is already open and logged in. No credentials."""
        api = self.load_api()
        if self.market_attached:
            info = api.terminal_info()
            if info is not None and info.connected:
                return api
            self.market_attached = False
        try:
            success = api.initialize()
        except Exception:
            success = False
        if not success:
            raise self.api_error(connecting=True)
        info = api.terminal_info()
        if info is None or not info.connected or api.account_info() is None:
            raise BridgeError("MT5_NOT_CONNECTED")
        self.market_attached = True
        return api

    def resolve_symbol(self, api, symbol):
        key = normalized_symbol(symbol)
        if key in self.symbols:
            return self.symbols[key]
        names = []
        info = api.symbol_info(symbol)
        if info is not None:
            names.append(info.name)
        else:
            available = api.symbols_get() or ()
            for wanted in (key,) + SYMBOL_ALIASES.get(key, ()):
                exact = [item.name for item in available if normalized_symbol(item.name) == wanted]
                suffixed = sorted((item.name for item in available
                                   if normalized_symbol(item.name).startswith(wanted)
                                   and len(normalized_symbol(item.name)) - len(wanted) <= 4), key=len)
                names = exact + suffixed
                if names:
                    break
        for name in names:
            if api.symbol_select(name, True):
                self.symbols[key] = name
                return name
        raise BridgeError("MT5_SYMBOL_NOT_FOUND")

    def server_offset(self, api, name):
        """Bars are stamped in broker server time; derive the offset from a fresh tick."""
        tick = api.symbol_info_tick(name)
        now = time.time()
        if tick is not None and getattr(tick, "time", 0):
            difference = tick.time - now
            rounded = round(difference / 1800) * 1800
            if abs(rounded) <= 14 * 3600 and abs(difference - rounded) <= 180:
                self.offset = int(rounded)
                return self.offset, "tick"
        if self.offset is not None:
            return self.offset, "cached"
        return default_server_offset(now), "default"

    def rates(self, params):
        params = object_fields(params, ("symbol", "timeframe", "from", "to"))
        symbol = bounded_text(params["symbol"], 32)
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/#-]{0,31}", symbol) or params["timeframe"] not in TIMEFRAMES:
            raise BridgeError("VALIDATION_ERROR")
        start, end = params["from"], params["to"]
        constant, seconds = TIMEFRAMES[params["timeframe"]]
        if (isinstance(start, bool) or isinstance(end, bool) or not isinstance(start, int) or not isinstance(end, int)
                or start < 0 or end > MAX_TIME or start >= end or (end - start) // seconds > 5000):
            raise BridgeError("VALIDATION_ERROR")
        api = self.attach_market()
        name = self.resolve_symbol(api, symbol)
        offset, source = self.server_offset(api, name)
        try:
            rows = api.copy_rates_range(name, getattr(api, constant),
                                        datetime.fromtimestamp(max(0, start + offset), timezone.utc),
                                        datetime.fromtimestamp(min(MAX_TIME, end + offset), timezone.utc))
        except Exception:
            raise self.api_error() from None
        if rows is None:
            raise self.api_error()
        candles = []
        for row in rows:
            moment = int(row["time"]) - offset
            values = [float(row[key]) for key in ("open", "high", "low", "close")]
            if start <= moment < end and all(math.isfinite(value) and value > 0 for value in values):
                candles.append({"time": moment, "open": values[0], "high": values[1], "low": values[2],
                                "close": values[3], "volume": float(row["tick_volume"])})
        return {"symbol": name, "offset": offset, "offsetSource": source, "rows": candles}

    def handle(self, command, params):
        if command == "connect":
            return self.connect(params)
        if command == "disconnect":
            if params is not None:
                raise BridgeError("VALIDATION_ERROR")
            return self.disconnect()
        if command == "rates":
            return self.rates(params)
        if command not in ("account_info", "positions", "history_deals"):
            raise BridgeError("VALIDATION_ERROR")
        if command in ("account_info", "positions") and params is not None:
            raise BridgeError("VALIDATION_ERROR")
        if command == "history_deals":
            params = object_fields(params, ("from", "to"))
            start, end = utc_date(params["from"]), utc_date(params["to"])
            if end < start:
                raise BridgeError("VALIDATION_ERROR")
        account = self.checked_account()
        if command == "account_info":
            return account
        try:
            rows = self.api.positions_get() if command == "positions" else self.api.history_deals_get(start, end)
            if rows is None:
                raise self.api_error()
            # MT5 is shared with the terminal UI; detect an account switch during reads.
            self.checked_account()
            return json_value(rows)
        except BridgeError:
            raise
        except Exception:
            raise self.api_error() from None


def write_response(output, value):
    encoded = json.dumps(value, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    if len(encoded.encode("utf-8")) > MAX_RESPONSE_BYTES:
        encoded = json.dumps({"id": value.get("id"), "ok": False, "error": "MT5_RESPONSE_TOO_LARGE"})
    output.write(encoded + "\n")
    output.flush()


def serve(input_stream, output, bridge):
    write_response(output, {"ready": True, "protocol": 1})
    try:
        while True:
            line = input_stream.readline(MAX_REQUEST_BYTES + 1)
            if not line:
                break
            request_id = None
            request = None
            try:
                if len(line) > MAX_REQUEST_BYTES or not line.endswith(b"\n"):
                    write_response(output, {"id": None, "ok": False, "error": "VALIDATION_ERROR"})
                    break
                request = object_fields(json.loads(line.decode("utf-8")), ("id", "command", "params"))
                if not isinstance(request["id"], str) or not re.fullmatch(r"[0-9]{1,32}", request["id"]):
                    raise BridgeError("VALIDATION_ERROR")
                request_id = request["id"]
                result = bridge.handle(request["command"], request["params"])
                write_response(output, {"id": request_id, "ok": True, "result": result})
            except BridgeError as error:
                write_response(output, {"id": request_id, "ok": False, "error": str(error)})
            except Exception:
                write_response(output, {"id": request_id, "ok": False, "error": "MT5_BRIDGE_ERROR"})
            finally:
                # Do not retain the previous JSON line (which may contain a password).
                request = None
                line = None
    finally:
        bridge.disconnect()


def main():
    # Reserve a private protocol stream, then discard accidental library output.
    # Both Python print() and native writes to stdout/stderr are kept off the wire.
    protocol_fd = os.dup(sys.stdout.fileno())
    with os.fdopen(protocol_fd, "w", encoding="utf-8", newline="\n", buffering=1) as output:
        with open(os.devnull, "w") as silent:
            os.dup2(silent.fileno(), 1)
            os.dup2(silent.fileno(), 2)
        if sys.platform != "win32":
            write_response(output, {"ready": False, "error": "MT5_WINDOWS_ONLY"})
            return
        serve(sys.stdin.buffer, output, Bridge())


if __name__ == "__main__":
    main()
