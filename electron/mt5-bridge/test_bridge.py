"""Offline tests: an injected API prevents any terminal or broker connection."""

import importlib.util
import io
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

BIG_ID = 9007199254740993
CREDENTIALS = {"login": str(BIG_ID), "server": "Test-Demo", "password": "test-secret", "terminalPath": ""}


class Row:
    def __init__(self, **values):
        self.__dict__.update(values)

    def _asdict(self):
        return dict(self.__dict__)


class FakeApi:
    def __init__(self):
        self.account = SimpleNamespace(login=BIG_ID, server="Test-Demo", currency="USD", trade_mode=0,
                                       balance=1000.0, equity=1010.0, trade_allowed=False, name="Do not return holder name")
        self.connected = True
        self.initialized = True
        self.error = (1, "private diagnostics never returned")
        self.shutdown_count = 0
        self.initialize_args = None
        self.positions = ()
        self.deals = ()
        self.history_args = None
        self.switch_during_read = False

    def initialize(self, *args, **kwargs):
        self.initialize_args = (args, kwargs)
        return self.initialized

    def shutdown(self):
        self.shutdown_count += 1

    def last_error(self):
        return self.error

    def terminal_info(self):
        return SimpleNamespace(connected=self.connected)

    def account_info(self):
        return self.account

    def positions_get(self):
        if self.switch_during_read:
            self.account.login = 123
        return self.positions

    def history_deals_get(self, start, end):
        self.history_args = (start, end)
        return self.deals


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.api = FakeApi()
        self.subject = bridge.Bridge(self.api)

    def connect(self):
        return self.subject.handle("connect", dict(CREDENTIALS))

    def test_connect_uses_only_explicit_credentials_and_does_not_return_holder_name(self):
        account = self.connect()
        self.assertEqual(account["login"], str(BIG_ID))
        self.assertFalse(account["trade_allowed"])
        self.assertNotIn("name", account)
        self.assertEqual(self.api.initialize_args, ((), {
            "login": BIG_ID, "password": "test-secret", "server": "Test-Demo", "timeout": 30000,
        }))
        self.assertEqual(self.subject.identity, (str(BIG_ID), "Test-Demo"))
        self.assertNotIn("password", self.subject.__dict__)

    def test_every_read_requires_a_live_connection(self):
        for command, params in (("account_info", None), ("positions", None),
                                ("history_deals", {"from": "2024-01-01T00:00:00Z", "to": "2024-02-01T00:00:00Z"})):
            with self.assertRaisesRegex(bridge.BridgeError, "^MT5_NOT_CONNECTED$"):
                self.subject.handle(command, params)
        self.connect()
        self.api.connected = False
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_NOT_CONNECTED$"):
            self.subject.handle("account_info", None)
        self.assertIsNone(self.subject.identity)

    def test_accounts_switched_in_terminal_are_rejected_before_and_after_reads(self):
        self.connect()
        self.api.account.server = "Different-Server"
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_ACCOUNT_MISMATCH$"):
            self.subject.handle("positions", None)
        self.assertIsNone(self.subject.identity)
        self.api.account.server = "Test-Demo"
        self.connect()
        self.api.switch_during_read = True
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_ACCOUNT_MISMATCH$"):
            self.subject.handle("positions", None)
        self.assertIsNone(self.subject.identity)

    def test_connect_rejects_wrong_account_returned_by_terminal(self):
        self.api.account.login = 999
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_ACCOUNT_MISMATCH$"):
            self.connect()
        self.assertIsNone(self.subject.identity)

    def test_all_identifier_fields_survive_json_without_rounding(self):
        self.connect()
        self.api.positions = (Row(ticket=BIG_ID, identifier=BIG_ID + 1, symbol="EURUSD"),)
        positions = self.subject.handle("positions", None)
        self.assertEqual(json.loads(json.dumps(positions))[0], {
            "ticket": str(BIG_ID), "identifier": str(BIG_ID + 1), "symbol": "EURUSD",
        })
        self.api.deals = (Row(ticket=BIG_ID + 2, order=BIG_ID + 3, position_id=BIG_ID + 4),)
        deals = self.subject.handle("history_deals", {"from": "2024-01-01T05:00:00+05:00", "to": "2024-02-01T00:00:00Z"})
        self.assertEqual(deals[0], {"ticket": str(BIG_ID + 2), "order": str(BIG_ID + 3), "position_id": str(BIG_ID + 4)})
        self.assertEqual(self.api.history_args[0].isoformat(), "2024-01-01T00:00:00+00:00")
        self.assertIsNotNone(self.api.history_args[1].tzinfo)

    def test_empty_results_are_successful_but_none_is_an_error(self):
        self.connect()
        self.assertEqual(self.subject.handle("positions", None), [])
        self.api.positions = None
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_NOT_CONNECTED$"):
            self.subject.handle("positions", None)

    def test_error_codes_are_mapped_without_sensitive_api_descriptions(self):
        for api_code, expected in ((-6, "MT5_AUTH_FAILED"), (-10005, "MT5_TIMEOUT"), (-10003, "MT5_TERMINAL_MISSING")):
            self.api.initialized = False
            self.api.error = (api_code, "test-secret C:\\private\\path")
            with self.assertRaisesRegex(bridge.BridgeError, "^" + expected + "$"):
                self.connect()
            self.assertIsNone(self.subject.identity)

    def test_missing_package_has_a_fixed_error_code(self):
        subject = bridge.Bridge()
        with patch.object(bridge.importlib, "import_module", side_effect=ImportError("private detail")):
            with self.assertRaisesRegex(bridge.BridgeError, "^MT5_PACKAGE_MISSING$"):
                subject.handle("connect", dict(CREDENTIALS))

    def test_invalid_credentials_and_terminal_paths_are_rejected_before_initialize(self):
        for change in ({"login": "0"}, {"login": "1.2"}, {"login": "18446744073709551616"},
                       {"password": ""}, {"server": ""}, {"extra": "value"}):
            with self.assertRaisesRegex(bridge.BridgeError, "^VALIDATION_ERROR$"):
                self.subject.handle("connect", {**CREDENTIALS, **change})
        with patch.object(bridge.os.path, "isfile", return_value=False):
            with self.assertRaisesRegex(bridge.BridgeError, "^MT5_TERMINAL_MISSING$"):
                self.subject.handle("connect", {**CREDENTIALS, "terminalPath": "C:\\missing\\terminal64.exe"})
        self.assertIsNone(self.api.initialize_args)

    def test_invalid_ranges_and_unrecognized_commands_never_call_api(self):
        self.connect()
        for params in ({"from": "2024-02-30T00:00:00Z", "to": "2024-03-01T00:00:00Z"},
                       {"from": "2024-01-01", "to": "2024-02-01T00:00:00Z"},
                       {"from": "2024-03-01T00:00:00Z", "to": "2024-02-01T00:00:00Z"}):
            with self.assertRaisesRegex(bridge.BridgeError, "^VALIDATION_ERROR$"):
                self.subject.handle("history_deals", params)
        for command in ("order_send", "order_check", "eval", "initialize", "login", "shutdown", "__dict__"):
            with self.assertRaisesRegex(bridge.BridgeError, "^VALIDATION_ERROR$"):
                self.subject.handle(command, None)
        self.assertIsNone(self.api.history_args)

    def test_disconnect_clears_identity_and_is_idempotent(self):
        self.connect()
        self.assertIsNone(self.subject.handle("disconnect", None))
        self.assertIsNone(self.subject.handle("disconnect", None))
        self.assertIsNone(self.subject.identity)
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_NOT_CONNECTED$"):
            self.subject.handle("account_info", None)

    def test_protocol_emits_ready_and_correlated_responses_and_shuts_down_on_eof(self):
        requests = [
            {"id": "1", "command": "connect", "params": dict(CREDENTIALS)},
            {"id": "2", "command": "positions", "params": None},
            {"id": "3", "command": "disconnect", "params": None},
        ]
        input_stream = io.BytesIO("".join(json.dumps(row) + "\n" for row in requests).encode())
        output = io.StringIO()
        bridge.serve(input_stream, output, self.subject)
        responses = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(responses[0], {"ready": True, "protocol": 1})
        self.assertEqual(responses[1]["id"], "1")
        self.assertTrue(responses[1]["ok"])
        self.assertEqual(responses[2], {"id": "2", "ok": True, "result": []})
        self.assertEqual(responses[3], {"id": "3", "ok": True, "result": None})
        self.assertNotIn("test-secret", output.getvalue())
        self.assertIsNone(self.subject.identity)

    def test_oversized_request_is_rejected_and_eof_cleanup_still_runs(self):
        output = io.StringIO()
        bridge.serve(io.BytesIO(b"x" * (bridge.MAX_REQUEST_BYTES + 1)), output, self.subject)
        last = json.loads(output.getvalue().splitlines()[-1])
        self.assertEqual(last, {"id": None, "ok": False, "error": "VALIDATION_ERROR"})
        self.assertGreater(self.api.shutdown_count, 0)

    def test_oversized_response_is_replaced_by_a_fixed_error(self):
        output = io.StringIO()
        with patch.object(bridge, "MAX_RESPONSE_BYTES", 128):
            bridge.write_response(output, {"id": "7", "ok": True, "result": "x" * 200})
        self.assertEqual(json.loads(output.getvalue()), {"id": "7", "ok": False, "error": "MT5_RESPONSE_TOO_LARGE"})

    def test_nonfinite_values_never_become_invalid_json(self):
        with self.assertRaisesRegex(bridge.BridgeError, "^MT5_BRIDGE_ERROR$"):
            bridge.json_value({"profit": float("nan")})



