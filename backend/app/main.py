from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import false, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.database import Base, engine, get_db
from app.dependencies import get_current_user, require_admin_principal, require_roles
from app.models import (
    ActivityLog,
    Asset,
    AssetCondition,
    AssetRequest,
    AssetStatus,
    Category,
    Department,
    InventoryItem,
    Location,
    RequestKind,
    RequestStatus,
    StockTransaction,
    User,
    UserRole,
)
from app.schemas import (
    ActivityRead,
    AssetCreate,
    AssetRead,
    AssetUpdate,
    DashboardRead,
    DepartmentCreate,
    DepartmentRead,
    InventoryCreate,
    InventoryRead,
    LoginRequest,
    RegisterRequest,
    LocationCreate,
    RequestCreate,
    RequestRead,
    RequestReview,
    StockAdjustment,
    StockTransactionRead,
    TokenResponse,
    UserCreate,
    UserRead,
)
from app.security import create_access_token, create_refresh_token, hash_password, verify_password, decode_token

WRITE_ROLES = (
    UserRole.SUPER_ADMIN,
    UserRole.DEPARTMENTAL_ADMIN,
    UserRole.INVENTORY_OFFICER,
)
ADMIN_ROLES = (UserRole.SUPER_ADMIN, UserRole.DEPARTMENTAL_ADMIN)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.auto_create_schema:
        Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)

Database = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]
InventoryWriter = Annotated[User, Depends(require_roles(*WRITE_ROLES))]
Administrator = Annotated[User, Depends(require_roles(*ADMIN_ROLES))]
AdminPrincipal = Annotated[User, Depends(require_admin_principal)]


def log_activity(
    db: Session,
    actor: User,
    action: str,
    entity_type: str,
    entity_id: int | None,
    details: str,
    department_id: int | None = None,
) -> None:
    db.add(
        ActivityLog(
            actor_id=actor.id,
            department_id=department_id if department_id is not None else actor.department_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details[:320],
            created_at=datetime.now(timezone.utc),
        )
    )


def scope_department(query, model, actor: User):
    if UserRole(actor.role) == UserRole.SUPER_ADMIN:
        return query
    if actor.department_id is None:
        return query.where(false())
    return query.where(model.department_id == actor.department_id)


def resolve_department_id(requested_id: int | None, actor: User, db: Session) -> int:
    if UserRole(actor.role) == UserRole.SUPER_ADMIN:
        department_id = requested_id if requested_id is not None else actor.department_id
    else:
        if requested_id not in (None, actor.department_id):
            raise HTTPException(status_code=403, detail="You cannot create records in another department.")
        department_id = actor.department_id
    if department_id is None:
        raise HTTPException(status_code=422, detail="Select a department for this record.")
    if db.get(Department, department_id) is None:
        raise HTTPException(status_code=404, detail="Department not found.")
    return department_id


def commit_or_conflict(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="The record conflicts with an existing identifier or related data.") from error


def flush_or_conflict(db: Session) -> None:
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="The record conflicts with an existing identifier or related data.") from error


@app.get("/api/departments/public")
def list_departments_public(db: Database) -> list[dict[str, int | str]]:
    return [{"id": item.id, "name": item.name} for item in db.scalars(select(Department).order_by(Department.name))]


