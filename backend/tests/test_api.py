from conftest import TestingSessionLocal
from app.models import Asset, Department, Location, UserRole


def test_login_rejects_invalid_password(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@example.edu", "password": "wrong-password"},
    )
    assert response.status_code == 401


def test_local_vite_origins_pass_cors_preflight(client):
    response = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://127.0.0.1:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_asset_registration_and_role_protected_endpoint(client, auth_headers):
    payload = {
        "asset_tag": "UT-1001",
        "name": "Workstation",
        "category_id": 1,
        "location_id": 1,
        "status": "available",
        "condition": "good",
    }
    response = client.post("/api/assets", json=payload, headers=auth_headers)
    assert response.status_code == 201
    assert response.json()["asset_tag"] == "UT-1001"
    assert response.json()["category_name"] == "Computing"

    assert client.post("/api/assets", json=payload).status_code == 401


def test_inventory_adjustment_cannot_create_negative_stock(client, auth_headers):
    item = client.post(
        "/api/inventory",
        json={
            "sku": "PAPER-A4",
            "name": "A4 paper",
            "category_id": 1,
            "location_id": 1,
            "quantity": 3,
            "minimum_quantity": 2,
            "unit": "reams",
        },
        headers=auth_headers,
    )
    assert item.status_code == 201
    response = client.post(
        f"/api/inventory/{item.json()['id']}/adjust",
        json={"quantity_change": -4, "reason": "Incorrect count"},
        headers=auth_headers,
    )
    assert response.status_code == 409


def test_dashboard_reads_live_inventory_and_requests(client, auth_headers):
    response = client.get("/api/dashboard", headers=auth_headers)
    assert response.status_code == 200
    assert response.json()["total_assets"] == 0
    assert response.json()["inventory_items"] == 0


def test_departmental_user_cannot_read_or_update_another_departments_asset(client, auth_headers):
    with TestingSessionLocal() as db:
        other_department = Department(name="Other Department")
        db.add(other_department)
        db.flush()
        other_location = Location(name="Other Lab", department_id=other_department.id)
        db.add(other_location)
        db.flush()
        asset = Asset(
            asset_tag="OTHER-001",
            name="Restricted workstation",
            category_id=1,
            location_id=other_location.id,
            department_id=other_department.id,
            status="available",
            condition="good",
        )
        db.add(asset)
        db.commit()
        asset_id = asset.id

    assert client.get("/api/assets", headers=auth_headers).json() == []
    response = client.patch(
        f"/api/assets/{asset_id}",
        json={"name": "Modified by another department"},
        headers=auth_headers,
    )
    assert response.status_code == 404


def test_department_admin_cannot_create_super_admin(client, auth_headers):
    response = client.post(
        "/api/users",
        json={
            "full_name": "Unauthorized Administrator",
            "email": "superadmin@example.edu",
            "password": "Secure-password-123",
            "role": UserRole.SUPER_ADMIN.value,
        },
        headers=auth_headers,
    )
    assert response.status_code == 403


def test_super_admin_can_create_department_and_department_user(client, super_headers):
    department = client.post(
        "/api/departments",
        json={"name": "Engineering"},
        headers=super_headers,
    )
    assert department.status_code == 201
    user = client.post(
        "/api/users",
        json={
            "full_name": "Engineering Administrator",
            "email": "engineering@example.edu",
            "password": "Engineering-password-123",
            "role": "departmental_admin",
            "department_id": department.json()["id"],
        },
        headers=super_headers,
    )
    assert user.status_code == 201
    assert user.json()["role"] == "departmental_admin"
    department_login = client.post(
        "/api/auth/login",
        json={"email": "engineering@example.edu", "password": "Engineering-password-123"},
    )
    department_headers = {"Authorization": f"Bearer {department_login.json()['access_token']}"}
    activities = client.get("/api/activity", headers=department_headers).json()
    assert any("Created department Engineering" in row["details"] for row in activities)
    assert any("Created account for engineering@example.edu" in row["details"] for row in activities)


def test_asset_request_approval_assigns_asset_and_updates_dashboard(client, auth_headers):
    asset = client.post(
        "/api/assets",
        json={
            "asset_tag": "UT-REQ-01",
            "name": "Presentation laptop",
            "category_id": 1,
            "location_id": 1,
        },
        headers=auth_headers,
    )
    request = client.post(
        "/api/requests",
        json={"kind": "asset", "asset_id": asset.json()["id"], "note": "For field work"},
        headers=auth_headers,
    )
    assert request.status_code == 201
    assert client.get("/api/dashboard", headers=auth_headers).json()["pending_requests"] == 1

    reviewed = client.patch(
        f"/api/requests/{request.json()['id']}",
        json={"status": "approved"},
        headers=auth_headers,
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "approved"
    updated_asset = client.get("/api/assets", headers=auth_headers).json()[0]
    assert updated_asset["status"] == "assigned"
    assert updated_asset["assigned_to_id"] == 1
