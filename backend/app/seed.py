from sqlalchemy import select

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import Category, Department, Location, User, UserRole
from app.security import hash_password


def seed() -> None:
    email = settings.seed_admin_email.strip().lower()
    password = settings.seed_admin_password
    if not email or len(password) < 12:
        raise SystemExit("Set SEED_ADMIN_EMAIL and a SEED_ADMIN_PASSWORD of at least 12 characters.")

    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        department = db.scalar(select(Department).where(Department.name == "Administration"))
        if department is None:
            department = Department(name="Administration")
            db.add(department)
            db.flush()
        for name in (
            "Computer Science",
            "Engineering",
            "Medicine",
            "Business Administration",
            "Law",
            "Education",
            "Arts and Humanities",
            "Social Sciences",
            "Natural Sciences",
            "Agriculture",
        ):
            if db.scalar(select(Department).where(Department.name == name)) is None:
                db.add(Department(name=name))
        db.commit()
        for name in ("Computing", "Furniture", "Laboratory", "Office supplies"):
            if db.scalar(select(Category).where(Category.name == name)) is None:
                db.add(Category(name=name))
        for name, building in (("Main Office", "Administration Block"), ("Computer Lab", "Science Block")):
            if db.scalar(select(Location).where(Location.name == name)) is None:
                db.add(Location(name=name, building=building, department_id=department.id))
        if db.scalar(select(User).where(User.email == email)) is None:
            db.add(
                User(
                    full_name="System Administrator",
                    email=email,
                    password_hash=hash_password(password),
                    role=UserRole.SUPER_ADMIN.value,
                    department_id=department.id,
                    is_active=True,
                )
            )
        db.commit()
    print(f"Seeded reference data. Administrator: {email}")


if __name__ == "__main__":
    seed()
