"""The site check must never stay silent or block by mistake (checksite.py); the browser part runs in the workflow."""
import pytest

pytest.importorskip("playwright")
import checksite  # noqa: E402
import notify  # noqa: E402


def _report(monkeypatch, open_issues, ok, live):
    calls = []
    monkeypatch.setattr(notify, "gh", lambda *a, input_text=None: calls.append((a[:2], input_text)) or open_issues)
    checksite.report(ok, "de Lijst blijft leeg", live)
    return [c[0] for c in calls], " ".join(c[1] or "" for c in calls)


def test_report(monkeypatch):
    steps, text = _report(monkeypatch, "[]", False, False)
    assert steps == [("issue", "list"), ("label", "create"), ("issue", "create")] and "niet** live gezet" in text
    assert _report(monkeypatch, '[{"number": 7}]', False, True)[0] == [("issue", "list"), ("issue", "comment")]
    assert _report(monkeypatch, '[{"number": 7}]', True, False)[0] == [("issue", "list")]                         # only the real site closes it
    assert _report(monkeypatch, '[{"number": 7}]', True, True)[0] == [("issue", "list"), ("issue", "close")]
