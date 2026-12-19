# CafePilot — Smart Cafe Ordering & Management System

CafePilot is a full-stack QR-based table ordering, live kitchen tracking, and cafe management web application built with **React + TypeScript + Tailwind CSS** on the frontend and **FastAPI + SQLAlchemy + SQLite** on the backend.

## Features

- **QR Code Table Ordering**
  - Each table has a unique UUID QR token generated from the manager dashboard.
  - Scanning or opening a table link (`/?qr=<token>`) validates the table against the backend, auto-fills the table number, and locks it as **QR Verified**.
  - Downloadable QR PNG codes and one-click link copying for every table.
- **Real-Time Order & Menu Sync**
  - Automatic 3-second polling keeps **Live Orders**, **Track Your Order**, stock status, prices, and menu images synced across tabs without manual page refreshes.
- **Customer Order Privacy**
  - Customers only see orders placed from their own device (`localStorage`-tracked order IDs) or an exact token lookup (e.g., `#CP-104`).
- **Manager & Kitchen Panel (`/#admin`)**
  - Protected by JWT manager authentication (`/auth/login`).
  - Manage incoming orders (`Pending` → `Preparing` → `Ready` → `Served`).
  - Full menu CRUD (Add, Edit, Delete, In Stock / Out of Stock toggle).
  - Direct image upload from device (`multipart/form-data` stored in backend `uploads/` and served statically).
  - Revenue, active orders, and analytics support.

## Tech Stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS, `lucide-react`
- **Backend:** FastAPI, SQLAlchemy, SQLite, Pydantic, `python-jose` / JWT, `qrcode`
- **Repository Branches:**
  - `frontend` — React/Vite client (`cafepilot-frontend`)
  - `backend` — FastAPI server (`cafepilot-backend`)

## Local Development Setup

### 1. Backend (`backend` branch)
```bash
cd cafepilot-backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload