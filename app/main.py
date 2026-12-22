import calendar
import io
import os
import random
import uuid
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import cloudinary
import cloudinary.uploader
import qrcode
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from . import auth, models, schemas
from .database import engine, get_db

models.Base.metadata.create_all(bind=engine)

# =======================
# CLOUDINARY CONFIG
# =======================
cloudinary.config(
    cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
    api_key=os.getenv("CLOUDINARY_API_KEY"),
    api_secret=os.getenv("CLOUDINARY_API_SECRET"),
    secure=True,
)


def ensure_new_columns():
    is_pg = "postgres" in str(engine.url).lower()
    bool_default = "BOOLEAN DEFAULT FALSE" if is_pg else "BOOLEAN DEFAULT 0"
    stmts = [
        "ALTER TABLE orders ADD COLUMN tracking_token VARCHAR(10)",
        "ALTER TABLE orders ADD COLUMN cooking_note VARCHAR(300)",
        f"ALTER TABLE orders ADD COLUMN is_billed {bool_default}",
        f"ALTER TABLE menu_items ADD COLUMN is_bestseller {bool_default}",
    ]
    for stmt in stmts:
        try:
            with engine.begin() as conn:
                conn.execute(text(stmt))
        except Exception:
            pass  # Column already exists


ensure_new_columns()

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

STATIC_DIR = "static"
IST = ZoneInfo("Asia/Kolkata")

SERVICE_ALERTS: list[dict] = []
ALERT_COUNTER = 0

app = FastAPI(title="CafePilot API", version="1.4.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


# =======================
# HELPERS
# =======================
def get_public_base_url(request: Request) -> str:
    env_url = os.getenv("BASE_URL", "").strip().rstrip("/")
    if env_url:
        return env_url
    base = str(request.base_url).rstrip("/")
    if "onrender.com" in base and base.startswith("http://"):
        base = base.replace("http://", "https://", 1)
    return base


def to_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST)


def ist_day_bounds_utc(start_d: date, end_d: date) -> tuple[datetime, datetime]:
    start_ist = datetime.combine(start_d, time.min, tzinfo=IST)
    end_ist = datetime.combine(end_d + timedelta(days=1), time.min, tzinfo=IST)
    return start_ist.astimezone(timezone.utc), end_ist.astimezone(timezone.utc)


def generate_unique_3digit_token(db: Session, cafe_id: int) -> str:
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT tracking_token FROM orders "
                "WHERE cafe_id = :cid AND status IN ('pending', 'preparing', 'ready') "
                "AND tracking_token IS NOT NULL"
            ),
            {"cid": cafe_id},
        ).fetchall()
    active_tokens = {r[0] for r in rows}
    for _ in range(50):
        candidate = str(random.randint(100, 999))
        if candidate not in active_tokens:
            return candidate
    return str(random.randint(100, 999))


def fetch_order_extras(order_ids: list[int]) -> dict[int, dict]:
    if not order_ids:
        return {}
    placeholders = ",".join(str(int(i)) for i in order_ids)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                f"SELECT id, tracking_token, cooking_note, is_billed "
                f"FROM orders WHERE id IN ({placeholders})"
            )
        ).fetchall()
    return {
        r[0]: {
            "tracking_token": r[1] or "",
            "cooking_note": r[2] or "",
            "is_billed": bool(r[3]),
        }
        for r in rows
    }


def fetch_menu_bestseller_map(item_ids: list[int]) -> dict[int, bool]:
    if not item_ids:
        return {}
    placeholders = ",".join(str(int(i)) for i in item_ids)
    with engine.connect() as conn:
        rows = conn.execute(
            text(f"SELECT id, is_bestseller FROM menu_items WHERE id IN ({placeholders})")
        ).fetchall()
    return {r[0]: bool(r[1]) for r in rows}


def resolve_period(
    mode: str,
    target_date: str | None = None,
    year: int | None = None,
    month: int | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    fy_start_month: int = 4,
) -> tuple[date, date, str]:
    today_ist = datetime.now(IST).date()
    mode = (mode or "fy").strip().lower()
    fy_start_month = max(1, min(12, int(fy_start_month or 4)))

    if mode == "day":
        d = date.fromisoformat(target_date) if target_date else today_ist
        return d, d, f"Daily Report — {d.strftime('%d %b %Y')}"

    if mode == "month":
        y = year or today_ist.year
        m = month or today_ist.month
        m = max(1, min(12, m))
        last_day = calendar.monthrange(y, m)[1]
        s = date(y, m, 1)
        e = date(y, m, last_day)
        return s, e, f"Monthly Report — {s.strftime('%B %Y')}"

    if mode == "range":
        s = date.fromisoformat(start_date) if start_date else today_ist.replace(day=1)
        e = date.fromisoformat(end_date) if end_date else today_ist
        if e < s:
            s, e = e, s
        return s, e, f"Custom Range — {s.strftime('%d %b %Y')} to {e.strftime('%d %b %Y')}"

    if year is None:
        year = today_ist.year if today_ist.month >= fy_start_month else today_ist.year - 1
    s = date(year, fy_start_month, 1)
    end_month = 12 if fy_start_month == 1 else fy_start_month - 1
    end_year = year if fy_start_month == 1 else year + 1
    last_day = calendar.monthrange(end_year, end_month)[1]
    e = date(end_year, end_month, last_day)
    label_prefix = "Calendar Year" if fy_start_month == 1 else "Financial Year"
    return s, e, f"{label_prefix} — {s.strftime('%b %Y')} to {e.strftime('%b %Y')}"


def filter_orders_by_ist_dates(orders: list[models.Order], start_d: date, end_d: date) -> list[models.Order]:
    result = []
    for o in orders:
        if not o.created_at:
            continue
        order_date_ist = to_ist(o.created_at).date()
        if start_d <= order_date_ist <= end_d:
            result.append(o)
    return result


