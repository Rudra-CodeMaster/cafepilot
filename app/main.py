import io
import os
import uuid
import qrcode
from fastapi import FastAPI, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from sqlalchemy import func

from . import models, schemas, auth
from .database import engine, get_db

models.Base.metadata.create_all(bind=engine)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

STATIC_DIR = "static"

app = FastAPI(title="CafePilot API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


def get_public_base_url(request: Request) -> str:
    env_url = os.getenv("BASE_URL", "").strip().rstrip("/")
    if env_url:
        return env_url
    base = str(request.base_url).rstrip("/")
    if "onrender.com" in base and base.startswith("http://"):
        base = base.replace("http://", "https://", 1)
    return base


# =======================
# HEALTH CHECK
# =======================
@app.get("/health")
def health():
    return {"message": "CafePilot Backend is running"}


# =======================
# IMAGE UPLOAD (Manager Protected)
# =======================
@app.post("/upload-image")
async def upload_image(
    request: Request,
    file: UploadFile = File(...),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        raise HTTPException(
            status_code=400,
            detail="Only jpg, jpeg, png, webp, gif images are allowed",
        )

    filename = f"{uuid.uuid4()}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)
    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    with open(filepath, "wb") as f:
        f.write(contents)

    base_url = get_public_base_url(request)
    return {"image_url": f"{base_url}/uploads/{filename}"}


# =======================
# AUTH (Manager Login)
# =======================
@app.post("/auth/register", response_model=schemas.TokenResponse)
def register_manager(payload: schemas.ManagerRegister, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(models.Manager).filter(func.lower(models.Manager.email) == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    cafe = models.Cafe(name=payload.cafe_name.strip())
    db.add(cafe)
    db.flush()

    manager = models.Manager(
        cafe_id=cafe.id,
        full_name=payload.full_name.strip(),
        email=email,
        hashed_password=auth.hash_password(payload.password),
    )
    db.add(manager)
    db.commit()
    db.refresh(manager)

    token = auth.create_access_token({"sub": str(manager.id), "cafe_id": cafe.id})
    return {
        "access_token": token,
        "token_type": "bearer",
        "manager_id": manager.id,
        "cafe_id": cafe.id,
        "full_name": manager.full_name,
    }


@app.post("/auth/login", response_model=schemas.TokenResponse)
def login_manager(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    email = form_data.username.strip().lower()
    manager = db.query(models.Manager).filter(func.lower(models.Manager.email) == email).first()
    if not manager or not auth.verify_password(form_data.password, manager.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = auth.create_access_token({"sub": str(manager.id), "cafe_id": manager.cafe_id})
    return {
        "access_token": token,
        "token_type": "bearer",
        "manager_id": manager.id,
        "cafe_id": manager.cafe_id,
        "full_name": manager.full_name,
    }


# =======================
# TABLES & QR
# =======================
@app.post("/tables", response_model=schemas.TableResponse)
def create_table(
    payload: schemas.TableCreate,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    existing = db.query(models.Table).filter(
        models.Table.cafe_id == manager.cafe_id,
        models.Table.table_number == payload.table_number,
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Table {payload.table_number} already exists",
        )

    token = str(uuid.uuid4())
    table = models.Table(
        cafe_id=manager.cafe_id,
        table_number=payload.table_number,
        qr_token=token,
    )
    db.add(table)
    db.commit()
    db.refresh(table)
    return {
        "id": table.id,
        "table_number": table.table_number,
        "qr_token": table.qr_token,
        "qr_image_url": f"/tables/{table.qr_token}/qr",
    }


@app.get("/tables")
def list_tables(
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    tables = (
        db.query(models.Table)
        .filter(models.Table.cafe_id == manager.cafe_id)
        .order_by(models.Table.table_number.asc())
        .all()
    )
    return [
        {
            "id": t.id,
            "table_number": t.table_number,
            "qr_token": t.qr_token,
            "qr_image_url": f"/tables/{t.qr_token}/qr",
        }
        for t in tables
    ]


@app.delete("/tables/{table_id}")
def delete_table(
    table_id: int,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    table = db.query(models.Table).filter(
        models.Table.id == table_id,
        models.Table.cafe_id == manager.cafe_id,
    ).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")
    db.delete(table)
    db.commit()
    return {"message": f"Table {table.table_number} deleted"}


@app.get("/tables/{qr_token}/qr")
def generate_qr_code(qr_token: str, request: Request, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.qr_token == qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")

    base_url = get_public_base_url(request)
    table_url = f"{base_url}/?qr={qr_token}"

    qr = qrcode.make(table_url)
    buf = io.BytesIO()
    qr.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")


@app.get("/tables/validate/{qr_token}")
def validate_qr_token(qr_token: str, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.qr_token == qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Invalid QR code")
    return {
        "cafe_id": table.cafe_id,
        "cafe_name": table.cafe.name,
        "table_id": table.id,
        "table_number": table.table_number,
    }


# =======================
# MENU
# =======================
@app.get("/cafes/{cafe_id}/menu", response_model=list[schemas.MenuItemResponse])
def get_menu(cafe_id: int, db: Session = Depends(get_db)):
    return (
        db.query(models.MenuItem)
        .filter(models.MenuItem.cafe_id == cafe_id)
        .order_by(models.MenuItem.id.asc())
        .all()
    )


@app.post("/menu", response_model=schemas.MenuItemResponse)
def add_menu_item(
    payload: schemas.MenuItemCreate,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    data = payload.model_dump()
    if isinstance(data.get("name"), str):
        data["name"] = data["name"].strip()
    if isinstance(data.get("image_url"), str):
        data["image_url"] = data["image_url"].strip() or None

    item = models.MenuItem(cafe_id=manager.cafe_id, **data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@app.patch("/menu/{item_id}", response_model=schemas.MenuItemResponse)
def update_menu_item(
    item_id: int,
    payload: schemas.MenuItemUpdate,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    item = db.query(models.MenuItem).filter(
        models.MenuItem.id == item_id,
        models.MenuItem.cafe_id == manager.cafe_id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        if field == "name" and isinstance(value, str):
            value = value.strip()
        if field == "image_url" and isinstance(value, str):
            value = value.strip() or None
        setattr(item, field, value)

    db.commit()
    db.refresh(item)
    return item


@app.delete("/menu/{item_id}")
def delete_menu_item(
    item_id: int,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    item = db.query(models.MenuItem).filter(
        models.MenuItem.id == item_id,
        models.MenuItem.cafe_id == manager.cafe_id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")
    db.delete(item)
    db.commit()
    return {"message": f"Menu item '{item.name}' deleted"}


# =======================
# ORDERS
# =======================
@app.post("/orders")
def place_order(payload: schemas.OrderCreate, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.qr_token == payload.qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Invalid QR code")

    if not payload.items:
        raise HTTPException(status_code=400, detail="Order must include at least one item")

    order = models.Order(
        cafe_id=table.cafe_id,
        table_id=table.id,
        customer_name=(payload.customer_name or "Guest").strip() or "Guest",
        status="pending",
        total_amount=0.0,
    )
    db.add(order)
    db.flush()

    total = 0.0
    for entry in payload.items:
        if entry.quantity <= 0:
            raise HTTPException(status_code=400, detail="Quantity must be at least 1")
        menu_item = db.query(models.MenuItem).filter(
            models.MenuItem.id == entry.menu_item_id,
            models.MenuItem.cafe_id == table.cafe_id,
            models.MenuItem.is_available == True,
        ).first()
        if not menu_item:
            raise HTTPException(
                status_code=404,
                detail=f"Menu item {entry.menu_item_id} unavailable",
            )
        line_total = menu_item.price * entry.quantity
        total += line_total
        db.add(models.OrderItem(
            order_id=order.id,
            menu_item_id=menu_item.id,
            quantity=entry.quantity,
            unit_price=menu_item.price,
        ))

    order.total_amount = total
    db.commit()
    db.refresh(order)
    return {
        "order_id": order.id,
        "customer_name": order.customer_name,
        "status": order.status,
        "total_amount": order.total_amount,
    }


@app.get("/orders")
def get_orders(
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    orders = (
        db.query(models.Order)
        .filter(models.Order.cafe_id == manager.cafe_id)
        .order_by(models.Order.created_at.desc())
        .all()
    )
    return [
        {
            "order_id": o.id,
            "table_number": o.table.table_number,
            "customer_name": o.customer_name or "Guest",
            "status": o.status,
            "total_amount": o.total_amount,
            "created_at": o.created_at,
            "items": [
                {"name": oi.menu_item.name, "quantity": oi.quantity, "unit_price": oi.unit_price}
                for oi in o.items
            ],
        }
        for o in orders
    ]


@app.patch("/orders/{order_id}/status")
def update_order_status(
    order_id: int,
    payload: schemas.OrderStatusUpdate,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    allowed = {"pending", "preparing", "ready", "served", "completed", "cancelled"}
    new_status = payload.status.strip().lower()
    if new_status not in allowed:
        raise HTTPException(status_code=400, detail=f"Status must be one of {sorted(allowed)}")

    order = db.query(models.Order).filter(
        models.Order.id == order_id,
        models.Order.cafe_id == manager.cafe_id,
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    order.status = new_status
    db.commit()
    return {"order_id": order.id, "status": order.status}


# =======================
# ANALYTICS
# =======================
@app.get("/analytics")
def get_analytics(
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    orders = db.query(models.Order).filter(
        models.Order.cafe_id == manager.cafe_id,
        models.Order.status != "cancelled",
    ).all()

    total_revenue = sum(o.total_amount for o in orders)
    total_orders = len(orders)
    avg_order_value = round(total_revenue / total_orders, 2) if total_orders > 0 else 0

    best_sellers = (
        db.query(
            models.MenuItem.name,
            func.sum(models.OrderItem.quantity).label("quantity_sold"),
        )
        .join(models.OrderItem, models.MenuItem.id == models.OrderItem.menu_item_id)
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .filter(models.Order.cafe_id == manager.cafe_id, models.Order.status != "cancelled")
        .group_by(models.MenuItem.name)
        .order_by(func.sum(models.OrderItem.quantity).desc())
        .limit(5)
        .all()
    )

    category_sales = (
        db.query(
            models.MenuItem.category,
            func.sum(models.OrderItem.quantity * models.OrderItem.unit_price).label("revenue"),
        )
        .join(models.OrderItem, models.MenuItem.id == models.OrderItem.menu_item_id)
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .filter(models.Order.cafe_id == manager.cafe_id, models.Order.status != "cancelled")
        .group_by(models.MenuItem.category)
        .all()
    )

    return {
        "total_revenue": total_revenue,
        "total_orders": total_orders,
        "average_order_value": avg_order_value,
        "best_selling_items": [{"name": name, "quantity_sold": qty} for name, qty in best_sellers],
        "category_revenue": [{"category": cat, "revenue": rev} for cat, rev in category_sales],
    }


# =======================
# SERVE REACT FRONTEND (static/)
# =======================
if os.path.isdir(STATIC_DIR):
    assets_dir = os.path.join(STATIC_DIR, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/")
    def serve_frontend():
        return FileResponse(os.path.join(STATIC_DIR, "index.html"))
else:
    @app.get("/")
    def root_fallback():
        return {"message": "CafePilot Backend is running (static folder not found)"}