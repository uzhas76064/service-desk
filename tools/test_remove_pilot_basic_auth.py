import contextlib
import io
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

import remove_pilot_basic_auth as tool
from remove_pilot_basic_auth import DOMAIN, SafeError, remove_auth


OTHER = "other.example {\n  basic_auth {\n    other SYNTHETIC_OTHER_HASH\n  }\n  respond ok\n}\n"
AUTH = "  basic_auth bcrypt restricted {\n    pilot SYNTHETIC_PILOT_HASH\n  }\n"
PROXY = "  reverse_proxy 172.23.0.1:3011 {\n    header_up -Authorization\n  }\n"


class PilotAuthTests(unittest.TestCase):
    def test_removes_only_pilot_auth_and_retains_other_host_and_proxy(self):
        original = OTHER + DOMAIN + " {\n" + AUTH + PROXY + "}\n"
        expected = OTHER + DOMAIN + " {\n" + PROXY + "}\n"
        self.assertEqual(remove_auth(original), expected)

    def test_preserves_comments_quoted_braces_and_placeholders(self):
        extra = '  # comment with } and {\n  header X-Example "{"\n  header X-Uri {http.request.uri}\n'
        original = DOMAIN + " {\n" + extra + AUTH + PROXY + "}\n"
        self.assertEqual(remove_auth(original), DOMAIN + " {\n" + extra + PROXY + "}\n")

    def test_preserves_crlf(self):
        original = (DOMAIN + " {\n" + AUTH + PROXY + "}\n").replace("\n", "\r\n")
        self.assertEqual(remove_auth(original), (DOMAIN + " {\n" + PROXY + "}\n").replace("\n", "\r\n"))

    def test_supports_legacy_directive_name(self):
        original = DOMAIN + " {\n" + AUTH.replace("basic_auth", "basicauth") + PROXY + "}\n"
        self.assertEqual(remove_auth(original), DOMAIN + " {\n" + PROXY + "}\n")

    def test_refuses_shared_host_block(self):
        with self.assertRaises(SafeError):
            remove_auth(DOMAIN + ", other.example {\n" + AUTH + PROXY + "}\n")

    def test_refuses_multiple_auth_blocks(self):
        with self.assertRaises(SafeError):
            remove_auth(DOMAIN + " {\n" + AUTH + AUTH + PROXY + "}\n")

    def test_refuses_wrong_upstream(self):
        with self.assertRaises(SafeError):
            remove_auth(DOMAIN + " {\n" + AUTH + PROXY.replace(":3011", ":9999") + "}\n")

    def test_refuses_duplicate_host_blocks(self):
        site = DOMAIN + " {\n" + AUTH + PROXY + "}\n"
        with self.assertRaises(SafeError):
            remove_auth(site + site)

    def test_refuses_unbalanced_block(self):
        with self.assertRaises(SafeError):
            remove_auth(DOMAIN + " {\n" + AUTH + PROXY)


class OperationTests(unittest.TestCase):
    def scenario(self, failure=None):
        original = (OTHER + DOMAIN + " {\n" + AUTH + PROXY + "}\n").encode()
        with tempfile.TemporaryDirectory(prefix="pilot-auth-test-") as temporary:
            source = Path(temporary) / "Caddyfile"
            source.write_bytes(original)
            backups = Path(temporary) / "backups"
            reloads = []
            calls = []

            def command(args, data=None, required=True):
                calls.append(args)
                output = b""
                if args[:2] == ["docker", "inspect"]:
                    output = json.dumps([{
                        "Config": {"Cmd": ["caddy", "run", "--config", str(tool.CONFIG), "--adapter", "caddyfile"]},
                        "Mounts": [{"Source": str(source), "Destination": str(tool.CONFIG)}],
                    }]).encode()
                elif "cat" in args:
                    output = source.read_bytes()
                elif "validate" in args and failure == "validate":
                    raise SafeError("VALIDATION_FAILED")
                elif "reload" in args:
                    reloads.append(source.read_bytes())
                    if failure == "reload" and len(reloads) == 1:
                        raise SafeError("RELOAD_FAILED")
                return SimpleNamespace(stdout=output, returncode=0)

            def probe(path):
                return (200 if path == "/" or failure == "probe" else 401), False

            output = io.StringIO()
            with mock.patch.object(tool, "BACKUPS", backups), \
                    mock.patch.object(tool.os, "geteuid", return_value=0, create=True), \
                    mock.patch.object(tool, "command", side_effect=command), \
                    mock.patch.object(tool, "probe", side_effect=probe), \
                    mock.patch("sys.argv", ["tool", "--apply"]), \
                    contextlib.redirect_stdout(output):
                if failure:
                    with self.assertRaises(SafeError):
                        tool.main()
                else:
                    tool.main()
            expected = original if failure else remove_auth(original.decode()).encode()
            self.assertEqual(source.read_bytes(), expected)
            self.assertEqual(next(backups.iterdir()).read_bytes(), original)
            self.assertNotIn("HASH", output.getvalue())
            self.assertFalse(any("restart" in args or "stop" in args for args in calls))
            return reloads

    def test_validation_failure_leaves_current_config_untouched(self):
        self.assertEqual(self.scenario("validate"), [])

    def test_reload_failure_restores_original_config(self):
        self.assertEqual(len(self.scenario("reload")), 2)

    def test_failed_api_auth_check_restores_original_config(self):
        self.assertEqual(len(self.scenario("probe")), 2)

    def test_success_keeps_scoped_change_and_uses_reload(self):
        self.assertEqual(len(self.scenario()), 1)


if __name__ == "__main__":
    unittest.main()