def compute_analytics_payload(
    db: Session,
    cafe_id: int,
    start_d: date,
    end_d: date,
    period_label: str,
) -> dict:
    all_orders = (
        db.query(models.Order)
        .filter(models.Order.cafe_id == cafe_id)
        .order_by(models.Order.created_at.desc())
        .all()
    )

    today_ist = datetime.now(IST).date()
    today_orders = [
        o for o in all_orders
        if o.created_at and to_ist(o.created_at).date() == today_ist
    ]
    today_non_cancelled = [o for o in today_orders if o.status != "cancelled"]
    today_active = [o for o in today_orders if o.status in {"pending", "preparing", "ready"}]

    period_orders = [
        o for o in filter_orders_by_ist_dates(all_orders, start_d, end_d)
        if o.status != "cancelled"
    ]

    total_revenue = round(sum(o.total_amount for o in period_orders), 2)
    total_orders = len(period_orders)
    avg_order_value = round(total_revenue / total_orders, 2) if total_orders > 0 else 0.0

    daily_map: dict[str, dict] = {}
    item_map: dict[str, dict] = {}
    cat_map: dict[str, dict] = {}
    cust_map: dict[str, dict] = {}
    order_rows = []

    for o in period_orders:
        dt_ist = to_ist(o.created_at)
        day_str = dt_ist.date().isoformat()
        if day_str not in daily_map:
            daily_map[day_str] = {"date": day_str, "revenue": 0.0, "orders": 0}
        daily_map[day_str]["revenue"] = round(daily_map[day_str]["revenue"] + o.total_amount, 2)
        daily_map[day_str]["orders"] += 1

        cust_name = (o.customer_name or "Guest").strip() or "Guest"
        cust_key = cust_name.lower()
        if cust_key not in cust_map:
            cust_map[cust_key] = {
                "customer_name": cust_name,
                "visits": 0,
                "items_count": 0,
                "total_spent": 0.0,
                "last_order_date": day_str,
                "tables_used": set(),
            }
        cust_map[cust_key]["visits"] += 1
        cust_map[cust_key]["total_spent"] = round(cust_map[cust_key]["total_spent"] + o.total_amount, 2)
        cust_map[cust_key]["tables_used"].add(f"Table {o.table.table_number}")
        if day_str > cust_map[cust_key]["last_order_date"]:
            cust_map[cust_key]["last_order_date"] = day_str

        items_summary = []
        for oi in o.items:
            name = oi.menu_item.name
            cat = oi.menu_item.category or "Other"
            line_rev = oi.quantity * oi.unit_price
            items_summary.append(f"{name} x{oi.quantity}")
            cust_map[cust_key]["items_count"] += oi.quantity

            if name not in item_map:
                item_map[name] = {"name": name, "category": cat, "quantity_sold": 0, "revenue": 0.0}
            item_map[name]["quantity_sold"] += oi.quantity
            item_map[name]["revenue"] = round(item_map[name]["revenue"] + line_rev, 2)

            if cat not in cat_map:
                cat_map[cat] = {"category": cat, "quantity_sold": 0, "revenue": 0.0}
            cat_map[cat]["quantity_sold"] += oi.quantity
            cat_map[cat]["revenue"] = round(cat_map[cat]["revenue"] + line_rev, 2)

        order_rows.append({
            "order_id": o.id,
            "date": day_str,
            "time": dt_ist.strftime("%I:%M %p"),
            "table_number": o.table.table_number,
            "customer_name": cust_name,
            "status": o.status,
            "total_amount": round(o.total_amount, 2),
            "items_summary": ", ".join(items_summary),
        })

    daily_trend = [daily_map[k] for k in sorted(daily_map.keys())]
    best_selling_items = sorted(item_map.values(), key=lambda x: (-x["quantity_sold"], -x["revenue"]))
    category_revenue = sorted(cat_map.values(), key=lambda x: -x["revenue"])
    customer_summary = sorted(
        [
            {
                "customer_name": c["customer_name"],
                "visits": c["visits"],
                "items_count": c["items_count"],
                "total_spent": c["total_spent"],
                "last_order_date": c["last_order_date"],
                "tables_used": ", ".join(sorted(c["tables_used"])),
            }
            for c in cust_map.values()
        ],
        key=lambda x: (-x["total_spent"], -x["visits"]),
    )

    return {
        "period_label": period_label,
        "start_date": start_d.isoformat(),
        "end_date": end_d.isoformat(),
        "today_date": today_ist.isoformat(),
        "today_revenue": round(sum(o.total_amount for o in today_non_cancelled), 2),
        "today_orders": len(today_non_cancelled),
        "today_active_orders": len(today_active),
        "total_revenue": total_revenue,
        "total_orders": total_orders,
        "average_order_value": avg_order_value,
        "daily_trend": daily_trend,
        "best_selling_items": best_selling_items,
        "category_revenue": category_revenue,
        "customer_summary": customer_summary,
        "orders": order_rows,
    }


