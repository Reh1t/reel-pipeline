"""The approvals inbox in the terminal, driven headless with Textual's run_test. It reads the same service as
the HTTP API and the MCP server, and never approves: `a` only opens the approve page for a person."""

import asyncio
import inspect
import shutil
from collections.abc import Awaitable, Callable
from pathlib import Path

import pytest
from textual.pilot import Pilot
from textual.widgets import DataTable, Static

import studio_api.tui
from studio_api.service import Service, approve_url
from studio_api.tui import Inbox

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
WAITING = "tally-two"

pytestmark = pytest.mark.skipif(
    shutil.which("node") is None, reason="the policy and approval checks run in node"
)


@pytest.fixture
def service(tmp_path: Path) -> Service:
    shutil.copytree(FIXTURE, tmp_path / "tally-demo")
    shutil.copytree(FIXTURE, tmp_path / WAITING)
    s = Service(tmp_path)
    s.request_approval(WAITING, "agent", "mcp")
    return s


@pytest.fixture
def opened(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    pages: list[str] = []
    monkeypatch.setattr(studio_api.tui.webbrowser, "open", lambda url: pages.append(url) or True)
    monkeypatch.setattr(studio_api.tui, "api_up", lambda: True)
    return pages


def drive(app: Inbox, steps: Callable[[Pilot[None]], Awaitable[None]]) -> list[str]:
    said: list[str] = []

    async def go() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            app.notify = lambda message, **kw: said.append(message)  # type: ignore[method-assign]
            await pilot.pause()
            await steps(pilot)
            await pilot.pause()

    asyncio.run(go())
    return said


def rows(app: Inbox) -> list[list[object]]:
    table = app.query_one(DataTable)
    return [table.get_row_at(i) for i in range(table.row_count)]


def detail(app: Inbox) -> str:
    return str(app.query_one("#detail", Static).content)


def test_projects_waiting_for_approval_come_first(service: Service) -> None:
    app = Inbox(service)

    async def look(pilot: Pilot[None]) -> None:
        assert [r[:2] for r in rows(app)] == [[WAITING, "in_review"], ["tally-demo", "drafting"]]

    drive(app, look)


def test_the_highlighted_project_shows_its_verdicts_and_recent_events(service: Service) -> None:
    app = Inbox(service)

    async def look(pilot: Pilot[None]) -> None:
        text = detail(app)
        assert "policy v1" in text and "claims.must_cite_research" in text  # every rule, passes included
        assert "submit_for_review" in text and "agent/mcp" in text and "chain ok" in text
        assert approve_url(WAITING) in text
        await pilot.press("down")
        await pilot.pause()
        assert "recent events (chain ok)\n  none yet" in detail(app)

    drive(app, look)


def test_a_broken_storyboard_is_reported_not_fatal(service: Service) -> None:
    (service.root / WAITING / "storyboard.json").write_text("{ not json", "utf8")
    app = Inbox(service)

    async def look(pilot: Pilot[None]) -> None:
        assert "INVALID" in detail(app)  # the inbox stays open; the other project still shows
        await pilot.press("down")
        await pilot.pause()
        assert "policy v1" in detail(app)

    drive(app, look)


def test_a_broken_policy_file_is_reported_not_fatal(service: Service, tmp_path: Path) -> None:
    bad = tmp_path / "policy.yaml"
    bad.write_text("rules: [", "utf8")
    app = Inbox(Service(service.root, policy_path=bad))

    async def look(pilot: Pilot[None]) -> None:
        assert "policy.yaml does not parse" in detail(app)
        await pilot.press("down", "r")  # still running
        await pilot.pause()
        assert "policy.yaml does not parse" in detail(app)

    drive(app, look)


def test_a_opens_the_approve_page_and_approves_nothing(service: Service, opened: list[str]) -> None:
    app = Inbox(service)
    drive(app, lambda pilot: pilot.press("a"))
    assert opened == [approve_url(WAITING)]
    assert service.store.state(WAITING) == "in_review"  # still waiting for the person's click
    assert not (service.root / WAITING / "approval.json").exists()


def test_nothing_to_approve_on_a_project_not_in_review(service: Service, opened: list[str]) -> None:
    app = Inbox(service)

    async def steps(pilot: Pilot[None]) -> None:
        await pilot.press("down", "a")

    said = drive(app, steps)
    assert opened == [] and any("not waiting for approval" in s for s in said)


def test_without_the_api_it_says_how_to_start_it(
    service: Service, opened: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(studio_api.tui, "api_up", lambda: False)
    said = drive(Inbox(service), lambda pilot: pilot.press("a"))
    assert opened == [] and any("python -m studio_api.app" in s for s in said)


def test_refresh_picks_up_a_new_request(service: Service) -> None:
    app = Inbox(service)

    async def steps(pilot: Pilot[None]) -> None:
        service.request_approval("tally-demo", "agent", "mcp")
        await pilot.press("r")
        await pilot.pause()
        assert {r[0]: r[1] for r in rows(app)}["tally-demo"] == "in_review"

    drive(app, steps)


def test_when_no_browser_opens_it_gives_the_url(
    service: Service, opened: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(studio_api.tui.webbrowser, "open", lambda url: False)
    said = drive(Inbox(service), lambda pilot: pilot.press("a"))
    assert any("No browser opened" in s and approve_url(WAITING) in s for s in said)


def test_a_refused_command_and_a_broken_chain_are_shown(service: Service) -> None:
    with pytest.raises(Exception, match="may not"):
        service.approve(WAITING, "", "", "agent", "mcp")  # refused, and logged
    app = Inbox(service)

    async def look(pilot: Pilot[None]) -> None:
        assert "refused:" in detail(app) and "chain ok" in detail(app)
        log = service.root / WAITING / "events.jsonl"
        log.write_text(log.read_text("utf8").replace("agent", "human", 1), "utf8")  # history edited by hand
        await pilot.press("r")
        await pilot.pause()
        assert "CHAIN BROKEN" in detail(app)

    drive(app, look)


def test_an_empty_projects_folder(tmp_path: Path, opened: list[str]) -> None:
    app = Inbox(Service(tmp_path))

    async def steps(pilot: Pilot[None]) -> None:
        assert detail(app) == "No projects yet."
        await pilot.press("a")

    drive(app, steps)
    assert opened == []


class Answer:
    def __init__(self, status: int) -> None:
        self.status = status

    def __enter__(self) -> "Answer":
        return self

    def __exit__(self, *exc: object) -> None:
        return None


@pytest.mark.parametrize(
    ("answer", "up"), [(Answer(200), True), (Answer(503), False), (OSError("refused"), False)]
)
def test_api_up_asks_the_api(answer: object, up: bool, monkeypatch: pytest.MonkeyPatch) -> None:
    def urlopen(url: str, timeout: float) -> object:
        assert url.endswith(":4318/api/projects")
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(studio_api.tui.urllib.request, "urlopen", urlopen)
    assert studio_api.tui.api_up() is up


def test_the_inbox_never_approves() -> None:
    """Approval is a person's click on the approve page (ADR-0002). The inbox may only open that page."""
    source = inspect.getsource(studio_api.tui)
    assert ".approve(" not in source and "approval.json" not in source
