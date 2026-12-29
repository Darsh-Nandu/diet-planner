"""Forgotten passwords: the link, who may learn what from it, and how it is sent."""
import re
import socketserver
import threading

import pytest

from app import mail

NEW = "a brand new pass 9"
MAIL = ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM", "MAIL_OUTBOX", "SITE_URL", "DIET_ENV")


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    for k in MAIL:
        monkeypatch.delenv(k, raising=False)


@pytest.fixture
def sent(monkeypatch, tmp_path):
    monkeypatch.setenv("SITE_URL", "https://thali.example/")
    monkeypatch.setenv("MAIL_OUTBOX", str(tmp_path / "out"))
    got = []
    monkeypatch.setattr(mail, "deliver", lambda to, subject, text: got.append((to, subject, text)))
    return got


def ask(client, email="a@example.test", **k):
    return client.post("/auth/forgot", json={"email": email}, **k)


def token(sent):
    return re.search(r"https://thali\.example/#/reset/([\w-]{40,})\s", sent[-1][2]).group(1)


def login(client, password):
    return client.post("/auth/login", json={"email": "a@example.test", "password": password}).status_code


def test_a_forgotten_password_can_be_replaced_once(client, sent):
    other = client.post("/auth/login", json={"email": "a@example.test", "password": "correct horse 1"}).json()["token"]
    assert ask(client, "  A@Example.test ").status_code == 202
    assert sent[0][0] == "A@Example.test"
    t = token(sent)
    assert client.post("/auth/reset", json={"token": t, "password": "short"}).status_code == 422  # and the link still works
    r = client.post("/auth/reset", json={"token": t, "password": NEW})
    assert r.status_code == 200, r.text
    # Every older sign-in ends, in case someone else had the password. The new one works, and nothing is lost.
    for old in (other, client.headers["Authorization"].removeprefix("Bearer ")):
        assert client.get("/me/export", headers={"Authorization": f"Bearer {old}"}).status_code == 401
    assert client.get("/me/export", headers={"Authorization": f"Bearer {r.json()['token']}"}).status_code == 200
    assert (login(client, "correct horse 1"), login(client, NEW)) == (401, 200)
    again = client.post("/auth/reset", json={"token": t, "password": "yet another pass 1"})
    assert again.status_code == 410 and again.json()["error"]["code"] == "link_used"
    assert login(client, NEW) == 200


def test_reset_never_says_whether_an_account_exists(client, sent):
    here, away = ask(client), ask(client, "nobody@example.test")
    assert (here.status_code, here.json()) == (away.status_code, away.json())
    assert [m[0] for m in sent] == ["a@example.test"]
    # The limit is the same for both too, so it gives nothing away.
    for who in ("a@example.test", "nobody@example.test"):
        assert [ask(client, who).status_code for _ in range(3)] == [202, 202, 429]
    assert len(sent) == 3


def test_reset_links_expire_and_end_together(client, svc, sent, monkeypatch):
    ask(client); first = token(sent)
    ask(client); second = token(sent)
    assert client.post("/auth/reset", json={"token": first, "password": NEW}).status_code == 200
    assert client.post("/auth/reset", json={"token": second, "password": "yet another pass 1"}).status_code == 410
    ask(client); late = token(sent)
    import app.store as store
    now = store.time.time()
    monkeypatch.setattr(store.time, "time", lambda: now + store.RESET_MINUTES * 60 + 1)
    assert client.post("/auth/reset", json={"token": late, "password": "yet another pass 1"}).status_code == 410
    assert login(client, NEW) == 200


def test_reset_tokens_are_not_readable_in_the_database_and_go_with_the_account(client, svc, sent):
    import sqlalchemy as sa

    from app.store import resets
    ask(client); t = token(sent)
    rows = lambda: svc.store.engine.connect().execute(sa.select(resets)).all()  # noqa: E731
    assert len(rows()) == 1 and t not in str(rows())
    assert client.request("DELETE", "/me", json={"confirm": "DELETE"}).status_code == 204
    assert rows() == []
    assert client.post("/auth/reset", json={"token": t, "password": NEW}).status_code == 410


def test_reset_link_ignores_the_address_in_the_request(client, sent):
    ask(client, headers={"Host": "evil.example", "X-Forwarded-Host": "evil.example", "Origin": "https://evil.example"})
    assert "evil" not in sent[0][2] and token(sent)


def test_reset_says_plainly_when_email_is_not_set_up(client):
    r = ask(client)
    assert r.status_code == 503 and r.json()["error"]["code"] == "mail_off"
    assert client.get("/ready").json()["mail"].startswith("off")


def test_a_mail_failure_is_not_shown_and_logs_no_address(client, sent, monkeypatch, caplog):
    def broken(*_):
        raise OSError("could not reach a@example.test")
    monkeypatch.setattr(mail, "deliver", broken)
    assert ask(client).status_code == 202
    assert "reset email" in caplog.text and "example.test" not in caplog.text


@pytest.mark.parametrize("env", [
    {"SMTP_HOST": "smtp.example"},  # half set up
    {"SMTP_HOST": "smtp.example", "MAIL_FROM": "hi@thali.example", "SITE_URL": "thali.example"},
    {"SMTP_HOST": "smtp.example", "MAIL_FROM": "hi@thali.example", "SITE_URL": "http://thali.example", "DIET_ENV": "production"},
    {"MAIL_OUTBOX": "out", "SITE_URL": "https://thali.example", "DIET_ENV": "production"},  # links in a file are for testing only
])
def test_wrong_mail_settings_stop_the_start(monkeypatch, env):
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    with pytest.raises(RuntimeError):
        mail.check()


def test_mail_really_leaves_over_smtp(monkeypatch):
    lines = []

    class Smtp(socketserver.StreamRequestHandler):
        def handle(self):
            say = lambda t: self.wfile.write(t.encode() + b"\r\n")  # noqa: E731
            say("220 hi")
            body = False
            for raw in self.rfile:
                line = raw.decode().rstrip("\r\n")
                lines.append(line)
                if body:
                    if line == ".":
                        body = False
                        say("250 ok")
                elif line.upper() == "DATA":
                    body = True
                    say("354 go")
                elif line.upper() == "QUIT":
                    return say("221 bye")
                else:
                    say("250 ok")
    with socketserver.TCPServer(("127.0.0.1", 0), Smtp) as srv:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        for k, v in {"SMTP_HOST": "127.0.0.1", "SMTP_PORT": str(srv.server_address[1]), "MAIL_FROM": "Thali <hi@thali.example>", "SITE_URL": "https://thali.example"}.items():
            monkeypatch.setenv(k, v)
        mail.check()
        link = mail.reset_link("x" * 43)
        mail.deliver("a@example.test", "New password", f"Open this:\n\n{link}\n")
        srv.shutdown()
    assert "rcpt TO:<a@example.test>" in lines and link in lines


def test_smtp_over_the_internet_always_uses_tls(monkeypatch):
    did = []

    class Fake:
        def __init__(self, *a, **k): did.append("open")
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def starttls(self, context): did.append("tls" if context.check_hostname else "weak")
        def login(self, u, p): did.append("login")
        def send_message(self, m, **k): did.append("send")
    monkeypatch.setattr(mail.smtplib, "SMTP", Fake)
    for k, v in {"SMTP_HOST": "smtp.example", "SMTP_USER": "u", "SMTP_PASSWORD": "p", "MAIL_FROM": "hi@thali.example", "SITE_URL": "https://thali.example"}.items():
        monkeypatch.setenv(k, v)
    mail.deliver("a@example.test", "s", "t")
    assert did == ["open", "tls", "login", "send"]
