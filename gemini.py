import logging
import time

from google import genai

from ..config import get_settings
from ..logging_config import log

logger = logging.getLogger("cdm.gemini")


def summarize(text: str) -> str:
    """External service call: ask Gemini for a short, student-friendly summary."""
    s = get_settings()
    client = genai.Client(api_key=s.gemini_api_key)
    prompt = (
        "Summarize this school announcement in 2 short sentences for students. "
        "Keep dates and deadlines.\n\n" + text
    )
    start = time.perf_counter()
    try:
        resp = client.models.generate_content(model=s.gemini_model, contents=prompt)
    except Exception as exc:
        log(logger, logging.ERROR, "gemini call failed", model=s.gemini_model, error=str(exc))
        raise
    log(logger, logging.INFO, "gemini call ok", model=s.gemini_model,
        duration_ms=round((time.perf_counter() - start) * 1000))
    return (resp.text or "").strip()
