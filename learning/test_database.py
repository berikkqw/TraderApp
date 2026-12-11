import tempfile
import unittest
from pathlib import Path
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from app.database.db import make_engine
from app.database.models import Account, Trade, CashTransaction
from seed import seed


class DatabaseTests(unittest.TestCase):
    def test_seed_relationships_and_constraints(self):
        with tempfile.TemporaryDirectory() as directory:
            engine = make_engine(Path(directory) / "test.db")
            try:
                self.assertTrue(seed(engine))
                self.assertFalse(seed(engine))
                with Session(engine) as session:
                    accounts = session.exec(select(Account)).all()
                    self.assertEqual(len(accounts), 3)
                    self.assertEqual(len(accounts[0].trades), 1)
                    self.assertIsNotNone(accounts[0].trades[0].strategy)
                    self.assertEqual(len(accounts[0].transactions), 1)
                    for row in (
                        CashTransaction(account_id=9999, kind="deposit", amount_minor=100),
                        CashTransaction(account_id=accounts[0].id, kind="deposit", amount_minor=-1),
                        Trade(account_id=accounts[0].id, symbol="BTCUSDT", side="invalid", volume=1, entry_price=1),
                    ):
                        with self.assertRaises(IntegrityError):
                            session.add(row)
                            session.commit()
                        session.rollback()
            finally:
                engine.dispose()


if __name__ == "__main__":
    unittest.main()
