from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"service": "intelligence", "status": "ok", "phase": 0}


def test_advanced_features_are_absent():
    assert client.post("/dispatch", json={}).status_code == 404
