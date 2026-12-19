from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel


# --- Cafe ---
class CafeCreate(BaseModel):
    name: str


class CafeResponse(BaseModel):
    id: int
    name: str
    created_at: datetime

    class Config:
        from_attributes = True


# --- Auth / Manager ---
class ManagerRegister(BaseModel):
    cafe_name: str
    full_name: str
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    manager_id: int
    cafe_id: int
    full_name: str


# --- Tables ---
class TableCreate(BaseModel):
    table_number: int


class TableResponse(BaseModel):
    id: int
    table_number: int
    qr_token: str
    qr_image_url: str


# --- Menu ---
class MenuItemCreate(BaseModel):
    name: str
    category: str
    price: float
    is_available: bool = True
    image_url: Optional[str] = None


class MenuItemUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    price: Optional[float] = None
    is_available: Optional[bool] = None
    image_url: Optional[str] = None


class MenuItemResponse(BaseModel):
    id: int
    cafe_id: int
    name: str
    category: str
    price: float
    is_available: bool
    image_url: Optional[str] = None

    class Config:
        from_attributes = True


# --- Orders ---
class OrderItemInput(BaseModel):
    menu_item_id: int
    quantity: int


class OrderCreate(BaseModel):
    qr_token: str
    customer_name: Optional[str] = "Guest"
    items: List[OrderItemInput]


class OrderStatusUpdate(BaseModel):
    status: str