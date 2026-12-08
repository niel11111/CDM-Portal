import logging

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as fb_auth

from .logging_config import log

logger = logging.getLogger("cdm.auth")
bearer = HTTPBearer(auto_error=False)  # we raise our own 401 so the message is consistent


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    """Verifies a Firebase ID token sent as 'Authorization: Bearer <token>'."""
    if creds is None or creds.scheme.lower() != "bearer":
        log(logger, logging.WARNING, "auth failed: missing bearer token")
        raise _unauthorized("Missing bearer token")
    try:
        decoded = fb_auth.verify_id_token(creds.credentials)
    except Exception as exc:  # expired, malformed, wrong project, revoked...
        log(logger, logging.WARNING, "auth failed: invalid token", reason=type(exc).__name__)
        raise _unauthorized("Invalid or expired token")
    return decoded


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    """Admin = Firebase custom claim role == 'admin'."""
    if user.get("role") != "admin":
        log(logger, logging.WARNING, "forbidden: admin required", uid=user.get("uid"))
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return user