class FakeMarketApi:
    TIMEFRAME_M1, TIMEFRAME_M5, TIMEFRAME_M15, TIMEFRAME_H1, TIMEFRAME_H4, TIMEFRAME_D1 = 1, 5, 15, 16385, 16388, 16408

    def __init__(self, names=("EURUSDm", "GOLD", "GBPUSD"), offset=7200, tick_age=5):
        self.names, self.offset, self.tick_age = names, offset, tick_age
        self.connected, self.initialize_calls, self.selected, self.range_args = True, 0, [], None

    def initialize(self, *args, **kwargs):
        self.initialize_calls += 1
        if args or kwargs:
            raise AssertionError("market attach must not pass credentials")
        return True

    def terminal_info(self):
        return SimpleNamespace(connected=self.connected)

    def account_info(self):
        return SimpleNamespace(login=1, server="Demo")

    def symbol_info(self, name):
        return SimpleNamespace(name=name) if name in self.names else None

    def symbols_get(self):
        return tuple(SimpleNamespace(name=name) for name in self.names)

    def symbol_select(self, name, enable):
        self.selected.append(name)
        return True

    def symbol_info_tick(self, name):
        return SimpleNamespace(time=int(bridge.time.time()) + self.offset - self.tick_age)

    def copy_rates_range(self, name, timeframe, start, end):
        self.range_args = (name, timeframe, start, end)
        base = int(start.timestamp())
        return [{"time": base + i * 3600, "open": 1.1, "high": 1.2, "low": 1.0, "close": 1.15, "tick_volume": 10} for i in range(3)]

    def last_error(self):
        return (1, "x")

    def shutdown(self):
        pass


