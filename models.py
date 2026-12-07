from typing import Literal, Optional

from pydantic import BaseModel, Field

Audience = Literal["all", "students", "teachers"]


class AnnouncementCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=5000)
    audience: Audience = "all"


class AnnouncementUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=120)
    body: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    audience: Optional[Audience] = None


class Announcement(AnnouncementCreate):
    id: str
    created_by: str
    created_at: str
    updated_at: Optional[str] = None


class Summary(BaseModel):
    id: str
    summary: str
