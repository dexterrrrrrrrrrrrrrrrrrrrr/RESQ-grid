from typing import Literal

import os
import secrets

from fastapi import FastAPI, Header, HTTPException
from .optimizer import Problem, solve
from pydantic import BaseModel

app = FastAPI(title="RESQ Grid Intelligence", version="0.0.0")


class Health(BaseModel):
    service: Literal["intelligence"] = "intelligence"
    status: Literal["ok"] = "ok"
    phase: Literal[0] = 0


@app.get("/health", response_model=Health)
def health() -> Health:
    return Health()



@app.post("/optimize")
def optimize(problem: Problem, x_internal_token: str = Header(default="")) -> dict:
    expected = os.getenv("INTELLIGENCE_TOKEN", "")
    if not expected or not secrets.compare_digest(x_internal_token, expected):
        raise HTTPException(401, "Unauthorized")
    return solve(problem)