class MarketRatesTests(unittest.TestCase):
    def test_rates_resolve_broker_suffix_and_convert_server_time_to_utc(self):
        api = FakeMarketApi()
        result = bridge.Bridge(api).handle("rates", {"symbol": "EURUSD", "timeframe": "H1", "from": 1_800_000_000, "to": 1_800_010_800})
        self.assertEqual(result["symbol"], "EURUSDm")
        self.assertEqual(result["offset"], 7200)
        self.assertEqual(result["offsetSource"], "tick")
        self.assertEqual([row["time"] for row in result["rows"]], [1_800_000_000, 1_800_003_600, 1_800_007_200])
        self.assertEqual(api.range_args[1], api.TIMEFRAME_H1)
        self.assertEqual(int(api.range_args[2].timestamp()), 1_800_000_000 + 7200)

    def test_aliases_and_symbol_cache(self):
        api = FakeMarketApi()
        b = bridge.Bridge(api)
        self.assertEqual(b.handle("rates", {"symbol": "XAUUSD", "timeframe": "M15", "from": 1_800_000_000, "to": 1_800_003_600})["symbol"], "GOLD")
        b.handle("rates", {"symbol": "XAUUSD", "timeframe": "M15", "from": 1_800_000_000, "to": 1_800_003_600})
        self.assertEqual(api.initialize_calls, 1)
        self.assertEqual(api.selected, ["GOLD"])

    def test_stale_tick_uses_default_offset_and_missing_symbol_fails(self):
        api = FakeMarketApi(tick_age=3 * 86400)
        result = bridge.Bridge(api).handle("rates", {"symbol": "GBPUSD", "timeframe": "H1", "from": 1_800_000_000, "to": 1_800_010_800})
        self.assertEqual(result["offsetSource"], "default")
        self.assertIn(result["offset"], (7200, 10800))
        with self.assertRaises(bridge.BridgeError) as caught:
            bridge.Bridge(FakeMarketApi()).handle("rates", {"symbol": "USDJPY", "timeframe": "H1", "from": 0, "to": 3600})
        self.assertEqual(str(caught.exception), "MT5_SYMBOL_NOT_FOUND")

    def test_rejects_invalid_ranges_and_disconnected_terminal(self):
        for params in ({"symbol": "EURUSD", "timeframe": "W1", "from": 0, "to": 60}, {"symbol": "EURUSD", "timeframe": "M1", "from": 60, "to": 60},
                       {"symbol": "EURUSD", "timeframe": "M1", "from": 0, "to": 60 * 5002}, {"symbol": "EUR USD", "timeframe": "M1", "from": 0, "to": 60},
                       {"symbol": "EURUSD", "timeframe": "M1", "from": True, "to": 60}):
            with self.assertRaises(bridge.BridgeError):
                bridge.Bridge(FakeMarketApi()).handle("rates", params)
        api = FakeMarketApi(); api.connected = False
        with self.assertRaises(bridge.BridgeError) as caught:
            bridge.Bridge(api).handle("rates", {"symbol": "EURUSD", "timeframe": "H1", "from": 0, "to": 3600})
        self.assertEqual(str(caught.exception), "MT5_NOT_CONNECTED")

    def test_default_offset_follows_us_daylight_saving(self):
        self.assertEqual(bridge.default_server_offset(datetime_ts(2026, 1, 15)), 7200)
        self.assertEqual(bridge.default_server_offset(datetime_ts(2026, 7, 15)), 10800)


def datetime_ts(year, month, day):
    from datetime import datetime, timezone
    return datetime(year, month, day, 12, tzinfo=timezone.utc).timestamp()

if __name__ == "__main__":
    unittest.main()
