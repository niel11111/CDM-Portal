import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .firebase import init_firebase
from .logging_config import log, setup_logging
from .routers import announcements

settings = get_settings()
setup_logging(settings.log_level)
logger = logging.getLogger("cdm.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_firebase()
    log(logger, logging.INFO, "server started")
    yield
    log(logger, logging.INFO, "server stopped")


app = FastAPI(
    title="CDM Portal API",
    description="FastAPI microservice for the Colegio de Montalban portal (Firestore + Gemini).",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_logger(request: Request, call_next):
    rid = uuid.uuid4().hex[:8]
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        logger.exception("unhandled error", extra={"extra_data": {"request_id": rid, "path": request.url.path}})
        return JSONResponse(status_code=500, content={"detail": "Internal server error", "request_id": rid})
    log(logger, logging.INFO, "request", request_id=rid, method=request.method, path=request.url.path,
        status=response.status_code, duration_ms=round((time.perf_counter() - start) * 1000))
    response.headers["X-Request-ID"] = rid
    return response


@app.get("/health", tags=["System"])
def health():
    return {"status": "ok"}


app.include_router(announcements.router)
