import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parents[1]))
from app.optimizer import Problem, solve  # noqa: E402
from app.main import app  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


def problem():
    return {"incidents": [{"id": "a", "latitude": 0, "longitude": 0}, {"id": "b", "latitude": .6, "longitude": 0}], "ambulances": [{"id": "one", "latitude": .25, "longitude": 0}, {"id": "two", "latitude": -.35, "longitude": 0}], "hospitals": [{"id": "bed", "latitude": .3, "longitude": 0, "capacity": 2}]}


def test_joint_allocation_avoids_greedy_trap():
    result = solve(Problem(**problem()))
    assert result["optimal"]
    assert len(result["assignments"]) == 2
    assert result["baseline"]["assigned"] == 1
    assert len({a["ambulanceId"] for a in result["assignments"]}) == 2


def test_capacity_and_priority_are_respected():
    data = problem()
    data["hospitals"][0]["capacity"] = 1
    data["incidents"][1]["priority"] = 3
    result = solve(Problem(**data))
    assert len(result["assignments"]) == 1
    assert result["assignments"][0]["incidentId"] == "b"


def test_incompatible_specialty_stays_unassigned():
    data = problem()
    for incident in data["incidents"]:
        incident["requirement"] = "CARDIAC"
    result = solve(Problem(**data))
    assert result["assignments"] == []
    assert len(result["unassigned"]) == 2


def test_empty_network_has_no_invented_resources():
    result = solve(Problem(incidents=[], ambulances=[], hospitals=[]))
    assert result["assignments"] == []
    assert result["distanceKm"] == 0


def test_service_requires_internal_auth(monkeypatch):
    monkeypatch.setenv("INTELLIGENCE_TOKEN", "test-optimizer-token")
    client = TestClient(app)
    assert client.post('/optimize', json=problem()).status_code == 401
    response = client.post('/optimize', json=problem(), headers={"X-Internal-Token": "test-optimizer-token"})
    assert response.status_code == 200
    assert len(response.json()["assignments"]) == 2