def build_styled_excel(data: dict, cafe_name: str) -> io.BytesIO:
    wb = Workbook()

    DARK_BROWN = "451A03"
    AMBER_HDR = "92400E"
    AMBER_LIGHT = "FEF3C7"
    CREAM_ZEBRA = "FFFBEB"
    CARD_BORDER = "D97706"
    BORDER_GRAY = "E7E5E4"
    TEXT_DARK = "1C1917"
    TEXT_MUTED = "57534E"
    TOTAL_BG = "FDE68A"

    thin_gray = Side(border_style="thin", color=BORDER_GRAY)
    thin_amber = Side(border_style="medium", color=CARD_BORDER)
    border_cell = Border(left=thin_gray, right=thin_gray, top=thin_gray, bottom=thin_gray)

    fill_title = PatternFill("solid", fgColor=DARK_BROWN)
    fill_hdr = PatternFill("solid", fgColor=AMBER_HDR)
    fill_zebra = PatternFill("solid", fgColor=CREAM_ZEBRA)
    fill_card = PatternFill("solid", fgColor=AMBER_LIGHT)
    fill_total = PatternFill("solid", fgColor=TOTAL_BG)

    font_title = Font(name="Calibri", size=18, bold=True, color="FFFFFF")
    font_subtitle = Font(name="Calibri", size=11, italic=True, color="FDE68A")
    font_hdr = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    font_kpi_label = Font(name="Calibri", size=9, bold=True, color=TEXT_MUTED)
    font_kpi_val = Font(name="Calibri", size=15, bold=True, color=DARK_BROWN)
    font_body = Font(name="Calibri", size=10, color=TEXT_DARK)
    font_bold = Font(name="Calibri", size=10, bold=True, color=TEXT_DARK)

    CURRENCY_FMT = "₹#,##0.00"

    ws = wb.active
    ws.title = "Summary"
    ws.views.sheetView[0].showGridLines = False

    ws.merge_cells("A1:F1")
    ws["A1"] = f"{cafe_name} — Sales & Revenue Report"
    ws["A1"].font = font_title
    ws["A1"].fill = fill_title
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 38

    ws.merge_cells("A2:F2")
    ws["A2"] = f"{data['period_label']}  |  Generated: {datetime.now(IST).strftime('%d %b %Y, %I:%M %p IST')}"
    ws["A2"].font = font_subtitle
    ws["A2"].fill = fill_title
    ws["A2"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 22

    ws.row_dimensions[3].height = 14
    top_item = data["best_selling_items"][0]["name"] if data["best_selling_items"] else "N/A"
    kpis = [
        ("A", "B", "TOTAL REVENUE", data["total_revenue"], CURRENCY_FMT),
        ("C", "D", "TOTAL ORDERS", data["total_orders"], "#,##0"),
        ("E", "F", "AVG ORDER VALUE", data["average_order_value"], CURRENCY_FMT),
    ]
    ws.row_dimensions[4].height = 18
    ws.row_dimensions[5].height = 30
    for c1, c2, lbl, val, num_fmt in kpis:
        ws.merge_cells(f"{c1}4:{c2}4")
        ws.merge_cells(f"{c1}5:{c2}5")
        ws[f"{c1}4"] = lbl
        ws[f"{c1}4"].font = font_kpi_label
        ws[f"{c1}4"].fill = fill_card
        ws[f"{c1}4"].alignment = Alignment(horizontal="center", vertical="bottom")
        ws[f"{c1}5"] = val
        ws[f"{c1}5"].font = font_kpi_val
        ws[f"{c1}5"].fill = fill_card
        ws[f"{c1}5"].number_format = num_fmt
        ws[f"{c1}5"].alignment = Alignment(horizontal="center", vertical="center")
        for col_let in (c1, c2):
            ws[f"{col_let}4"].border = Border(
                left=thin_amber if col_let == c1 else None,
                right=thin_amber if col_let == c2 else None,
                top=thin_amber,
            )
            ws[f"{col_let}5"].border = Border(
                left=thin_amber if col_let == c1 else None,
                right=thin_amber if col_let == c2 else None,
                bottom=thin_amber,
            )

    ws.row_dimensions[6].height = 10
    ws.merge_cells("A7:F7")
    ws["A7"] = f"Top Selling Item: {top_item}   |   Date Window: {data['start_date']} to {data['end_date']}"
    ws["A7"].font = font_bold
    ws["A7"].fill = fill_zebra
    ws["A7"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[7].height = 24

    ws.row_dimensions[8].height = 12
    for idx, h in enumerate(["Date", "Orders", "Revenue (₹)"], start=1):
        cell = ws.cell(row=9, column=idx, value=h)
        cell.font = font_hdr
        cell.fill = fill_hdr
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border_cell
    ws.row_dimensions[9].height = 24

    trend_start = 10
    trend = data["daily_trend"]
    if trend:
        for i, row in enumerate(trend):
            r = trend_start + i
            ws.cell(row=r, column=1, value=row["date"]).alignment = Alignment(horizontal="center")
            ws.cell(row=r, column=2, value=row["orders"]).alignment = Alignment(horizontal="center")
            rev_c = ws.cell(row=r, column=3, value=row["revenue"])
            rev_c.number_format = CURRENCY_FMT
            rev_c.alignment = Alignment(horizontal="right")
            for col_i in range(1, 4):
                c = ws.cell(row=r, column=col_i)
                c.font = font_body
                c.border = border_cell
                if i % 2 == 1:
                    c.fill = fill_zebra
        trend_end = trend_start + len(trend) - 1
        tot_r = trend_end + 1
        ws.cell(row=tot_r, column=1, value="TOTAL").font = font_bold
        ws.cell(row=tot_r, column=2, value=f"=SUM(B{trend_start}:B{trend_end})").font = font_bold
        tot_rev = ws.cell(row=tot_r, column=3, value=f"=SUM(C{trend_start}:C{trend_end})")
        tot_rev.font = font_bold
        tot_rev.number_format = CURRENCY_FMT
        for col_i in range(1, 4):
            c = ws.cell(row=tot_r, column=col_i)
            c.fill = fill_total
            c.border = border_cell
            c.alignment = Alignment(horizontal="right" if col_i == 3 else "center")

        chart = BarChart()
        chart.type = "col"
        chart.style = 10
        chart.title = "Daily Revenue Trend (₹)"
        chart.y_axis.title = "Revenue (₹)"
        chart.x_axis.title = "Date"
        chart.legend = None
        data_ref = Reference(ws, min_col=3, min_row=9, max_row=trend_end)
        cats_ref = Reference(ws, min_col=1, min_row=trend_start, max_row=trend_end)
        chart.add_data(data_ref, titles_from_data=True)
        chart.set_categories(cats_ref)
        chart.series[0].graphicalProperties.solidFill = "B45309"
        chart.width = 16
        chart.height = 10
        ws.add_chart(chart, "E9")
    else:
        ws.cell(row=trend_start, column=1, value="No orders in this period").font = font_body

    for col_let, w in [("A", 16), ("B", 12), ("C", 16), ("D", 14), ("E", 16), ("F", 16)]:
        ws.column_dimensions[col_let].width = w

    ws_ord = wb.create_sheet("Orders")
    ord_headers = ["Order #", "Date (IST)", "Time", "Table", "Customer", "Status", "Items", "Total (₹)"]
    ws_ord.append(ord_headers)
    ws_ord.row_dimensions[1].height = 26
    for col_i in range(1, len(ord_headers) + 1):
        c = ws_ord.cell(row=1, column=col_i)
        c.font = font_hdr
        c.fill = fill_hdr
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = border_cell

    for i, o in enumerate(data["orders"], start=2):
        ws_ord.append([
            o["order_id"], o["date"], o["time"], f"Table {o['table_number']}",
            o["customer_name"], o["status"].title(), o["items_summary"], o["total_amount"],
        ])
        for col_i in range(1, len(ord_headers) + 1):
            c = ws_ord.cell(row=i, column=col_i)
            c.font = font_body
            c.border = border_cell
            if i % 2 == 1:
                c.fill = fill_zebra
            if col_i == 8:
                c.number_format = CURRENCY_FMT
                c.alignment = Alignment(horizontal="right")
            elif col_i in (1, 2, 3, 4, 6):
                c.alignment = Alignment(horizontal="center")

    if data["orders"]:
        last_r = len(data["orders"]) + 1
        ws_ord.cell(row=last_r + 1, column=7, value="TOTAL").font = font_bold
        ws_ord.cell(row=last_r + 1, column=7).alignment = Alignment(horizontal="right")
        t_cell = ws_ord.cell(row=last_r + 1, column=8, value=f"=SUM(H2:H{last_r})")
        t_cell.font = font_bold
        t_cell.number_format = CURRENCY_FMT
        t_cell.alignment = Alignment(horizontal="right")
        for col_i in range(1, 9):
            ws_ord.cell(row=last_r + 1, column=col_i).fill = fill_total
            ws_ord.cell(row=last_r + 1, column=col_i).border = border_cell

    ws_ord.freeze_panes = "A2"
    ws_ord.auto_filter.ref = f"A1:H{max(1, len(data['orders']) + 1)}"
    for col_i, w in enumerate([10, 14, 12, 12, 18, 12, 42, 15], start=1):
        ws_ord.column_dimensions[get_column_letter(col_i)].width = w

    ws_item = wb.create_sheet("Item Breakdown")
    ws_item.append(["Item Name", "Category", "Qty Sold", "Revenue (₹)"])
    ws_item.row_dimensions[1].height = 26
    for col_i in range(1, 5):
        c = ws_item.cell(row=1, column=col_i)
        c.font = font_hdr
        c.fill = fill_hdr
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = border_cell

    for i, it in enumerate(data["best_selling_items"], start=2):
        ws_item.append([it["name"], it["category"], it["quantity_sold"], it["revenue"]])
        for col_i in range(1, 5):
            c = ws_item.cell(row=i, column=col_i)
            c.font = font_body
            c.border = border_cell
            if i % 2 == 1:
                c.fill = fill_zebra
            if col_i == 3:
                c.alignment = Alignment(horizontal="center")
            elif col_i == 4:
                c.number_format = CURRENCY_FMT
                c.alignment = Alignment(horizontal="right")

    if data["best_selling_items"]:
        last_r = len(data["best_selling_items"]) + 1
        ws_item.cell(row=last_r + 1, column=2, value="TOTAL").font = font_bold
        ws_item.cell(row=last_r + 1, column=3, value=f"=SUM(C2:C{last_r})").font = font_bold
        ws_item.cell(row=last_r + 1, column=3).alignment = Alignment(horizontal="center")
        tr = ws_item.cell(row=last_r + 1, column=4, value=f"=SUM(D2:D{last_r})")
        tr.font = font_bold
        tr.number_format = CURRENCY_FMT
        tr.alignment = Alignment(horizontal="right")
        for col_i in range(1, 5):
            ws_item.cell(row=last_r + 1, column=col_i).fill = fill_total
            ws_item.cell(row=last_r + 1, column=col_i).border = border_cell

    ws_item.freeze_panes = "A2"
    ws_item.auto_filter.ref = f"A1:D{max(1, len(data['best_selling_items']) + 1)}"
    for col_i, w in enumerate([28, 22, 12, 16], start=1):
        ws_item.column_dimensions[get_column_letter(col_i)].width = w

    ws_cat = wb.create_sheet("Category Sales")
    ws_cat.append(["Category", "Qty Sold", "Revenue (₹)"])
    ws_cat.row_dimensions[1].height = 26
    for col_i in range(1, 4):
        c = ws_cat.cell(row=1, column=col_i)
        c.font = font_hdr
        c.fill = fill_hdr
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = border_cell

    for i, cat in enumerate(data["category_revenue"], start=2):
        ws_cat.append([cat["category"], cat["quantity_sold"], cat["revenue"]])
        for col_i in range(1, 4):
            c = ws_cat.cell(row=i, column=col_i)
            c.font = font_body
            c.border = border_cell
            if i % 2 == 1:
                c.fill = fill_zebra
            if col_i == 2:
                c.alignment = Alignment(horizontal="center")
            elif col_i == 3:
                c.number_format = CURRENCY_FMT
                c.alignment = Alignment(horizontal="right")

    if data["category_revenue"]:
        last_r = len(data["category_revenue"]) + 1
        ws_cat.cell(row=last_r + 1, column=1, value="TOTAL").font = font_bold
        ws_cat.cell(row=last_r + 1, column=2, value=f"=SUM(B2:B{last_r})").font = font_bold
        ws_cat.cell(row=last_r + 1, column=2).alignment = Alignment(horizontal="center")
        tr = ws_cat.cell(row=last_r + 1, column=3, value=f"=SUM(C2:C{last_r})")
        tr.font = font_bold
        tr.number_format = CURRENCY_FMT
        tr.alignment = Alignment(horizontal="right")
        for col_i in range(1, 4):
            ws_cat.cell(row=last_r + 1, column=col_i).fill = fill_total
            ws_cat.cell(row=last_r + 1, column=col_i).border = border_cell

    ws_cat.freeze_panes = "A2"
    for col_i, w in enumerate([26, 14, 18], start=1):
        ws_cat.column_dimensions[get_column_letter(col_i)].width = w

    ws_cust = wb.create_sheet("Customer Details")
    ws_cust.append(["Customer Name", "Orders / Visits", "Items Bought", "Total Spent (₹)", "Last Order Date", "Tables Used"])
    ws_cust.row_dimensions[1].height = 26
    for col_i in range(1, 7):
        c = ws_cust.cell(row=1, column=col_i)
        c.font = font_hdr
        c.fill = fill_hdr
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = border_cell

    for i, cust in enumerate(data["customer_summary"], start=2):
        ws_cust.append([
            cust["customer_name"], cust["visits"], cust["items_count"],
            cust["total_spent"], cust["last_order_date"], cust["tables_used"],
        ])
        for col_i in range(1, 7):
            c = ws_cust.cell(row=i, column=col_i)
            c.font = font_body
            c.border = border_cell
            if i % 2 == 1:
                c.fill = fill_zebra
            if col_i in (2, 3, 5):
                c.alignment = Alignment(horizontal="center")
            elif col_i == 4:
                c.number_format = CURRENCY_FMT
                c.alignment = Alignment(horizontal="right")

    if data["customer_summary"]:
        last_r = len(data["customer_summary"]) + 1
        ws_cust.cell(row=last_r + 1, column=1, value="TOTAL").font = font_bold
        ws_cust.cell(row=last_r + 1, column=2, value=f"=SUM(B2:B{last_r})").font = font_bold
        ws_cust.cell(row=last_r + 1, column=2).alignment = Alignment(horizontal="center")
        ws_cust.cell(row=last_r + 1, column=3, value=f"=SUM(C2:C{last_r})").font = font_bold
        ws_cust.cell(row=last_r + 1, column=3).alignment = Alignment(horizontal="center")
        tr = ws_cust.cell(row=last_r + 1, column=4, value=f"=SUM(D2:D{last_r})")
        tr.font = font_bold
        tr.number_format = CURRENCY_FMT
        tr.alignment = Alignment(horizontal="right")
        for col_i in range(1, 7):
            ws_cust.cell(row=last_r + 1, column=col_i).fill = fill_total
            ws_cust.cell(row=last_r + 1, column=col_i).border = border_cell

    ws_cust.freeze_panes = "A2"
    ws_cust.auto_filter.ref = f"A1:F{max(1, len(data['customer_summary']) + 1)}"
    for col_i, w in enumerate([24, 16, 15, 18, 16, 22], start=1):
        ws_cust.column_dimensions[get_column_letter(col_i)].width = w

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output


def build_custom_orders_excel(
    orders: list[dict],
    columns: list[str],
    include_total: bool,
    period_label: str,
    cafe_name: str,
) -> io.BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Custom List"

    DARK_BROWN = "451A03"
    AMBER_HDR = "92400E"
    CREAM_ZEBRA = "FFFBEB"
    BORDER_GRAY = "E7E5E4"
    TEXT_DARK = "1C1917"
    TOTAL_BG = "FDE68A"

    thin_gray = Side(border_style="thin", color=BORDER_GRAY)
    border_cell = Border(left=thin_gray, right=thin_gray, top=thin_gray, bottom=thin_gray)
    fill_title = PatternFill("solid", fgColor=DARK_BROWN)
    fill_hdr = PatternFill("solid", fgColor=AMBER_HDR)
    fill_zebra = PatternFill("solid", fgColor=CREAM_ZEBRA)
    fill_total = PatternFill("solid", fgColor=TOTAL_BG)

    font_title = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    font_sub = Font(name="Calibri", size=10, italic=True, color="FDE68A")
    font_hdr = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    font_body = Font(name="Calibri", size=10, color=TEXT_DARK)
    font_bold = Font(name="Calibri", size=10, bold=True, color=TEXT_DARK)
    CURRENCY_FMT = "₹#,##0.00"

    col_meta = {
        "order_id": ("Order #", 11, "center"),
        "date": ("Date (IST)", 14, "center"),
        "time": ("Time", 12, "center"),
        "table": ("Table", 12, "center"),
        "customer_name": ("Customer Name", 22, "left"),
        "items": ("Items", 38, "left"),
        "qty": ("Qty", 10, "center"),
        "price": ("Amount (₹)", 15, "right"),
    }

    valid_cols = [c for c in columns if c in col_meta]
    if not valid_cols:
        valid_cols = ["order_id", "date", "table", "customer_name", "items", "qty", "price"]

    last_col_letter = get_column_letter(len(valid_cols))
    ws.merge_cells(f"A1:{last_col_letter}1")
    ws["A1"] = f"{cafe_name} — Custom Export"
    ws["A1"].font = font_title
    ws["A1"].fill = fill_title
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 30

    ws.merge_cells(f"A2:{last_col_letter}2")
    ws["A2"] = f"{period_label}  |  Generated: {datetime.now(IST).strftime('%d %b %Y, %I:%M %p IST')}"
    ws["A2"].font = font_sub
    ws["A2"].fill = fill_title
    ws["A2"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 20

    ws.row_dimensions[4].height = 24
    for idx, col_key in enumerate(valid_cols, start=1):
        label, width, _ = col_meta[col_key]
        cell = ws.cell(row=4, column=idx, value=label)
        cell.font = font_hdr
        cell.fill = fill_hdr
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border_cell
        ws.column_dimensions[get_column_letter(idx)].width = width

    start_row = 5
    for r_offset, o in enumerate(orders):
        r = start_row + r_offset
        for idx, col_key in enumerate(valid_cols, start=1):
            _, _, align = col_meta[col_key]
            val = o.get(col_key, "")
            c = ws.cell(row=r, column=idx, value=val)
            c.font = font_body
            c.border = border_cell
            c.alignment = Alignment(horizontal=align, vertical="center")
            if r_offset % 2 == 1:
                c.fill = fill_zebra
            if col_key == "price":
                c.number_format = CURRENCY_FMT

    if include_total and orders:
        end_row = start_row + len(orders) - 1
        tot_r = end_row + 1
        for idx, col_key in enumerate(valid_cols, start=1):
            c = ws.cell(row=tot_r, column=idx)
            c.fill = fill_total
            c.border = border_cell
            c.font = font_bold
            if idx == 1 and col_key not in {"qty", "price"}:
                c.value = "TOTAL"
                c.alignment = Alignment(horizontal="center")
            elif col_key == "qty":
                col_let = get_column_letter(idx)
                c.value = f"=SUM({col_let}{start_row}:{col_let}{end_row})"
                c.alignment = Alignment(horizontal="center")
            elif col_key == "price":
                col_let = get_column_letter(idx)
                c.value = f"=SUM({col_let}{start_row}:{col_let}{end_row})"
                c.number_format = CURRENCY_FMT
                c.alignment = Alignment(horizontal="right")

    ws.freeze_panes = "A5"
    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output


# =======================
# HEALTH CHECK
# =======================
@app.get("/health")
def health():
    return {"message": "CafePilot Backend is running"}


# =======================
# IMAGE UPLOAD (CLOUDINARY CDN)
# =======================
@app.post("/upload-image")
async def upload_image(
    file: UploadFile = File(...),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        raise HTTPException(
            status_code=400,
            detail="Only jpg, jpeg, png, webp, gif images are allowed",
        )

    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    try:
        result = cloudinary.uploader.upload(
            contents,
            folder="cafepilot_menu",
            resource_type="image",
        )
        return {"image_url": result["secure_url"]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Image upload failed: {str(e)}")


# =======================
# AUTH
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
        "access_token": token, "token_type": "bearer",
        "manager_id": manager.id, "cafe_id": cafe.id, "full_name": manager.full_name,
    }


@app.post("/auth/login", response_model=schemas.TokenResponse)
def login_manager(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    email = form_data.username.strip().lower()
    manager = db.query(models.Manager).filter(func.lower(models.Manager.email) == email).first()
    if not manager or not auth.verify_password(form_data.password, manager.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = auth.create_access_token({"sub": str(manager.id), "cafe_id": manager.cafe_id})
    return {
        "access_token": token, "token_type": "bearer",
        "manager_id": manager.id, "cafe_id": manager.cafe_id, "full_name": manager.full_name,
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
        raise HTTPException(status_code=400, detail=f"Table {payload.table_number} already exists")
    token = str(uuid.uuid4())
    table = models.Table(cafe_id=manager.cafe_id, table_number=payload.table_number, qr_token=token)
    db.add(table)
    db.commit()
    db.refresh(table)
    return {"id": table.id, "table_number": table.table_number, "qr_token": table.qr_token, "qr_image_url": f"/tables/{table.qr_token}/qr"}


@app.get("/tables")
def list_tables(db: Session = Depends(get_db), manager: models.Manager = Depends(auth.get_current_manager)):
    tables = db.query(models.Table).filter(models.Table.cafe_id == manager.cafe_id).order_by(models.Table.table_number.asc()).all()
    return [{"id": t.id, "table_number": t.table_number, "qr_token": t.qr_token, "qr_image_url": f"/tables/{t.qr_token}/qr"} for t in tables]


@app.delete("/tables/{table_id}")
def delete_table(table_id: int, db: Session = Depends(get_db), manager: models.Manager = Depends(auth.get_current_manager)):
    table = db.query(models.Table).filter(models.Table.id == table_id, models.Table.cafe_id == manager.cafe_id).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")
    db.delete(table)
    db.commit()
    return {"message": f"Table {table.table_number} deleted"}


@app.post("/tables/{table_number}/close-bill")
def close_table_bill(
    table_number: int,
    customer_name: str | None = Query(None),
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    table = db.query(models.Table).filter(
        models.Table.cafe_id == manager.cafe_id,
        models.Table.table_number == table_number,
    ).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")

    if customer_name and customer_name.strip():
        with engine.begin() as conn:
            res = conn.execute(
                text(
                    "UPDATE orders SET is_billed = TRUE "
                    "WHERE cafe_id = :cid AND table_id = :tid "
                    "AND LOWER(COALESCE(customer_name, 'Guest')) = LOWER(:cname) "
                    "AND (is_billed = FALSE OR is_billed IS NULL)"
                ),
                {"cid": manager.cafe_id, "tid": table.id, "cname": customer_name.strip()},
            )
    else:
        with engine.begin() as conn:
            res = conn.execute(
                text(
                    "UPDATE orders SET is_billed = TRUE "
                    "WHERE cafe_id = :cid AND table_id = :tid "
                    "AND (is_billed = FALSE OR is_billed IS NULL)"
                ),
                {"cid": manager.cafe_id, "tid": table.id},
            )

    return {"closed_count": res.rowcount, "table_number": table_number}


@app.get("/tables/{qr_token}/qr")
def generate_qr_code(qr_token: str, request: Request, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.qr_token == qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")
    base_url = get_public_base_url(request)
    qr = qrcode.make(f"{base_url}/?qr={qr_token}")
    buf = io.BytesIO()
    qr.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")


@app.get("/tables/validate/{qr_token}")
def validate_qr_token(qr_token: str, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.qr_token == qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Invalid QR code")
    return {"cafe_id": table.cafe_id, "cafe_name": table.cafe.name, "table_id": table.id, "table_number": table.table_number}


# =======================
# MENU
# =======================
@app.get("/cafes/{cafe_id}/menu")
def get_menu(cafe_id: int, db: Session = Depends(get_db)):
    items = (
        db.query(models.MenuItem)
        .filter(models.MenuItem.cafe_id == cafe_id)
        .order_by(models.MenuItem.id.asc())
        .all()
    )
    bestseller_map = fetch_menu_bestseller_map([i.id for i in items])
    return [
        {
            "id": i.id,
            "cafe_id": i.cafe_id,
            "name": i.name,
            "category": i.category,
            "price": i.price,
            "is_available": bool(i.is_available),
            "image_url": i.image_url,
            "is_bestseller": bestseller_map.get(i.id, False),
        }
        for i in items
    ]


@app.post("/menu")
def add_menu_item(
    payload: dict,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    is_bestseller = bool(payload.get("is_bestseller", False))
    name = str(payload.get("name", "")).strip()
    category = str(payload.get("category", "Hot Beverages")).strip()
    price = float(payload.get("price", 0))
    is_available = bool(payload.get("is_available", True))
    image_url = (payload.get("image_url") or "").strip() or None

    item = models.MenuItem(
        cafe_id=manager.cafe_id,
        name=name,
        category=category,
        price=price,
        is_available=is_available,
        image_url=image_url,
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    with engine.begin() as conn:
        conn.execute(
            text("UPDATE menu_items SET is_bestseller = :bs WHERE id = :iid"),
            {"bs": is_bestseller, "iid": item.id},
        )

    return {
        "id": item.id,
        "cafe_id": item.cafe_id,
        "name": item.name,
        "category": item.category,
        "price": item.price,
        "is_available": bool(item.is_available),
        "image_url": item.image_url,
        "is_bestseller": is_bestseller,
    }


@app.patch("/menu/{item_id}")
def update_menu_item(
    item_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    item = (
        db.query(models.MenuItem)
        .filter(
            models.MenuItem.id == item_id,
            models.MenuItem.cafe_id == manager.cafe_id,
        )
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")

    if "name" in payload and isinstance(payload["name"], str):
        item.name = payload["name"].strip()
    if "category" in payload and isinstance(payload["category"], str):
        item.category = payload["category"].strip()
    if "price" in payload and payload["price"] is not None:
        item.price = float(payload["price"])
    if "is_available" in payload:
        item.is_available = bool(payload["is_available"])
    if "image_url" in payload:
        item.image_url = (payload["image_url"] or "").strip() or None

    db.commit()
    db.refresh(item)

    if "is_bestseller" in payload:
        with engine.begin() as conn:
            conn.execute(
                text("UPDATE menu_items SET is_bestseller = :bs WHERE id = :iid"),
                {"bs": bool(payload["is_bestseller"]), "iid": item.id},
            )

    bestseller_map = fetch_menu_bestseller_map([item.id])
    return {
        "id": item.id,
        "cafe_id": item.cafe_id,
        "name": item.name,
        "category": item.category,
        "price": item.price,
        "is_available": bool(item.is_available),
        "image_url": item.image_url,
        "is_bestseller": bestseller_map.get(item.id, False),
    }


@app.delete("/menu/category/{category_name}")
def delete_menu_category(
    category_name: str,
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    target = category_name.strip()
    items = (
        db.query(models.MenuItem)
        .filter(
            models.MenuItem.cafe_id == manager.cafe_id,
            func.lower(models.MenuItem.category) == target.lower(),
        )
        .all()
    )
    if not items:
        raise HTTPException(status_code=404, detail=f"No items found in category '{target}'")

    item_ids = [i.id for i in items]
    db.query(models.OrderItem).filter(
        models.OrderItem.menu_item_id.in_(item_ids)
    ).delete(synchronize_session=False)

    deleted_count = (
        db.query(models.MenuItem)
        .filter(models.MenuItem.id.in_(item_ids))
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"message": f"Deleted category '{target}' ({deleted_count} items removed)"}


@app.delete("/menu/{item_id}")
def delete_menu_item(item_id: int, db: Session = Depends(get_db), manager: models.Manager = Depends(auth.get_current_manager)):
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id, models.MenuItem.cafe_id == manager.cafe_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")

    db.query(models.OrderItem).filter(
        models.OrderItem.menu_item_id == item.id
    ).delete(synchronize_session=False)

    db.delete(item)
    db.commit()
    return {"message": f"Menu item '{item.name}' deleted"}


# =======================
# ORDERS
# =======================
@app.post("/orders")
def place_order(payload: dict, db: Session = Depends(get_db)):
    qr_token = payload.get("qr_token", "")
    table = db.query(models.Table).filter(models.Table.qr_token == qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Invalid QR code")

    items = payload.get("items") or []
    if not items:
        raise HTTPException(status_code=400, detail="Order must include at least one item")

    customer_name = (payload.get("customer_name") or "Guest").strip() or "Guest"
    cooking_note = (payload.get("cooking_note") or "").strip()[:300] or None
    tracking_token = generate_unique_3digit_token(db, table.cafe_id)

    order = models.Order(
        cafe_id=table.cafe_id,
        table_id=table.id,
        customer_name=customer_name,
        status="pending",
        total_amount=0.0,
    )
    db.add(order)
    db.flush()

    total = 0.0
    for entry in items:
        qty = int(entry.get("quantity", 0))
        if qty <= 0:
            raise HTTPException(status_code=400, detail="Quantity must be at least 1")
        menu_item = db.query(models.MenuItem).filter(
            models.MenuItem.id == int(entry["menu_item_id"]),
            models.MenuItem.cafe_id == table.cafe_id,
            models.MenuItem.is_available == True,
        ).first()
        if not menu_item:
            raise HTTPException(status_code=404, detail="Menu item unavailable")
        total += menu_item.price * qty
        db.add(models.OrderItem(
            order_id=order.id,
            menu_item_id=menu_item.id,
            quantity=qty,
            unit_price=menu_item.price,
        ))

    order.total_amount = total
    db.commit()

    with engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE orders SET tracking_token = :tok, cooking_note = :note, is_billed = :billed "
                "WHERE id = :oid"
            ),
            {"tok": tracking_token, "note": cooking_note, "billed": False, "oid": order.id},
        )

    db.refresh(order)
    return {
        "order_id": order.id,
        "tracking_token": tracking_token,
        "customer_name": order.customer_name,
        "cooking_note": cooking_note or "",
        "is_billed": False,
        "status": order.status,
        "total_amount": order.total_amount,
        "created_at": order.created_at,
    }


@app.get("/orders")
def get_orders(
    scope: str = Query("all"),
    start_date: str | None = Query(None),
    end_date: str | None = Query(None),
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    orders = (
        db.query(models.Order)
        .filter(models.Order.cafe_id == manager.cafe_id)
        .order_by(models.Order.created_at.desc())
        .all()
    )
    if scope.strip().lower() == "today":
        today_ist = datetime.now(IST).date()
        orders = filter_orders_by_ist_dates(orders, today_ist, today_ist)
    elif start_date or end_date:
        today_ist = datetime.now(IST).date()
        s = date.fromisoformat(start_date) if start_date else date(2000, 1, 1)
        e = date.fromisoformat(end_date) if end_date else today_ist
        orders = filter_orders_by_ist_dates(orders, s, e)

    extras = fetch_order_extras([o.id for o in orders])
    return [
        {
            "order_id": o.id,
            "tracking_token": extras.get(o.id, {}).get("tracking_token", ""),
            "cooking_note": extras.get(o.id, {}).get("cooking_note", ""),
            "is_billed": extras.get(o.id, {}).get("is_billed", False),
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


@app.get("/orders/track")
def track_orders(
    ids: str | None = Query(None),
    token: str | None = Query(None),
    db: Session = Depends(get_db),
):
    matched_orders: list[models.Order] = []

    if token and token.strip():
        clean_tok = token.replace("#", "").strip()
        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT id FROM orders WHERE tracking_token = :tok ORDER BY id DESC LIMIT 1"),
                {"tok": clean_tok},
            ).fetchone()
        if row:
            o = db.query(models.Order).filter(models.Order.id == row[0]).first()
            if o:
                matched_orders = [o]
    elif ids:
        parsed_ids = [int(r.strip()) for r in ids.split(",") if r.strip().isdigit()]
        if parsed_ids:
            matched_orders = (
                db.query(models.Order)
                .filter(models.Order.id.in_(parsed_ids))
                .order_by(models.Order.created_at.desc())
                .all()
            )

    extras = fetch_order_extras([o.id for o in matched_orders])
    return [
        {
            "order_id": o.id,
            "tracking_token": extras.get(o.id, {}).get("tracking_token", ""),
            "cooking_note": extras.get(o.id, {}).get("cooking_note", ""),
            "is_billed": extras.get(o.id, {}).get("is_billed", False),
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
        for o in matched_orders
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
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == manager.cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    order.status = new_status
    db.commit()
    return {"order_id": order.id, "status": order.status}


# =======================
# SERVICE ALERTS
# =======================
@app.post("/alerts")
def create_service_alert(payload: dict, db: Session = Depends(get_db)):
    global ALERT_COUNTER
    qr_token = payload.get("qr_token", "")
    alert_type = payload.get("alert_type", "waiter")
    if alert_type not in {"waiter", "bill"}:
        raise HTTPException(status_code=400, detail="Invalid alert type")

    table = db.query(models.Table).filter(models.Table.qr_token == qr_token).first()
    if not table:
        raise HTTPException(status_code=404, detail="Invalid QR code")

    ALERT_COUNTER += 1
    alert = {
        "id": ALERT_COUNTER,
        "table_number": table.table_number,
        "alert_type": alert_type,
        "created_at": datetime.now(IST).strftime("%I:%M %p"),
    }
    SERVICE_ALERTS.insert(0, alert)
    return alert


@app.get("/alerts")
def list_service_alerts(manager: models.Manager = Depends(auth.get_current_manager)):
    return SERVICE_ALERTS


@app.delete("/alerts/{alert_id}")
def dismiss_service_alert(alert_id: int, manager: models.Manager = Depends(auth.get_current_manager)):
    global SERVICE_ALERTS
    SERVICE_ALERTS = [a for a in SERVICE_ALERTS if a["id"] != alert_id]
    return {"dismissed": alert_id}


# =======================
# ANALYTICS & EXCEL EXPORT
# =======================
@app.get("/analytics")
def get_analytics(
    mode: str = Query("fy"),
    target_date: str | None = Query(None, alias="date"),
    year: int | None = Query(None),
    month: int | None = Query(None),
    start_date: str | None = Query(None),
    end_date: str | None = Query(None),
    fy_start_month: int = Query(4, ge=1, le=12),
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    start_d, end_d, label = resolve_period(mode, target_date, year, month, start_date, end_date, fy_start_month)
    return compute_analytics_payload(db, manager.cafe_id, start_d, end_d, label)


@app.get("/analytics/export")
def export_analytics_excel(
    mode: str = Query("fy"),
    target_date: str | None = Query(None, alias="date"),
    year: int | None = Query(None),
    month: int | None = Query(None),
    start_date: str | None = Query(None),
    end_date: str | None = Query(None),
    fy_start_month: int = Query(4, ge=1, le=12),
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    start_d, end_d, label = resolve_period(mode, target_date, year, month, start_date, end_date, fy_start_month)
    data = compute_analytics_payload(db, manager.cafe_id, start_d, end_d, label)
    cafe = db.query(models.Cafe).filter(models.Cafe.id == manager.cafe_id).first()
    buf = build_styled_excel(data, cafe.name if cafe else "CafePilot")
    filename = f"CafePilot_Sales_{start_d.isoformat()}_to_{end_d.isoformat()}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/analytics/export-custom")
def export_custom_list_excel(
    mode: str = Query("month"),
    target_date: str | None = Query(None, alias="date"),
    year: int | None = Query(None),
    month: int | None = Query(None),
    start_date: str | None = Query(None),
    end_date: str | None = Query(None),
    fy_start_month: int = Query(4, ge=1, le=12),
    columns: str = Query("order_id,date,table,customer_name,items,qty,price"),
    include_total: bool = Query(True),
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    start_d, end_d, label = resolve_period(
        mode, target_date, year, month, start_date, end_date, fy_start_month
    )
    all_orders = (
        db.query(models.Order)
        .filter(models.Order.cafe_id == manager.cafe_id)
        .order_by(models.Order.created_at.desc())
        .all()
    )
    period_orders = [
        o for o in filter_orders_by_ist_dates(all_orders, start_d, end_d)
        if o.status != "cancelled"
    ]

    rows = []
    for o in period_orders:
        dt_ist = to_ist(o.created_at)
        items_str = ", ".join(f"{oi.menu_item.name} x{oi.quantity}" for oi in o.items)
        qty_sum = sum(oi.quantity for oi in o.items)
        rows.append({
            "order_id": f"#{o.id}",
            "date": dt_ist.strftime("%Y-%m-%d"),
            "time": dt_ist.strftime("%I:%M %p"),
            "table": f"Table {o.table.table_number}",
            "customer_name": (o.customer_name or "Guest").strip() or "Guest",
            "items": items_str,
            "qty": qty_sum,
            "price": round(o.total_amount, 2),
        })

    col_list = [c.strip() for c in columns.split(",") if c.strip()]
    cafe = db.query(models.Cafe).filter(models.Cafe.id == manager.cafe_id).first()
    buf = build_custom_orders_excel(
        rows, col_list, include_total, label, cafe.name if cafe else "CafePilot"
    )
    filename = f"CafePilot_Custom_{start_d.isoformat()}_to_{end_d.isoformat()}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# =======================
# PROTECTED SALES & CUSTOMER RESET (Visible in /docs only)
# =======================
@app.post("/admin/reset-sales", tags=["Admin Maintenance"])
def reset_sales_and_customers(
    password: str = Query(..., description="Your Manager login password"),
    confirm: str = Query(..., description="Type RESET to confirm"),
    db: Session = Depends(get_db),
    manager: models.Manager = Depends(auth.get_current_manager),
):
    if confirm.strip() != "RESET":
        raise HTTPException(
            status_code=400,
            detail="Confirmation failed. Type RESET (all caps) in the confirm field.",
        )

    if not auth.verify_password(password, manager.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid manager password. Reset aborted.",
        )

    order_ids = [
        row[0]
        for row in db.query(models.Order.id)
        .filter(models.Order.cafe_id == manager.cafe_id)
        .all()
    ]

    deleted_orders = len(order_ids)

    if order_ids:
        db.query(models.OrderItem).filter(
            models.OrderItem.order_id.in_(order_ids)
        ).delete(synchronize_session=False)

        db.query(models.Order).filter(
            models.Order.cafe_id == manager.cafe_id
        ).delete(synchronize_session=False)

        db.commit()

    global SERVICE_ALERTS
    SERVICE_ALERTS = []

    return {
        "message": "Sales revenue and customer order history reset to zero.",
        "deleted_orders": deleted_orders,
        "preserved": ["menu_items", "tables", "qr_codes", "manager_account"],
    }


# =======================
# SERVE REACT FRONTEND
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