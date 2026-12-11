from decimal import Decimal
from sqlalchemy import CheckConstraint
from sqlmodel import Field, Relationship, SQLModel


class Account(SQLModel, table=True):
    __table_args__ = (CheckConstraint("starting_balance_minor >= 0"), CheckConstraint("length(trim(name)) > 0"))
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(index=True, min_length=1, max_length=100)
    currency: str = Field(default="USDT", max_length=10)
    starting_balance_minor: int = Field(default=0, ge=0)
    trades: list["Trade"] = Relationship(back_populates="account")
    transactions: list["CashTransaction"] = Relationship(back_populates="account")


class Strategy(SQLModel, table=True):
    __table_args__ = (CheckConstraint("length(trim(name)) > 0"),)
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(index=True, min_length=1)
    description: str = ""
    trades: list["Trade"] = Relationship(back_populates="strategy")


class Trade(SQLModel, table=True):
    __table_args__ = (CheckConstraint("volume > 0 AND entry_price > 0"), CheckConstraint("side IN ('buy','sell')"))
    id: int | None = Field(default=None, primary_key=True)
    account_id: int = Field(foreign_key="account.id", index=True)
    strategy_id: int | None = Field(default=None, foreign_key="strategy.id", index=True)
    symbol: str = Field(min_length=1)
    side: str
    volume: Decimal = Field(gt=0, max_digits=20, decimal_places=8)
    entry_price: Decimal = Field(gt=0, max_digits=20, decimal_places=8)
    pnl_minor: int = 0
    account: Account = Relationship(back_populates="trades")
    strategy: Strategy | None = Relationship(back_populates="trades")


class CashTransaction(SQLModel, table=True):
    __table_args__ = (CheckConstraint("amount_minor > 0"), CheckConstraint("kind IN ('deposit','withdrawal')"))
    id: int | None = Field(default=None, primary_key=True)
    account_id: int = Field(foreign_key="account.id", index=True)
    kind: str
    amount_minor: int = Field(gt=0)
    account: Account = Relationship(back_populates="transactions")
