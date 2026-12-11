from pathlib import Path
from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine
from . import models  # Register table metadata before create_all.

DATABASE_PATH = Path(__file__).resolve().parents[2] / "data" / "laboratory.db"


def make_engine(path=DATABASE_PATH, echo=False):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine("sqlite:///" + path.as_posix(), echo=echo)

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
    return engine


engine = make_engine()


def init_db(target=engine):
    SQLModel.metadata.create_all(target)


def get_session():
    with Session(engine) as session:
        yield session
