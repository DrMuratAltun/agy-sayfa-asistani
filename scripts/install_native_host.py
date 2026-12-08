#!/usr/bin/env python3
"""Chrome, Edge, Brave, Vivaldi, Chromium, Arc ve Comet için Native Messaging kaydı (macOS ve Windows).

Windows'ta önce ön denetim yapılır. Denetim geçmezse hiçbir şey yazılmaz ve kayıt defterine dokunulmaz.
  python scripts\\install_native_host.py --kontrol   yalnız denetle
  python scripts\\install_native_host.py             denetle ve kur
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import shutil
import stat
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Optional

HOST_NAME = "com.yzo.agy_bridge"
DEFAULT_PROJECT_DIR = Path(__file__).resolve().parent.parent
IS_WINDOWS = os.name == "nt"
WINDOWS_REG_PATH = "Software\\Google\\Chrome\\NativeMessagingHosts\\" + HOST_NAME
REQUIRED_AGY_FLAGS = ("--agent", "--sandbox", "--input-format", "--output-format", "--disable-slash-commands", "--settings")
AGENT_REPO_COPY = Path("host") / "Chrome-Sayfa-AGENT.md"
AGENT_TARGET = Path.home() / ".gemini" / "config" / "agents" / "Chrome-Sayfa" / "AGENT.md"
MIN_PYTHON = (3, 9)

_MAC_SUPPORT = Path.home() / "Library/Application Support"
CHROME_HOST_DIRS = {
    "chrome": _MAC_SUPPORT / "Google/Chrome/NativeMessagingHosts",
    "chrome_canary": _MAC_SUPPORT / "Google/Chrome Canary/NativeMessagingHosts",
    "chromium": _MAC_SUPPORT / "Chromium/NativeMessagingHosts",
    "brave": _MAC_SUPPORT / "BraveSoftware/Brave-Browser/NativeMessagingHosts",
    "edge": _MAC_SUPPORT / "Microsoft Edge/NativeMessagingHosts",
    "vivaldi": _MAC_SUPPORT / "Vivaldi/NativeMessagingHosts",
    "arc": _MAC_SUPPORT / "Arc/User Data/NativeMessagingHosts",
    "comet": _MAC_SUPPORT / "Comet/NativeMessagingHosts",
    "perplexity_comet": _MAC_SUPPORT / "Perplexity/Comet/NativeMessagingHosts",
}

# Windows: tarayıcı adı, kullanıcı veri klasörü (%LOCALAPPDATA% altında) ve HKCU kayıt yolu.
# Chrome her zaman yazılır, diğerleri veri klasörü varsa yazılır (8 Ara 2026, liste ceygon/ceo-asistan'dan).
WINDOWS_BROWSERS = (
    ("Chrome", "Google\\Chrome\\User Data", "Software\\Google\\Chrome\\NativeMessagingHosts"),
    ("Edge", "Microsoft\\Edge\\User Data", "Software\\Microsoft\\Edge\\NativeMessagingHosts"),
    ("Brave", "BraveSoftware\\Brave-Browser\\User Data", "Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts"),
    ("Vivaldi", "Vivaldi\\User Data", "Software\\Vivaldi\\NativeMessagingHosts"),
    ("Chromium", "Chromium\\User Data", "Software\\Chromium\\NativeMessagingHosts"),
    ("Comet", "Perplexity\\Comet\\User Data", "Software\\Perplexity\\Comet\\NativeMessagingHosts"),
)


def windows_registry_targets(local_appdata: Optional[str]) -> list[tuple[str, str]]:
    """(tarayıcı, HKCU yolu) listesi. Chrome her zaman, diğerleri kurulu görünüyorsa."""
    base = Path(local_appdata) if local_appdata else None
    out: list[tuple[str, str]] = []
    for name, data_dir, reg_root in WINDOWS_BROWSERS:
        if name == "Chrome" or (base is not None and base.joinpath(*data_dir.split("\\")).is_dir()):
            out.append((name, reg_root + "\\" + HOST_NAME))
    return out


def mac_target_dirs() -> list[Path]:
    """Chrome her zaman, diğer tarayıcılar destek klasörü varsa."""
    targets = [CHROME_HOST_DIRS["chrome"]]
    for name, host_dir in CHROME_HOST_DIRS.items():
        if name != "chrome" and host_dir.parent.exists():
            targets.append(host_dir)
    return targets


def extension_id_from_manifest(manifest_path: Path) -> str:
    """Compute Chrome extension ID from base64 public key inside manifest.json."""
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    key_b64 = data.get("key")
    if not isinstance(key_b64, str) or not key_b64.strip():
        raise ValueError(f"manifest.json içinde geçerli 'key' alanı yok: {manifest_path}")
    pub_der = base64.b64decode(key_b64.strip())
    digest = hashlib.sha256(pub_der).digest()[:16]
    return "".join(
        chr(ord("a") + ((byte >> 4) & 0x0F)) + chr(ord("a") + (byte & 0x0F))
        for byte in digest
    )


def ensure_executable(path: Path) -> None:
    """Ensure run_host.sh has executable permission bits."""
    mode = path.stat().st_mode
    desired = mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH
    if mode != desired:
        os.chmod(path, desired)


def install_manifest(
    project_dir: Path,
    target_dir: Path,
) -> Path:
    manifest_path = project_dir / "extension" / "manifest.json"
    run_host_path = project_dir / "host" / "run_host.sh"
    host_py_path = project_dir / "host" / "agy_native_host.py"

    if not manifest_path.is_file():
        raise FileNotFoundError(f"manifest.json bulunamadı: {manifest_path}")
    if not run_host_path.is_file() or not host_py_path.is_file():
        raise FileNotFoundError("Host dosyaları eksik.")

    ensure_executable(run_host_path)
    ensure_executable(host_py_path)

    ext_id = extension_id_from_manifest(manifest_path)
    payload = {
        "name": HOST_NAME,
        "description": "Antigravity CLI ve İş Beyni Ajanları Native Messaging Köprüsü",
        "path": str(run_host_path),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{ext_id}/"],
    }

    target_dir.mkdir(parents=True, exist_ok=True)
    out_file = target_dir / f"{HOST_NAME}.json"
    out_file.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Read back and verify
    written = json.loads(out_file.read_text(encoding="utf-8"))
    if written.get("allowed_origins") != [f"chrome-extension://{ext_id}/"]:
        raise RuntimeError("Yazılan Native Messaging manifesti doğrulanamadı.")
    return out_file


# ---------------------------------------------------------------- Windows

def build_windows_launcher(python_exe: str, host_py: Path) -> str:
    """Chrome'un çalıştıracağı .bat. İlk satır @echo off olmalı, yoksa yankı mesaj akışını bozar."""
    return (
        "@echo off\r\n"
        "set PYTHONUTF8=1\r\n"
        "set PYTHONUNBUFFERED=1\r\n"
        f'"{python_exe}" -u "{host_py}" %*\r\n'
    )


