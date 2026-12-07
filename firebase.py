import logging
import os

import firebase_admin
from firebase_admin import credentials, firestore

from .config import get_settings
from .logging_config import log

logger = logging.getLogger("cdm.firebase")


def init_firebase() -> None:
    """Called once at startup so credential problems show up immediately."""
    if firebase_admin._apps:
        return
    path = get_settings().firebase_credentials_path
    if not os.path.isfile(path):
        raise RuntimeError(f"Firebase credentials file not found at '{path}'. Check FIREBASE_CREDENTIALS_PATH in .env")
    firebase_admin.initialize_app(credentials.Certificate(path))
    log(logger, logging.INFO, "firebase initialised")


def get_db():
    return firestore.client()
