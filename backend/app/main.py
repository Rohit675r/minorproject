from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .monitor import initialize, router


@asynccontextmanager
async def lifespan(app):
    initialize()
    yield


app = FastAPI(title="SmartEnergy API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "PUT"], allow_headers=["*"],
)
app.include_router(router)


@app.get("/")
def root():
    return {"message": "Welcome to SmartEnergy API"}


@app.get("/api/v1/health")
def health_check():
    return {"status": "healthy", "service": "SmartEnergy Backend", "version": "1.0.0"}
