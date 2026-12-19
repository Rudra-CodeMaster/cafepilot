from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Local SQLite database (creates a file named cafepilot.db)
# Later for PostgreSQL, just change this line to:
# DATABASE_URL = "postgresql://username:password@localhost/cafepilot"
DATABASE_URL = "sqlite:///./cafepilot.db"

engine = create_engine(
    DATABASE_URL, connect_args={"check_same_thread": False}  # Remove connect_args when using PostgreSQL
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()