@app.post("/api/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Database) -> TokenResponse:
    user = db.scalar(select(User).where(func.lower(User.email) == payload.email.lower()))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return TokenResponse(access_token=create_access_token(str(user.id)), refresh_token=create_refresh_token(str(user.id)))


@app.post("/api/auth/refresh", response_model=TokenResponse)
def refresh(payload: dict, db: Database) -> TokenResponse:
    subject = decode_token(payload.get("refresh_token", ""), "refresh")
    if subject is None:
        raise HTTPException(status_code=401, detail="Invalid refresh token.")
    user = db.get(User, int(subject))
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Account is unavailable.")
    return TokenResponse(access_token=create_access_token(str(user.id)), refresh_token=create_refresh_token(str(user.id)))


@app.post("/api/auth/logout")
def logout() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/auth/me", response_model=UserRead)
def read_current_user(user: CurrentUser) -> User:
    return user


@app.get("/api/users", response_model=list[UserRead])
def list_users(db: Database, actor: AdminPrincipal) -> list[User]:
    query = select(User).options(joinedload(User.department)).order_by(User.full_name)
    if UserRole(actor.role) != UserRole.SUPER_ADMIN:
        if actor.department_id is None:
            query = query.where(false())
        else:
            query = query.where(User.department_id == actor.department_id)
    return list(db.scalars(query))


@app.post("/api/auth/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Database) -> User:
    if db.scalar(select(User).where(func.lower(User.email) == payload.email.lower())) is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    if payload.department_id is not None and db.get(Department, payload.department_id) is None:
        raise HTTPException(status_code=404, detail="Department not found.")
    user = User(
        full_name=payload.full_name,
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        role=UserRole.STAFF_MEMBER.value,
        department_id=payload.department_id,
        is_active=True,
    )
    db.add(user)
    commit_or_conflict(db)
    db.refresh(user)
    return user


@app.post("/api/users", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, db: Database, actor: AdminPrincipal) -> User:
    if payload.role == UserRole.SUPER_ADMIN and UserRole(actor.role) != UserRole.SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a super administrator can create another super administrator.")
    if UserRole(actor.role) == UserRole.SUPER_ADMIN:
        department_id = payload.department_id
    else:
        if payload.department_id not in (None, actor.department_id):
            raise HTTPException(status_code=403, detail="You cannot create users in another department.")
        department_id = actor.department_id
    if payload.role != UserRole.SUPER_ADMIN and department_id is None:
        raise HTTPException(status_code=422, detail="A department is required for this user role.")
    if department_id is not None and db.get(Department, department_id) is None:
        raise HTTPException(status_code=404, detail="Department not found.")
    user = User(
        full_name=payload.full_name,
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        role=payload.role.value,
        department_id=department_id,
        is_active=True,
    )
    db.add(user)
    log_activity(
        db,
        actor,
        "user.created",
        "user",
        user.id,
        f"Created account for {user.email}",
        department_id=user.department_id,
    )
    commit_or_conflict(db)
    db.refresh(user)
    return user


@app.get("/api/categories")
def list_categories(db: Database, _: CurrentUser) -> list[dict[str, int | str]]:
    return [{"id": item.id, "name": item.name} for item in db.scalars(select(Category).order_by(Category.name))]


@app.get("/api/departments")
def list_departments(db: Database, actor: AdminPrincipal) -> list[dict[str, int | str]]:
    query = select(Department).order_by(Department.name)
    return [{"id": item.id, "name": item.name} for item in db.scalars(query)]


@app.post("/api/departments", status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    db: Database,
    actor: AdminPrincipal,
) -> DepartmentRead:
    department = Department(name=payload.name.strip())
    if len(department.name) < 2:
        raise HTTPException(status_code=422, detail="Department name must contain at least two characters.")
    db.add(department)
    flush_or_conflict(db)
    log_activity(
        db,
        actor,
        "department.created",
        "department",
        department.id,
        f"Created department {department.name}",
        department_id=department.id,
    )
    commit_or_conflict(db)
    db.refresh(department)
    return DepartmentRead(id=department.id, name=department.name)


@app.get("/api/locations")
def list_locations(db: Database, actor: CurrentUser) -> list[dict[str, int | str]]:
    query = scope_department(select(Location).order_by(Location.name), Location, actor)
    return [
        {"id": item.id, "name": item.name, "building": item.building}
        for item in db.scalars(query)
    ]


@app.post("/api/locations", status_code=status.HTTP_201_CREATED)
def create_location(payload: LocationCreate, db: Database, actor: InventoryWriter) -> dict[str, int | str]:
    department_id = resolve_department_id(payload.department_id, actor, db)
    name = payload.name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Location name must contain at least two characters.")
    location = Location(name=name, building=payload.building.strip(), department_id=department_id)
    db.add(location)
    flush_or_conflict(db)
    log_activity(
        db,
        actor,
        "location.created",
        "location",
        location.id,
        f"Created location {location.name}",
        department_id=location.department_id,
    )
    commit_or_conflict(db)
    return {"id": location.id, "name": location.name, "building": location.building}


@app.get("/api/assets", response_model=list[AssetRead])
def list_assets(
    db: Database,
    _: CurrentUser,
    search: str | None = Query(default=None, max_length=120),
    asset_status: AssetStatus | None = Query(default=None, alias="status"),
) -> list[Asset]:
    query = select(Asset).options(
        joinedload(Asset.category),
        joinedload(Asset.location),
        joinedload(Asset.assignee),
    )
    query = scope_department(query, Asset, _)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(Asset.name.ilike(pattern) | Asset.asset_tag.ilike(pattern))
    if asset_status:
        query = query.where(Asset.status == asset_status.value)
    return list(db.scalars(query.order_by(Asset.created_at.desc())))


@app.post("/api/assets", response_model=AssetRead, status_code=status.HTTP_201_CREATED)
def create_asset(payload: AssetCreate, db: Database, actor: InventoryWriter) -> Asset:
    if db.get(Category, payload.category_id) is None:
        raise HTTPException(status_code=404, detail="The selected category does not exist.")
    department_id = resolve_department_id(payload.department_id, actor, db)
    location = db.scalar(
        scope_department(select(Location).where(Location.id == payload.location_id), Location, actor)
    )
    if location is None or location.department_id != department_id:
        raise HTTPException(status_code=404, detail="The selected location does not exist in this department.")
    asset = Asset(
        **payload.model_dump(mode="json", exclude={"department_id"}),
        department_id=department_id,
    )
    db.add(asset)
    flush_or_conflict(db)
    log_activity(
        db,
        actor,
        "asset.created",
        "asset",
        asset.id,
        f"Registered {asset.asset_tag} — {asset.name}",
        department_id=asset.department_id,
    )
    commit_or_conflict(db)
    return db.scalar(
        select(Asset)
        .options(joinedload(Asset.category), joinedload(Asset.location), joinedload(Asset.assignee))
        .where(Asset.id == asset.id)
    )


@app.patch("/api/assets/{asset_id}", response_model=AssetRead)
def update_asset(
    asset_id: int,
    payload: AssetUpdate,
    db: Database,
    actor: InventoryWriter,
) -> Asset:
    query = scope_department(
        select(Asset)
        .options(joinedload(Asset.category), joinedload(Asset.location), joinedload(Asset.assignee))
        .where(Asset.id == asset_id),
        Asset,
        actor,
    )
    asset = db.scalar(query)
    if asset is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    changes = payload.model_dump(exclude_unset=True)
    for relation_id, relation_model in (("category_id", Category), ("location_id", Location), ("assigned_to_id", User)):
        if relation_id not in changes or changes[relation_id] is None:
            continue
        if relation_id == "location_id":
            related = db.scalar(
                scope_department(
                    select(Location).where(Location.id == changes[relation_id]),
                    Location,
                    actor,
                )
            )
        else:
            related = db.get(relation_model, changes[relation_id])
        if related is None or (
            relation_id == "assigned_to_id"
            and related.department_id != asset.department_id
        ) or (
            relation_id == "location_id"
            and related.department_id != asset.department_id
        ):
            raise HTTPException(status_code=404, detail=f"Selected {relation_id.removesuffix('_id')} not found.")
    if changes.get("status") == AssetStatus.ASSIGNED and not changes.get("assigned_to_id", asset.assigned_to_id):
        raise HTTPException(status_code=422, detail="Assign the asset to a staff member before marking it assigned.")
    if changes.get("status") == AssetStatus.AVAILABLE:
        changes["assigned_to_id"] = None
    elif "assigned_to_id" in changes and changes["assigned_to_id"] is None and "status" not in changes:
        changes["status"] = AssetStatus.AVAILABLE
    if changes.get("assigned_to_id") is not None:
        changes["status"] = AssetStatus.ASSIGNED
    for key, value in changes.items():
        setattr(asset, key, value.value if hasattr(value, "value") else value)
    log_activity(
        db,
        actor,
        "asset.updated",
        "asset",
        asset.id,
        f"Updated {asset.asset_tag}",
        department_id=asset.department_id,
    )
    commit_or_conflict(db)
    return asset


@app.get("/api/inventory", response_model=list[InventoryRead])
def list_inventory(db: Database, _: CurrentUser) -> list[InventoryItem]:
    query = scope_department(
        select(InventoryItem)
        .options(joinedload(InventoryItem.category), joinedload(InventoryItem.location))
        .order_by(InventoryItem.name),
        InventoryItem,
        _,
    )
    return list(db.scalars(query))


@app.post("/api/inventory", response_model=InventoryRead, status_code=status.HTTP_201_CREATED)
def create_inventory_item(payload: InventoryCreate, db: Database, actor: InventoryWriter) -> InventoryItem:
    if db.get(Category, payload.category_id) is None:
        raise HTTPException(status_code=404, detail="The selected category does not exist.")
    department_id = resolve_department_id(payload.department_id, actor, db)
    location = db.scalar(
        scope_department(select(Location).where(Location.id == payload.location_id), Location, actor)
    )
    if location is None or location.department_id != department_id:
        raise HTTPException(status_code=404, detail="The selected location does not exist in this department.")
    item = InventoryItem(**payload.model_dump(exclude={"department_id"}), department_id=department_id)
    db.add(item)
    flush_or_conflict(db)
    if item.quantity:
        db.add(
            StockTransaction(
                inventory_item_id=item.id,
                quantity_change=item.quantity,
                reason="Initial stock",
                created_by_id=actor.id,
            )
        )
    log_activity(
        db,
        actor,
        "inventory.created",
        "inventory_item",
        item.id,
        f"Added {item.name}",
        department_id=item.department_id,
    )
    commit_or_conflict(db)
    return db.scalar(
        select(InventoryItem)
        .options(joinedload(InventoryItem.category), joinedload(InventoryItem.location))
        .where(InventoryItem.id == item.id)
    )


@app.post("/api/inventory/{item_id}/adjust", response_model=InventoryRead)
def adjust_inventory(
    item_id: int,
    payload: StockAdjustment,
    db: Database,
    actor: InventoryWriter,
) -> InventoryItem:
    query = scope_department(
        select(InventoryItem)
        .where(InventoryItem.id == item_id)
        .with_for_update(),
        InventoryItem,
        actor,
    )
    item = db.scalar(query)
    if item is None:
        raise HTTPException(status_code=404, detail="Inventory item not found.")
    if payload.quantity_change == 0:
        raise HTTPException(status_code=422, detail="Quantity change cannot be zero.")
    if item.quantity + payload.quantity_change < 0:
        raise HTTPException(status_code=409, detail="Stock cannot be adjusted below zero.")
    item.quantity += payload.quantity_change
    db.add(
        StockTransaction(
            inventory_item_id=item.id,
            quantity_change=payload.quantity_change,
            reason=payload.reason,
            created_by_id=actor.id,
        )
    )
    log_activity(
        db,
        actor,
        "inventory.adjusted",
        "inventory_item",
        item.id,
        f"{payload.quantity_change:+} {item.unit} — {payload.reason}",
        department_id=item.department_id,
    )
    commit_or_conflict(db)
    return item


@app.get("/api/inventory/transactions", response_model=list[StockTransactionRead])
def list_stock_transactions(db: Database, _: CurrentUser) -> list[StockTransaction]:
    query = scope_department(
        select(StockTransaction)
        .join(InventoryItem)
        .order_by(StockTransaction.created_at.desc())
        .limit(50),
        InventoryItem,
        _,
    )
    return list(db.scalars(query))


@app.get("/api/requests", response_model=list[RequestRead])
def list_requests(db: Database, actor: CurrentUser) -> list[AssetRequest]:
    query = scope_department(select(AssetRequest).options(
        joinedload(AssetRequest.requester),
        joinedload(AssetRequest.asset),
        joinedload(AssetRequest.inventory_item),
    ), AssetRequest, actor)
    if UserRole(actor.role) == UserRole.STAFF_MEMBER:
        query = query.where(AssetRequest.requester_id == actor.id)
    return list(db.scalars(query.order_by(AssetRequest.created_at.desc())))


@app.post("/api/requests", response_model=RequestRead, status_code=status.HTTP_201_CREATED)
def create_request(payload: RequestCreate, db: Database, actor: CurrentUser) -> AssetRequest:
    if UserRole(actor.role) == UserRole.AUDITOR:
        raise HTTPException(status_code=403, detail="Auditors cannot submit requests.")
    requested_asset = None
    if payload.asset_id is not None:
        requested_asset = db.scalar(
            scope_department(select(Asset).where(Asset.id == payload.asset_id), Asset, actor)
        )
        if requested_asset is None:
            raise HTTPException(status_code=404, detail="Asset not found.")
    if payload.kind == RequestKind.ASSET and (
        requested_asset is None or requested_asset.status != AssetStatus.AVAILABLE.value
    ):
        raise HTTPException(status_code=409, detail="Only available assets can be requested.")
    if payload.kind == RequestKind.RETURN and (
        requested_asset is None or requested_asset.assigned_to_id != actor.id
    ):
        raise HTTPException(status_code=409, detail="You can only request a return for an asset assigned to you.")
    requested_item = None
    if payload.inventory_item_id is not None:
        requested_item = db.scalar(
            scope_department(
                select(InventoryItem).where(InventoryItem.id == payload.inventory_item_id),
                InventoryItem,
                actor,
            )
        )
        if requested_item is None:
            raise HTTPException(status_code=404, detail="Inventory item not found.")
    requested_resource = requested_asset or requested_item
    if requested_resource is None:
        raise HTTPException(status_code=422, detail="A requestable asset or inventory item is required.")
    request_department_id = requested_resource.department_id
    if request_department_id != actor.department_id:
        raise HTTPException(status_code=403, detail="Requests must be submitted within your assigned department.")
    request = AssetRequest(
        kind=payload.kind.value,
        requester_id=actor.id,
        department_id=request_department_id,
        asset_id=payload.asset_id,
        inventory_item_id=payload.inventory_item_id,
        quantity=payload.quantity,
        note=payload.note,
    )
    db.add(request)
    flush_or_conflict(db)
    log_activity(
        db,
        actor,
        "request.created",
        "request",
        request.id,
        f"Submitted {request.kind} request",
        department_id=request.department_id,
    )
    commit_or_conflict(db)
    return db.scalar(
        select(AssetRequest)
        .options(
            joinedload(AssetRequest.requester),
            joinedload(AssetRequest.asset),
            joinedload(AssetRequest.inventory_item),
        )
        .where(AssetRequest.id == request.id)
    )


@app.patch("/api/requests/{request_id}", response_model=RequestRead)
def review_request(
    request_id: int,
    payload: RequestReview,
    db: Database,
    actor: InventoryWriter,
) -> AssetRequest:
    request_query = scope_department(
        select(AssetRequest)
        .where(AssetRequest.id == request_id)
        .with_for_update(),
        AssetRequest,
        actor,
    )
    request = db.scalar(request_query)
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found.")
    if request.status != RequestStatus.PENDING.value:
        raise HTTPException(status_code=409, detail="This request has already been reviewed.")
    if payload.status == RequestStatus.PENDING:
        raise HTTPException(status_code=422, detail="A request must be approved or rejected.")
    if payload.status == RequestStatus.APPROVED:
        if request.kind == RequestKind.ASSET.value:
            asset = db.scalar(select(Asset).where(Asset.id == request.asset_id).with_for_update())
            if (
                asset is None
                or asset.department_id != request.department_id
                or asset.status != AssetStatus.AVAILABLE.value
            ):
                raise HTTPException(status_code=409, detail="The requested asset is no longer available.")
            asset.status = AssetStatus.ASSIGNED.value
            asset.assigned_to_id = request.requester_id
        elif request.kind == RequestKind.INVENTORY.value:
            item = db.scalar(
                select(InventoryItem)
                .where(InventoryItem.id == request.inventory_item_id)
                .with_for_update()
            )
            if (
                item is None
                or item.department_id != request.department_id
                or item.quantity < request.quantity
            ):
                raise HTTPException(status_code=409, detail="There is not enough stock to approve this request.")
            item.quantity -= request.quantity
            db.add(
                StockTransaction(
                    inventory_item_id=item.id,
                    quantity_change=-request.quantity,
                    reason=f"Approved request #{request.id}",
                    created_by_id=actor.id,
                )
            )
        elif request.kind == RequestKind.MAINTENANCE.value:
            asset = db.scalar(select(Asset).where(Asset.id == request.asset_id).with_for_update())
            if (
                asset is None
                or asset.department_id != request.department_id
                or asset.status in (AssetStatus.DISPOSED.value, AssetStatus.MISSING.value)
            ):
                raise HTTPException(status_code=409, detail="This asset cannot be placed into maintenance.")
            asset.status = AssetStatus.MAINTENANCE.value
        elif request.kind == RequestKind.RETURN.value:
            asset = db.scalar(select(Asset).where(Asset.id == request.asset_id).with_for_update())
            if (
                asset is None
                or asset.department_id != request.department_id
                or asset.assigned_to_id != request.requester_id
            ):
                raise HTTPException(status_code=409, detail="This asset is not assigned to the requester.")
            asset.status = AssetStatus.AVAILABLE.value
            asset.assigned_to_id = None
    request.status = payload.status.value
    request.reviewed_by_id = actor.id
    log_activity(
        db,
        actor,
        f"request.{request.status}",
        "request",
        request.id,
        f"Reviewed request #{request.id}",
        department_id=request.department_id,
    )
    commit_or_conflict(db)
    return request


@app.get("/api/activity", response_model=list[ActivityRead])
def list_activity(db: Database, _: CurrentUser) -> list[ActivityLog]:
    query = scope_department(
        select(ActivityLog)
        .options(joinedload(ActivityLog.actor))
        .order_by(ActivityLog.created_at.desc())
        .limit(50),
        ActivityLog,
        _,
    )
    return list(db.scalars(query))


@app.get("/api/dashboard", response_model=DashboardRead)
def dashboard(db: Database, _: CurrentUser) -> DashboardRead:
    asset_query = scope_department(select(Asset.status, func.count(Asset.id)), Asset, _)
    status_counts = {
        row[0]: row[1]
        for row in db.execute(asset_query.group_by(Asset.status))
    }
    category_query = scope_department(
        select(Category.name, func.sum(InventoryItem.quantity))
        .join(InventoryItem, InventoryItem.category_id == Category.id),
        InventoryItem,
        _,
    )
    inventory_categories = {
        row[0]: row[1]
        for row in db.execute(category_query.group_by(Category.name))
    }
    activity_query = scope_department(
        select(ActivityLog)
        .options(joinedload(ActivityLog.actor))
        .order_by(ActivityLog.created_at.desc())
        .limit(6),
        ActivityLog,
        _,
    )
    activity = list(
        db.scalars(activity_query)
    )
    inventory_count = scope_department(select(func.count(InventoryItem.id)), InventoryItem, _)
    low_stock_count = scope_department(
        select(func.count(InventoryItem.id)).where(InventoryItem.quantity <= InventoryItem.minimum_quantity),
        InventoryItem,
        _,
    )
    request_count = scope_department(
        select(func.count(AssetRequest.id)).where(AssetRequest.status == RequestStatus.PENDING.value),
        AssetRequest,
        _,
    )
    total_assets = sum(status_counts.values())
    return DashboardRead(
        total_assets=total_assets,
        available_assets=status_counts.get(AssetStatus.AVAILABLE.value, 0),
        assigned_assets=status_counts.get(AssetStatus.ASSIGNED.value, 0),
        maintenance_assets=status_counts.get(AssetStatus.MAINTENANCE.value, 0),
        damaged_assets=status_counts.get(AssetStatus.DAMAGED.value, 0),
        disposed_assets=status_counts.get(AssetStatus.DISPOSED.value, 0),
        inventory_items=db.scalar(inventory_count) or 0,
        low_stock_items=db.scalar(low_stock_count) or 0,
        pending_requests=db.scalar(request_count) or 0,
        asset_statuses=status_counts,
        inventory_by_category=inventory_categories,
        recent_activity=[ActivityRead.model_validate(item) for item in activity],
    )
