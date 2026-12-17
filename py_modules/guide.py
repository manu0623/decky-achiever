"""Gemini achievement guide backend (moved from Achievement Guide plugin).

Pure standard library. Reads/writes only the paths given to GuideStore.
"""

from __future__ import annotations

import asyncio
import json
import os
import socket
import ssl
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
DEFAULT_MODEL = "gemini-3.5-flash-lite"
FALLBACK_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
]
RETRYABLE_STATUS = {400, 404, 429, 503}
REQUEST_TIMEOUT = 20
_SSL_CONTEXT: Optional[ssl.SSLContext] = None

SYSTEM_INSTRUCTION = (
    "You are an achievement guide helper for Steam games. "
    "Give a direct, accurate answer on how to unlock the achievement. "
    "Use at most 4 short numbered steps. Name the location, item, or action. "
    "Do not invent facts. If you are unsure, say so in one short sentence and say what the player should check. "
    "Reply in English. Plain text only."
)


class GeminiError(Exception):
    def __init__(self, message: str, status: Optional[int] = None):
        super().__init__(message)
        self.status = status


def build_user_prompt(game: str, achievement: str, description: str = "") -> str:
    lines = [f"Game: {game}", f"Achievement: {achievement}"]
    description = (description or "").strip()
    if description:
        lines.append(f"Steam description: {description}")
    else:
        lines.append("Steam description: No description (the achievement is hidden)")
    lines.append("Platform: Steam (Steam Deck)")
    return "\n".join(lines)


def _get_ssl_context() -> ssl.SSLContext:
    """Decky's Python has no default CA path, so load a certificate bundle explicitly."""
    global _SSL_CONTEXT
    if _SSL_CONTEXT is not None:
        return _SSL_CONTEXT

    candidates: List[str] = []
    try:
        import certifi  # type: ignore

        candidates.append(certifi.where())
    except Exception:
        pass
    candidates.extend(
        [
            "/etc/ssl/certs/ca-certificates.crt",
            "/etc/ssl/cert.pem",
            "/usr/lib/python3.14/site-packages/certifi/cacert.pem",
        ]
    )
    for bundle in candidates:
        try:
            if bundle and os.path.exists(bundle):
                _SSL_CONTEXT = ssl.create_default_context(cafile=bundle)
                return _SSL_CONTEXT
        except Exception:
            continue
    _SSL_CONTEXT = ssl.create_default_context()
    return _SSL_CONTEXT


def _post_json(url: str, api_key: str, payload: Dict[str, Any], timeout: int) -> Dict[str, Any]:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout, context=_get_ssl_context()) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        raise GeminiError(f"Gemini API error {exc.code}: {detail[:300]}", exc.code) from exc
    except (urllib.error.URLError, TimeoutError, socket.timeout, OSError) as exc:
        raise GeminiError(f"Could not reach Gemini: {exc}") from exc


def ask_gemini(
    api_key: str,
    game: str,
    achievement: str,
    description: str = "",
    preferred_model: Optional[str] = None,
    timeout: int = REQUEST_TIMEOUT,
) -> Dict[str, Any]:
    models: List[str] = []
    for model in [preferred_model, *FALLBACK_MODELS]:
        if model and model not in models:
            models.append(model)

    prompt = build_user_prompt(game, achievement, description)
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1024},
    }

    errors: List[str] = []
    for model in models:
        try:
            data = _post_json(f"{API_BASE}/models/{model}:generateContent", api_key, payload, timeout)
        except GeminiError as exc:
            errors.append(f"{model}: {exc}")
            if exc.status is None or exc.status in RETRYABLE_STATUS:
                continue
            raise
        parts = (data.get("candidates") or [{}])[0].get("content", {}).get("parts") or []
        text = "".join(str(part.get("text", "")) for part in parts if isinstance(part, dict)).strip()
        if text:
            return {"answer": text, "model": model, "usage": data.get("usageMetadata", {})}
        errors.append(f"{model}: empty answer")

    raise GeminiError("Gemini did not answer. " + " | ".join(errors[-2:]))


def _read_json(path: Path, default: Any) -> Any:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, type(default)) else default
    except Exception:
        return default


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    with open(temp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
    os.replace(temp, path)


class GuideStore:
    def __init__(self, settings_path: Path, cache_path: Path, log: Optional[Callable[[str], None]] = None) -> None:
        self.settings_path = Path(settings_path)
        self.cache_path = Path(cache_path)
        self.log = log or (lambda message: None)
        self._settings: Dict[str, Any] = {}
        self._cache: Dict[str, Any] = {}

    def load(self) -> None:
        self._settings = _read_json(self.settings_path, {})
        self._cache = _read_json(self.cache_path, {})

    def get_settings(self) -> Dict[str, Any]:
        return {
            "has_key": bool((self._settings.get("api_key") or "").strip()),
            "model": self._settings.get("model") or DEFAULT_MODEL,
        }

    def save_settings(self, api_key: str = "", model: str = "") -> Dict[str, Any]:
        api_key = (api_key or "").strip()
        model = (model or "").strip()
        if api_key:
            self._settings["api_key"] = api_key
        if model:
            self._settings["model"] = model
        _write_json(self.settings_path, self._settings)
        return self.get_settings()

    async def ask_guide(
        self,
        appid: int,
        achievement_id: str,
        game: str,
        achievement: str,
        description: str = "",
        refresh: bool = False,
    ) -> Dict[str, Any]:
        appid = int(appid)
        cache_key = f"{appid}:{achievement_id or achievement}"
        if not refresh and cache_key in self._cache:
            entry = dict(self._cache[cache_key])
            entry["ok"] = True
            entry["cached"] = True
            return entry

        api_key = (self._settings.get("api_key") or "").strip()
        if not api_key:
            return {
                "ok": False,
                "cached": False,
                "error": "No Gemini API key is set. Open Settings at the bottom of this panel and add one.",
            }

        model = self._settings.get("model") or DEFAULT_MODEL
        try:
            result = await asyncio.to_thread(ask_gemini, api_key, game, achievement, description, model)
        except GeminiError as exc:
            self.log(f"Gemini request failed: {exc}")
            return {"ok": False, "cached": False, "error": str(exc)}
        except Exception as exc:
            self.log(f"Unexpected Gemini error: {exc}")
            return {"ok": False, "cached": False, "error": f"Unexpected error: {exc}"}

        entry = {
            "ok": True,
            "cached": False,
            "answer": result["answer"],
            "model": result["model"],
            "game": game,
            "achievement": achievement,
            "ts": int(time.time()),
        }
        self._cache[cache_key] = entry
        try:
            _write_json(self.cache_path, self._cache)
        except Exception as exc:
            self.log(f"Could not save cache: {exc}")
        return entry
