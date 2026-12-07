import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status

from ..auth import get_current_user, require_admin
from ..firebase import get_db
from ..logging_config import log
from ..models import Announcement, AnnouncementCreate, AnnouncementUpdate, Summary
from ..services import gemini

logger = logging.getLogger("cdm.announcements")
router = APIRouter(prefix="/announcements", tags=["Announcements"])
COLLECTION = "announcements"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _doc_or_404(doc_id: str):
    ref = get_db().collection(COLLECTION).document(doc_id)
    snap = ref.get()
    if not snap.exists:
        raise HTTPException(status_code=404, detail="Announcement not found")
    return ref, snap


def _to_model(snap) -> Announcement:
    return Announcement(id=snap.id, **snap.to_dict())


@router.post("", response_model=Announcement, status_code=status.HTTP_201_CREATED)
def create_announcement(data: AnnouncementCreate, user: dict = Depends(require_admin)):
    ref = get_db().collection(COLLECTION).document()
    doc = {**data.model_dump(), "created_by": user["uid"], "created_at": _now(), "updated_at": None}
    ref.set(doc)
    log(logger, logging.INFO, "announcement created", id=ref.id, uid=user["uid"])
    return Announcement(id=ref.id, **doc)


@router.get("", response_model=list[Announcement])
def list_announcements(user: dict = Depends(get_current_user)):
    snaps = get_db().collection(COLLECTION).order_by("created_at", direction="DESCENDING").stream()
    return [_to_model(s) for s in snaps]


@router.get("/{doc_id}", response_model=Announcement)
def get_announcement(doc_id: str, user: dict = Depends(get_current_user)):
    _, snap = _doc_or_404(doc_id)
    return _to_model(snap)


@router.patch("/{doc_id}", response_model=Announcement)
def update_announcement(doc_id: str, data: AnnouncementUpdate, user: dict = Depends(require_admin)):
    ref, _ = _doc_or_404(doc_id)
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail="No fields to update")
    ref.update({**changes, "updated_at": _now()})
    log(logger, logging.INFO, "announcement updated", id=doc_id, fields=list(changes), uid=user["uid"])
    return _to_model(ref.get())


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement(doc_id: str, user: dict = Depends(require_admin)):
    ref, _ = _doc_or_404(doc_id)
    ref.delete()
    log(logger, logging.INFO, "announcement deleted", id=doc_id, uid=user["uid"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{doc_id}/summary", response_model=Summary)
def summarize_announcement(doc_id: str, user: dict = Depends(get_current_user)):
    """Uses the Gemini API to summarise an announcement."""
    _, snap = _doc_or_404(doc_id)
    d = snap.to_dict()
    try:
        text = gemini.summarize(f"{d['title']}\n{d['body']}")
    except Exception:
        raise HTTPException(status_code=502, detail="AI summary service is unavailable")
    return Summary(id=doc_id, summary=text)
