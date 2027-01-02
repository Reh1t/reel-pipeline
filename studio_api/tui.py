"""Approvals inbox in the terminal: every project, its state, its policy verdicts and recent audit events.

    uv run python -m studio_api.tui

A second surface over the same service as the HTTP API and the MCP server. It does not approve: approval is a
person's click on the API's approve page (or an agent's under their delegation), so `a` opens that page in the
browser (the API must be running).
"""

from __future__ import annotations

import urllib.request
import webbrowser
from typing import ClassVar

import yaml
from textual.app import App, ComposeResult
from textual.binding import BindingType
from textual.containers import VerticalScroll
from textual.widgets import DataTable, Footer, Header, Static

from studio_api.models import ProjectState
from studio_api.service import API_PORT, Service, approve_url, projects_dir, studio_error
from studio_api.store import Refused

RECENT = 8  # audit events shown for the highlighted project
START_API = "uv run python -m studio_api.app"


def api_up() -> bool:
    """Is the studio API (which serves the approve page) answering? Same check as review.mjs."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{API_PORT}/api/projects", timeout=1.5) as r:
            return bool(r.status == 200)
    except OSError:
        return False


class Inbox(App[None]):
    TITLE = "NollaFrame studio: approvals inbox"
    CSS = "DataTable { height: 40%; } #detail { padding: 0 1; }"
    BINDINGS: ClassVar[list[BindingType]] = [
        ("a", "open_approve", "Open approve page"),
        ("r", "refresh", "Refresh"),
        ("q", "quit", "Quit"),
    ]

    def __init__(self, service: Service) -> None:
        super().__init__()
        self.service = service

    def compose(self) -> ComposeResult:
        yield Header()
        yield DataTable(cursor_type="row", zebra_stripes=True)
        with VerticalScroll():  # tab to it and scroll when the events don't fit
            yield Static(id="detail", markup=False)  # rule details and reasons are data, not markup
        yield Footer()

    def on_mount(self) -> None:
        self.query_one(DataTable).add_columns("project", "state")
        self.action_refresh()

    def action_refresh(self) -> None:
        table = self.query_one(DataTable)
        table.clear()
        waiting_first = sorted(self.service.list_projects(), key=lambda p: p.state != ProjectState.IN_REVIEW)
        for p in waiting_first:
            table.add_row(p.slug, p.state.value, key=p.slug)
        self.show(self.selected())

    def selected(self) -> str | None:
        table = self.query_one(DataTable)
        if not table.row_count:
            return None
        return str(table.coordinate_to_cell_key(table.cursor_coordinate).row_key.value)

    def on_data_table_row_highlighted(self, event: DataTable.RowHighlighted) -> None:
        self.show(str(event.row_key.value))

    def show(self, slug: str | None) -> None:
        self.query_one("#detail", Static).update(self.describe(slug) if slug else "No projects yet.")

    def describe(self, slug: str) -> str:
        try:
            state = self.service.store.state(slug)
            policy = None if self.service.kind(slug) != "storyboard" else self.service.explain_policy(slug)
            log = self.service.get_events(slug)
            notes = self.service.get_plan(slug).warnings if self.service.kind(slug) == "plan" else []
        except (Refused, ValueError) as exc:  # e.g. a storyboard that no longer parses: say so, stay open
            return f"{slug}: {studio_error(exc)}"
        except yaml.YAMLError as exc:  # policy.yaml mid-edit: every project shows it, the inbox stays open
            return f"{slug}: policy.yaml does not parse: {exc}"
        lines = [f"{slug}: {state.value}"]
        if state == ProjectState.IN_REVIEW:
            lines.append(f"waiting for your click: {approve_url(slug)}  (press a)")
        if notes:
            lines += ["", "warnings", *(f"  {note}" for note in notes)]
        if policy:
            lines += ["", f"policy v{policy.policy_version}"]
            lines += [
                f"  {v.verdict:5} {v.rule_id}  {v.subject}  {v.detail}".rstrip() for v in policy.verdicts
            ]
        else:
            kind = self.service.kind(slug)
            what = (
                "plan: the policy does not check its say lines yet" if kind == "plan" else "image storyboard"
            )
            lines += ["", f"{what}: no policy checks, look at it yourself"]
        lines += ["", f"recent events ({'chain ok' if log.chain_ok else 'CHAIN BROKEN'})"]
        if not log.events:
            lines.append("  none yet")
        for e in log.events[-RECENT:]:
            mark = "" if e.accepted else f"  refused: {e.reason}"
            lines.append(f"  {e.at[:19]}  {e.actor}/{e.surface}  {e.command}  -> {e.state_after}{mark}")
        return "\n".join(lines)

    def action_open_approve(self) -> None:
        slug = self.selected()
        if slug is None:
            return
        if self.service.store.state(slug) != ProjectState.IN_REVIEW:
            self.notify(f"{slug} is not waiting for approval", severity="warning")
        elif not api_up():
            self.notify(f"The approve page needs the studio API. Start it: {START_API}", severity="warning")
        elif webbrowser.open(approve_url(slug)):
            self.notify(f"Opened the approve page for {slug}")
        else:
            self.notify(f"No browser opened. Open it yourself: {approve_url(slug)}", severity="warning")


def main() -> None:
    Inbox(Service(projects_dir())).run()


if __name__ == "__main__":
    main()
