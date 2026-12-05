from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="RESQ Grid Intelligence", version="0.0.0")


class Health(BaseModel):
    service: Literal["intelligence"] = "intelligence"
    status: Literal["ok"] = "ok"
    phase: Literal[0] = 0


@app.get("/health", response_model=Health)
def health() -> Health:
    return Health()
