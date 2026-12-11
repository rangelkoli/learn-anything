from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from workspace import reset_engine


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    monkeypatch.setenv("LEARN_ANYTHING_DB", str(tmp_path / "nested" / "test.db"))
    reset_engine()
    with TestClient(main.app) as test_client:
        yield test_client
    reset_engine()


def test_empty_workspace(client: TestClient) -> None:
    response = client.get("/api/workspace")
    assert response.status_code == 200
    assert response.json() == {"projects": [], "threads": []}


def test_project_create_update_and_blank_title(client: TestClient) -> None:
    created = client.post("/api/projects", json={"title": "  Quantum Physics  ", "description": "  Foundations  "})
    assert created.status_code == 201
    project = created.json()
    assert project["title"] == "Quantum Physics"
    assert project["description"] == "Foundations"

    assert client.post("/api/projects", json={"title": "   "}).status_code == 422

    updated = client.patch(f"/api/projects/{project['id']}", json={"title": "  QED  ", "description": "  Photons  "})
    assert updated.status_code == 200
    assert updated.json()["title"] == "QED"
    assert updated.json()["description"] == "Photons"

    assert client.patch(f"/api/projects/{project['id']}", json={"title": "   "}).status_code == 422
    assert client.patch(f"/api/projects/{project['id']}", json={"title": None}).status_code == 422
    assert client.patch("/api/projects/missing", json={"title": "Nope"}).status_code == 404


def test_thread_create_standalone_and_in_project_and_bad_project(client: TestClient) -> None:
    standalone = client.post("/api/threads", json={"title": "   "})
    assert standalone.status_code == 201
    assert standalone.json()["title"] == "New thread"
    assert standalone.json()["projectId"] is None

    bad = client.post("/api/threads", json={"title": "Orphan", "projectId": "does-not-exist"})
    assert bad.status_code == 404

    project = client.post("/api/projects", json={"title": "Biology"}).json()
    in_project = client.post(
        "/api/threads",
        json={
            "title": "Cell respiration",
            "projectId": project["id"],
            "selectedId": "1",
            "exchanges": [
                {"id": "0", "parentId": None, "question": "What is ATP?", "answer": "Energy currency."},
                {"id": "1", "parentId": "0", "question": "Where is it made?", "answer": "Mitochondria."},
            ],
        },
    )
    assert in_project.status_code == 201
    detail = in_project.json()
    assert detail["projectId"] == project["id"]
    assert detail["exchangeCount"] == 2
    assert [ex["id"] for ex in detail["exchanges"]] == ["0", "1"]

    workspace = client.get("/api/workspace").json()
    assert len(workspace["projects"]) == 1
    assert len(workspace["threads"]) == 2
    by_id = {thread["id"]: thread for thread in workspace["threads"]}
    assert by_id[detail["id"]]["exchangeCount"] == 2
    assert by_id[standalone.json()["id"]]["exchangeCount"] == 0


def test_get_thread_ordered_exchanges(client: TestClient) -> None:
    created = client.post(
        "/api/threads",
        json={
            "title": "Branching",
            "exchanges": [
                {"id": "10", "parentId": None, "question": "First", "answer": "A1"},
                {"id": "2", "parentId": "10", "question": "Second", "answer": "A2"},
                {"id": "3", "parentId": "10", "question": "Third", "answer": "A3"},
            ],
        },
    ).json()

    fetched = client.get(f"/api/threads/{created['id']}")
    assert fetched.status_code == 200
    assert [ex["id"] for ex in fetched.json()["exchanges"]] == ["10", "2", "3"]
    assert client.get("/api/threads/missing").status_code == 404


def test_patch_exchanges_idempotent_and_selected_id_preserves_updated_at(client: TestClient) -> None:
    thread = client.post(
        "/api/threads",
        json={
            "title": "Roman Empire",
            "selectedId": "0",
            "exchanges": [{"id": "0", "parentId": None, "question": "Start", "answer": "753 BC"}],
        },
    ).json()

    # Selecting another card should not bump updatedAt.
    selected_only = client.patch(f"/api/threads/{thread['id']}", json={"selectedId": None})
    assert selected_only.status_code == 200
    assert selected_only.json()["selectedId"] is None
    assert selected_only.json()["updatedAt"] == thread["updatedAt"]

    # Replacing exchanges updates exchangeCount and bumps updatedAt.
    new_exchanges = [
        {"id": "0", "parentId": None, "question": "Start", "answer": "753 BC"},
        {"id": "1", "parentId": "0", "question": "Peak?", "answer": "117 AD"},
    ]
    replaced = client.patch(
        f"/api/threads/{thread['id']}",
        json={"selectedId": "1", "exchanges": new_exchanges},
    )
    assert replaced.status_code == 200
    assert replaced.json()["exchangeCount"] == 2
    assert replaced.json()["selectedId"] == "1"
    assert replaced.json()["updatedAt"] >= thread["updatedAt"]

    # Re-sending the exact same exchanges replaces idempotently without duplicating rows.
    again = client.patch(f"/api/threads/{thread['id']}", json={"exchanges": new_exchanges})
    assert again.status_code == 200
    assert again.json()["exchangeCount"] == 2
    assert len(again.json()["exchanges"]) == 2


def test_patch_project_id_null_vs_omitted(client: TestClient) -> None:
    project = client.post("/api/projects", json={"title": "Math"}).json()
    thread = client.post("/api/threads", json={"title": "Calculus", "projectId": project["id"]}).json()

    # Omitting projectId keeps it in its project.
    renamed = client.patch(f"/api/threads/{thread['id']}", json={"title": "Linear Algebra"})
    assert renamed.status_code == 200
    assert renamed.json()["projectId"] == project["id"]
    assert renamed.json()["title"] == "Linear Algebra"

    # Explicit null moves it to standalone.
    detached = client.patch(f"/api/threads/{thread['id']}", json={"projectId": None})
    assert detached.status_code == 200
    assert detached.json()["projectId"] is None

    # Moving to nonexistent project fails 404.
    assert client.patch(f"/api/threads/{thread['id']}", json={"projectId": "nope"}).status_code == 404
    assert client.patch(f"/api/threads/{thread['id']}", json={"title": "  "}).status_code == 422


def test_delete_project_preserves_threads_and_delete_thread_cascades(client: TestClient) -> None:
    project = client.post("/api/projects", json={"title": "History"}).json()
    thread = client.post(
        "/api/threads",
        json={
            "title": "Bronze Age",
            "projectId": project["id"],
            "exchanges": [{"id": "0", "parentId": None, "question": "When?", "answer": "3300 BC"}],
        },
    ).json()

    deleted_project = client.delete(f"/api/projects/{project['id']}")
    assert deleted_project.status_code == 204
    assert client.delete(f"/api/projects/{project['id']}").status_code == 404

    fetched = client.get(f"/api/threads/{thread['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["projectId"] is None
    assert fetched.json()["exchangeCount"] == 1

    deleted_thread = client.delete(f"/api/threads/{thread['id']}")
    assert deleted_thread.status_code == 204
    assert client.get(f"/api/threads/{thread['id']}").status_code == 404
    assert client.delete(f"/api/threads/{thread['id']}").status_code == 404
    assert client.get("/api/workspace").json() == {"projects": [], "threads": []}