def build_host_manifest(ext_id: str, launcher_path: Path) -> dict[str, Any]:
    return {
        "name": HOST_NAME,
        "description": "Antigravity CLI ve İş Beyni Ajanları Native Messaging Köprüsü",
        "path": str(launcher_path),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{ext_id}/"],
    }


def missing_agy_flags(help_text: str) -> list[str]:
    return [flag for flag in REQUIRED_AGY_FLAGS if flag not in str(help_text or "")]


def frame_message(payload: dict[str, Any]) -> bytes:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    return struct.pack("<I", len(body)) + body


def read_framed(data: bytes) -> Optional[dict[str, Any]]:
    if len(data) < 4:
        return None
    size = struct.unpack("<I", data[:4])[0]
    body = data[4 : 4 + size]
    if len(body) != size:
        return None
    return json.loads(body.decode("utf-8"))


def ping_host(launcher: list[str], timeout: float = 20.0, env: Optional[dict[str, str]] = None) -> tuple[bool, str]:
    """Host'a \\n ve 0x1A içeren bir ping gönderir. Metin kipi bozulması bu baytlarda ortaya çıkar."""
    rid = "deneme\n\x1a-ş"
    try:
        proc = subprocess.run(
            launcher,
            input=frame_message({"type": "ping", "requestId": rid}),
            capture_output=True,
            timeout=timeout,
            check=False,
            env=env,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, f"host başlatılamadı: {exc}"
    try:
        reply = read_framed(proc.stdout)
    except (ValueError, UnicodeDecodeError) as exc:
        return False, f"host yanıtı çözülemedi: {exc}; stderr={proc.stderr[-300:]!r}"
    if not reply or reply.get("type") != "pong" or reply.get("requestId") != rid:
        return False, f"beklenmeyen yanıt: {reply!r}; stderr={proc.stderr[-300:]!r}"
    return True, f"pong sürüm {reply.get('version')}"


def windows_preflight(project_dir: Path) -> tuple[list[dict[str, Any]], Optional[str]]:
    """Kurulumdan önce her koşulu ölçer. (satırlar, agy_yolu) döner. Bir satır geçmezse kurulum yapılmaz."""
    sys.path.insert(0, str(project_dir / "host"))
    import agy_native_host as host  # noqa: E402

    rows: list[dict[str, Any]] = []

    def row(name: str, ok: bool, detail: str, blocking: bool = True) -> None:
        rows.append({"denetim": name, "geçti": ok, "ayrıntı": detail, "engeller": blocking})

    row("Python sürümü", sys.version_info[:2] >= MIN_PYTHON, sys.version.split()[0])
    agy = host.resolve_agy_bin(True)
    problem = host.agy_bin_problem(agy, is_windows=True)
    found = bool(shutil.which(agy) or Path(agy).is_file())
    row("agy.exe", problem is None and found, problem or agy)
    if problem is None and found:
        try:
            out = subprocess.run([agy, "--help"], capture_output=True, text=True, encoding="utf-8",
                                 errors="replace", timeout=30, check=False)
            missing = missing_agy_flags((out.stdout or "") + (out.stderr or ""))
            row("agy bayrakları", not missing, "tamam" if not missing else "eksik: " + ", ".join(missing))
        except (OSError, subprocess.TimeoutExpired) as exc:
            row("agy bayrakları", False, f"agy --help çalışmadı: {exc}")
        try:
            mdl = subprocess.run([agy, "models"], capture_output=True, text=True, encoding="utf-8",
                                 errors="replace", timeout=40, check=False)
            names = host.parse_models_output(mdl.stdout or "")
            row("agy oturumu (models)", bool(names),
                f"{len(names)} model" if names else "model listesi boş, agy'de oturum açın", blocking=False)
        except (OSError, subprocess.TimeoutExpired) as exc:
            row("agy oturumu (models)", False, f"agy models çalışmadı: {exc}", blocking=False)
    repo_agent = project_dir / AGENT_REPO_COPY
    row("Chrome-Sayfa profili (depoda)", repo_agent.is_file(), str(repo_agent))
    cli_dir = host.DEFAULT_AGY_CLI_DIR
    row("agy oturum klasörü", cli_dir.is_dir(),
        f"{cli_dir} {'var' if cli_dir.is_dir() else 'yok, 7 günlük silme bu klasör oluşunca çalışır'}",
        blocking=False)
    return rows, (agy if problem is None and found else None)


def install_agent_profile(project_dir: Path, target: Path = AGENT_TARGET) -> str:
    src = (project_dir / AGENT_REPO_COPY).read_text(encoding="utf-8")
    if target.is_file():
        current = target.read_text(encoding="utf-8")
        if current == src:
            return "aynı, dokunulmadı"
        backup = target.with_name(f"AGENT.md.yedek-{time.strftime('%Y%m%d-%H%M%S')}")
        backup.write_text(current, encoding="utf-8")
        target.write_text(src, encoding="utf-8")
        return f"güncellendi, eski sürüm {backup.name}"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(src, encoding="utf-8")
    return "kuruldu"


def install_windows(project_dir: Path, check_only: bool) -> int:
    rows, agy = windows_preflight(project_dir)
    if check_only:
        print(json.dumps({"kip": "kontrol", "denetimler": rows}, ensure_ascii=False, indent=2))
        return 0 if all(r["geçti"] or not r["engeller"] for r in rows) else 1
    if not all(r["geçti"] or not r["engeller"] for r in rows):
        print(json.dumps({"kip": "kurulum", "sonuç": "DURDU, hiçbir şey yazılmadı", "denetimler": rows},
                         ensure_ascii=False, indent=2))
        return 1

    import winreg  # noqa: E402  (yalnız Windows)

    profile_state = install_agent_profile(project_dir)
    host_py = project_dir / "host" / "agy_native_host.py"
    launcher = project_dir / "host" / "run_host.bat"
    try:
        with open(launcher, "w", encoding="ascii", newline="") as fh:
            fh.write(build_windows_launcher(sys.executable, host_py))
    except UnicodeEncodeError:
        print(json.dumps({"kip": "kurulum", "sonuç": "DURDU",
                          "neden": "Python ya da proje yolunda Türkçe karakter var. .bat bu yolu güvenle taşıyamaz. "
                                   "Projeyi C:\\agy-chrome-bridge gibi bir yola taşıyıp tekrar deneyin."},
                         ensure_ascii=False, indent=2))
        return 1
    ok, detail = ping_host(["cmd.exe", "/d", "/c", str(launcher)])
    rows.append({"denetim": "host ping (\\n ve 0x1A)", "geçti": ok, "ayrıntı": detail, "engeller": True})
    if not ok:
        print(json.dumps({"kip": "kurulum", "sonuç": "DURDU, kayıt defterine yazılmadı", "denetimler": rows},
                         ensure_ascii=False, indent=2))
        return 1

    ext_id = extension_id_from_manifest(project_dir / "extension" / "manifest.json")
    manifest_file = project_dir / "host" / f"{HOST_NAME}.json"
    manifest_file.write_text(
        json.dumps(build_host_manifest(ext_id, launcher), indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    registry: dict[str, str] = {}
    all_ok = True
    for browser, reg_path in windows_registry_targets(os.environ.get("LOCALAPPDATA")):
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, reg_path) as key:
            winreg.SetValueEx(key, "", 0, winreg.REG_SZ, str(manifest_file))
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, reg_path) as key:
            ok_reg = winreg.QueryValueEx(key, "")[0] == str(manifest_file)
        all_ok = all_ok and ok_reg
        registry[browser] = ("HKCU\\" + reg_path) if ok_reg else "DOĞRULANAMADI"
    print(json.dumps({
        "kip": "kurulum",
        "sonuç": "TAMAM" if all_ok else "KAYIT DOĞRULANAMADI",
        "extension_id": ext_id,
        "agy": agy,
        "launcher": str(launcher),
        "manifest": str(manifest_file),
        "kayit_defteri": registry,
        "chrome_sayfa_profili": profile_state,
        "denetimler": rows,
    }, ensure_ascii=False, indent=2))
    return 0 if all_ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-dir", type=Path, default=DEFAULT_PROJECT_DIR)
    parser.add_argument(
        "--all-browsers",
        action="store_true",
        help="Eski bayrak. Artık varsayılan, kurulu bütün Chromium tarayıcılarına yazılır.",
    )
    parser.add_argument("--kontrol", action="store_true", help="Windows: yalnız ön denetim yap, hiçbir şey yazma")
    args = parser.parse_args()

    if IS_WINDOWS:
        return install_windows(args.project_dir.resolve(), args.kontrol)

    installed: list[str] = []
    profile_state = install_agent_profile(args.project_dir.resolve())
    for target_dir in mac_target_dirs():
        out_file = install_manifest(args.project_dir, target_dir)
        installed.append(str(out_file))

    ext_id = extension_id_from_manifest(args.project_dir / "extension" / "manifest.json")
    print(
        json.dumps(
            {
                "host_name": HOST_NAME,
                "extension_id": ext_id,
                "installed_manifests": installed,
                "chrome_sayfa_profili": profile_state,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
