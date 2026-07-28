import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.routers import auth, contacts, users
from app.websockets import chat as chat_ws

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="ChatWeb API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(users.router, prefix="/users", tags=["users"])
app.include_router(contacts.router, tags=["contacts"])
app.include_router(chat_ws.router, tags=["chat"])


@app.get("/health")
async def health():
    return {"status": "ok"}
