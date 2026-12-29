"""Email, used only for password reset links. Any mail provider that speaks SMTP works; nothing is sent until it is set up.

SMTP_HOST, SMTP_PORT (587, or 465 for TLS from the start), SMTP_USER, SMTP_PASSWORD, MAIL_FROM, and SITE_URL, the address of the page.
For testing, MAIL_OUTBOX is a folder that receives the emails as files instead. It is refused in production.
"""
from __future__ import annotations

import os
import smtplib
import ssl
import time
import uuid
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from pathlib import Path
from urllib.parse import urlsplit

LOCAL = ("127.0.0.1", "localhost", "::1")
_get = lambda k: os.getenv(k, "").strip()  # noqa: E731


def ready() -> bool:
    return bool(_get("SITE_URL") and (_get("MAIL_OUTBOX") or (_get("SMTP_HOST") and _get("MAIL_FROM"))))


def check():
    """Stop at the start instead of failing when the first person needs a link."""
    production = os.getenv("DIET_ENV", "dev") == "production"
    if not any(_get(k) for k in ("SMTP_HOST", "MAIL_FROM", "MAIL_OUTBOX", "SITE_URL")):
        return
    if not ready():
        raise RuntimeError("Email is only partly set up: SMTP_HOST, MAIL_FROM and SITE_URL belong together")
    site = urlsplit(_get("SITE_URL"))
    if site.scheme not in ("http", "https") or not site.netloc:
        raise RuntimeError("SITE_URL must be a full address, such as https://example.com")
    if production and site.scheme != "https":
        raise RuntimeError("SITE_URL must start with https in production, because reset links open an account")
    if production and _get("MAIL_OUTBOX"):
        raise RuntimeError("MAIL_OUTBOX is only for testing: it would leave reset links in files")


def reset_link(token: str) -> str:
    # The address comes from the settings, never from the request, so nobody can point the link at another site.
    # The token sits after the #, which browsers do not send, so it stays out of server logs.
    return f"{_get('SITE_URL').rstrip('/')}/#/reset/{token}"


def deliver(to: str, subject: str, text: str):
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = _get("MAIL_FROM") or "test@localhost", to, subject
    m["Date"], m["Message-ID"] = formatdate(), make_msgid(domain=parseaddr(m["From"])[1].rpartition("@")[2] or "localhost")  # missing ones look like spam
    m.set_content(text, cte="7bit")  # keeps the link in one piece
    if box := _get("MAIL_OUTBOX"):
        Path(box).mkdir(parents=True, exist_ok=True, mode=0o700)
        (Path(box) / f"{time.time():.3f}-{uuid.uuid4().hex[:6]}.eml").write_bytes(m.as_bytes())
        return
    host, port, tls = _get("SMTP_HOST"), int(_get("SMTP_PORT") or 587), ssl.create_default_context()
    with smtplib.SMTP_SSL(host, port, timeout=20, context=tls) if port == 465 else smtplib.SMTP(host, port, timeout=20) as s:
        if port != 465 and host not in LOCAL:
            s.starttls(context=tls)
        if _get("SMTP_USER"):
            s.login(_get("SMTP_USER"), _get("SMTP_PASSWORD"))
        s.send_message(m, to_addrs=[to])
