import os

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["JWT_SECRET_KEY"] = "test-key-not-for-production-1234567890"

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.testclient import TestClient

from app.database import Base, get_db
from app.main import app
from app.models import Category, Department, Location, User, UserRole
from app.security import hash_password

test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False)


def override_get_db():
    with TestingSessionLocal() as db:
        yield db


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture()
def client():
    Base.metadata.create_all(bind=test_engine)
    with TestingSessionLocal() as db:
        department = Department(name="Test Department")
        category = Category(name="Computing")
        location = Location(name="Lab", building="Block A")
        db.add_all([department, category, location])
        db.flush()
        location.department_id = department.id
        db.add(
            User(
                full_name="Test Admin",
                email="admin@example.edu",
                password_hash=hash_password("Good-password-123"),
                role=UserRole.DEPARTMENTAL_ADMIN.value,
                department_id=department.id,
                is_active=True,
            )
        )
        db.add(
            User(
                full_name="Platform Admin",
                email="kingyomi50@gmail.com",
                password_hash=hash_password("Platform-password-123"),
                role=UserRole.SUPER_ADMIN.value,
                department_id=None,
                is_active=True,
            )
        )
        db.commit()
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture()
def auth_headers(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@example.edu", "password": "Good-password-123"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture()
def super_headers(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "kingyomi50@gmail.com", "password": "Platform-password-123"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}
