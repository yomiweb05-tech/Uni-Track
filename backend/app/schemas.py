from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.models import AssetCondition, AssetStatus, RequestKind, RequestStatus, UserRole


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    department_id: int | None = Field(default=None, gt=0)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class UserRead(ORMModel):
    id: int
    full_name: str
    email: EmailStr
    role: UserRole
    department_id: int | None
    department_name: str | None
    is_active: bool


class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    role: UserRole
    department_id: int | None = Field(default=None, gt=0)


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)


class DepartmentRead(BaseModel):
    id: int
    name: str


class LocationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    building: str = Field(default="", max_length=120)
    department_id: int | None = Field(default=None, gt=0)


class AssetCreate(BaseModel):
    asset_tag: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=180)
    category_id: int
    location_id: int
    department_id: int | None = Field(default=None, gt=0)
    status: AssetStatus = AssetStatus.AVAILABLE
    condition: AssetCondition = AssetCondition.GOOD
    purchase_date: date | None = None
    purchase_cost: float | None = Field(default=None, ge=0)
    serial_number: str | None = Field(default=None, max_length=120)
    notes: str = Field(default="", max_length=2000)


class AssetUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    category_id: int | None = None
    location_id: int | None = None
    status: AssetStatus | None = None
    condition: AssetCondition | None = None
    assigned_to_id: int | None = None
    notes: str | None = Field(default=None, max_length=2000)


class AssetRead(ORMModel):
    id: int
    asset_tag: str
    name: str
    category_id: int
    category_name: str
    location_id: int
    location_name: str
    status: AssetStatus
    condition: AssetCondition
    assigned_to_id: int | None
    assigned_to_name: str | None
    purchase_date: date | None
    purchase_cost: float | None
    serial_number: str | None
    notes: str
    created_at: datetime


class InventoryCreate(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=180)
    category_id: int
    location_id: int
    department_id: int | None = Field(default=None, gt=0)
    quantity: int = Field(ge=0)
    minimum_quantity: int = Field(ge=0)
    unit: str = Field(default="units", min_length=1, max_length=32)
    unit_cost: float | None = Field(default=None, ge=0)


class InventoryRead(ORMModel):
    id: int
    sku: str
    name: str
    category_id: int
    category_name: str
    location_id: int
    location_name: str
    quantity: int
    minimum_quantity: int
    unit: str
    unit_cost: float | None
    is_low_stock: bool


class StockAdjustment(BaseModel):
    quantity_change: int
    reason: str = Field(min_length=3, max_length=240)


class StockTransactionRead(ORMModel):
    id: int
    inventory_item_id: int
    quantity_change: int
    reason: str
    created_by_id: int
    created_at: datetime


class RequestCreate(BaseModel):
    kind: RequestKind
    asset_id: int | None = None
    inventory_item_id: int | None = None
    quantity: int = Field(default=1, ge=1)
    note: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def validate_subject(self) -> "RequestCreate":
        if self.kind in (RequestKind.ASSET, RequestKind.RETURN, RequestKind.MAINTENANCE):
            if self.asset_id is None or self.inventory_item_id is not None:
                raise ValueError("This request type requires exactly one asset.")
        elif self.kind == RequestKind.INVENTORY:
            if self.inventory_item_id is None or self.asset_id is not None:
                raise ValueError("An inventory request requires exactly one stock item.")
        return self


class RequestReview(BaseModel):
    status: RequestStatus


class RequestRead(ORMModel):
    id: int
    kind: RequestKind
    requester_id: int
    requester_name: str
    asset_id: int | None
    inventory_item_id: int | None
    subject: str
    quantity: int
    note: str
    status: RequestStatus
    created_at: datetime


class ActivityRead(ORMModel):
    id: int
    actor_name: str
    action: str
    entity_type: str
    entity_id: int | None
    details: str
    created_at: datetime


class DashboardRead(BaseModel):
    total_assets: int
    available_assets: int
    assigned_assets: int
    maintenance_assets: int
    damaged_assets: int
    disposed_assets: int
    inventory_items: int
    low_stock_items: int
    pending_requests: int
    asset_statuses: dict[str, int]
    inventory_by_category: dict[str, int]
    recent_activity: list[ActivityRead]
