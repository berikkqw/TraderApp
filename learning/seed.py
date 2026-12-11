"""Create synthetic records only in the separate educational database."""
from decimal import Decimal
from sqlmodel import Session, select
from app.database.db import engine, init_db
from app.database.models import Account, Strategy, Trade, CashTransaction


def seed(target=engine):
    init_db(target)
    with Session(target) as session:
        # Never overwrite existing data or add duplicate demonstration batches.
        if any(session.exec(select(model)).first() is not None for model in (Account, Strategy, Trade, CashTransaction)):
            return False
        for i, name in enumerate(("ICT 1 M15-M1", "ICT 2 H4-M5", "ICT + SMC H1-M5"), 1):
            account = Account(name=f"Demo account {i}", currency="USDT", starting_balance_minor=500000)
            strategy = Strategy(name=name, description="Synthetic laboratory example")
            session.add(Trade(account=account, strategy=strategy, symbol="BTCUSDT", side="buy",
                              volume=Decimal("0.001"), entry_price=Decimal("60000"), pnl_minor=100*i))
            session.add(CashTransaction(account=account, kind="deposit", amount_minor=10000))
        session.commit()
        return True


if __name__ == "__main__":
    print("Demo records created." if seed() else "Existing data preserved; seed skipped.")
    with Session(engine) as session:
        for model in (Account, Strategy, Trade, CashTransaction):
            print(model.__name__, len(session.exec(select(model)).all()))
