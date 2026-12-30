#!/usr/bin/env python3
"""Manually invoked change for the explicitly approved pilot host only."""
import argparse
import datetime
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import subprocess
import uuid

DOMAIN = "kkt-pilot.dvizion.ru"
CONTAINER = "division-web-next-caddy-1"
CONFIG = PurePosixPath("/etc/caddy/Caddyfile")
BACKUPS = Path("/root/sd-backup-20261229")


class SafeError(Exception):
    pass


def tokens(line):
    lexer = shlex.shlex(line, posix=False)
    lexer.whitespace_split = True
    lexer.commenters = "#"
    lexer.quotes = "\"'`"
    try:
        return list(lexer)
    except ValueError:
        raise SafeError("UNSUPPORTED_CADDYFILE_SYNTAX") from None


def block_end(lines, start, limit):
    depth = 0
    for index in range(start, limit):
        words = tokens(lines[index])
        depth += words.count("{") - words.count("}")
        if depth == 0:
            return index
        if depth < 0:
            break
    raise SafeError("UNBALANCED_CADDY_BLOCK")


def remove_auth(text):
    lines = text.splitlines(keepends=True)
    starts = [i for i, line in enumerate(lines)
              if re.match(r"^\s*" + re.escape(DOMAIN) + r"\s+\{", line)]
    if len(starts) != 1 or tokens(lines[starts[0]]) != [DOMAIN, "{"]:
        raise SafeError("EXPECTED_ONE_DEDICATED_HOST_BLOCK")
    start = starts[0]
    end = block_end(lines, start, len(lines))
    auth = [i for i in range(start + 1, end)
            if tokens(lines[i])[:1] in (["basic_auth"], ["basicauth"])]
    if len(auth) != 1:
        raise SafeError("EXPECTED_ONE_BASIC_AUTH_BLOCK")
    begin = auth[0]
    if tokens(lines[begin])[-1:] != ["{"]:
        raise SafeError("UNSUPPORTED_BASIC_AUTH_FORMAT")
    finish = block_end(lines, begin, end)
    if tokens(lines[finish]) != ["}"]:
        raise SafeError("UNSUPPORTED_BASIC_AUTH_END")
    proxies = [tokens(line) for line in lines[start + 1:end]
               if tokens(line)[:1] == ["reverse_proxy"]]
    if len(proxies) != 1 or proxies[0][1:] not in (["172.23.0.1:3011"], ["172.23.0.1:3011", "{"]):
        raise SafeError("UNEXPECTED_PILOT_UPSTREAM")
    # Every byte outside this single directive is retained, including other hosts.
    return "".join(lines[:begin] + lines[finish + 1:])


def command(arguments, data=None, required=True):
    result = subprocess.run(arguments, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if required and result.returncode:
        # Caddy diagnostics can include configuration and password hashes.
        raise SafeError("COMMAND_FAILED: " + arguments[0])
    return result


def probe(path):
    result = command([
        "curl", "--silent", "--show-error", "--connect-timeout", "3", "--max-time", "10",
        "--noproxy", DOMAIN, "--resolve", DOMAIN + ":443:127.0.0.1",
        "--dump-header", "-", "--output", "/dev/null", "https://" + DOMAIN + path,
    ])
    headers = result.stdout.decode("iso-8859-1")
    statuses = re.findall(r"^HTTP/\S+\s+(\d+)", headers, re.MULTILINE)
    if not statuses:
        raise SafeError("HTTP_STATUS_MISSING")
    basic = bool(re.search(r"^www-authenticate:\s*basic\b", headers, re.IGNORECASE | re.MULTILINE))
    return int(statuses[-1]), basic


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="apply after validation, with backup and rollback")
    options = parser.parse_args()
    details = json.loads(command(["docker", "inspect", CONTAINER]).stdout)[0]
    args = details["Config"]["Cmd"]
    if "--resume" in args or "--config" not in args or args[args.index("--config") + 1] != str(CONFIG):
        raise SafeError("UNEXPECTED_CADDY_START_COMMAND")
    source = None
    for mount in sorted(details["Mounts"], key=lambda m: len(m["Destination"]), reverse=True):
        try:
            relative = CONFIG.relative_to(PurePosixPath(mount["Destination"]))
        except ValueError:
            continue
        source = Path(mount["Source"]) / str(relative)
        break
    if source is None or not source.is_file():
        raise SafeError("CADDYFILE_MOUNT_NOT_FOUND")
    original = source.read_bytes()
    if command(["docker", "exec", CONTAINER, "cat", str(CONFIG)]).stdout != original:
        raise SafeError("MOUNT_CONTENT_MISMATCH")
    updated = remove_auth(original.decode("utf-8")).encode("utf-8")
    print("Target:", DOMAIN, "— one Basic Auth block; all other file content retained", flush=True)
    if not options.apply:
        print("DRY_RUN_OK; use --apply to apply")
        return
    if os.geteuid() != 0 or BACKUPS.is_symlink():
        raise SafeError("ROOT_AND_PRIVATE_BACKUP_DIRECTORY_REQUIRED")
    BACKUPS.mkdir(mode=0o700, exist_ok=True)
    BACKUPS.chmod(0o700)
    backup = BACKUPS / ("Caddyfile.before-basic-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f"))
    with backup.open("xb") as file:
        os.chmod(backup, 0o600)
        file.write(original)
    candidate = str(CONFIG.parent / (".kkt-basic-" + uuid.uuid4().hex + ".candidate"))
    changed = False
    try:
        command(["docker", "exec", "-i", CONTAINER, "sh", "-c", 'umask 077; cat > "$1"', "sh", candidate], updated)
        command(["docker", "exec", CONTAINER, "caddy", "validate", "--config", candidate, "--adapter", "caddyfile"])
        if source.read_bytes() != original:
            raise SafeError("CADDYFILE_CHANGED_CONCURRENTLY")
        changed = True
        # In-place write preserves the inode of the existing file bind mount.
        source.write_bytes(updated)
        command(["docker", "exec", CONTAINER, "caddy", "reload", "--config", str(CONFIG), "--adapter", "caddyfile"])
        if probe("/") != (200, False) or probe("/api/naryads") != (401, False):
            raise SafeError("HTTP_AUTH_CHECK_FAILED")
        print("APPLIED: page=200, API without session=401, Basic challenge absent")
        print("Backup:", backup)
    except Exception:
        if changed:
            current = source.read_bytes()
            if current not in (original, updated):
                raise SafeError("ROLLBACK_NEEDS_REVIEW: file changed concurrently") from None
            source.write_bytes(original)
            rollback = command(["docker", "exec", CONTAINER, "caddy", "reload", "--config", str(CONFIG), "--adapter", "caddyfile"], required=False)
            if rollback.returncode:
                raise SafeError("ROLLBACK_RELOAD_FAILED; original file restored") from None
            print("Original configuration restored")
        raise
    finally:
        command(["docker", "exec", CONTAINER, "rm", "-f", "--", candidate], required=False)


if __name__ == "__main__":
    try:
        main()
    except SafeError as error:
        print(str(error))
        raise SystemExit(1) from None
    except Exception:
        print("OPERATION_FAILED; configuration details suppressed")
        raise SystemExit(1) from None
