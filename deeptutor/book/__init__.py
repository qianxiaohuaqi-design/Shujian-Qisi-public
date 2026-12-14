"""
Book Engine
===========

Independent runtime engine that compiles user inputs (chat history, notebooks,
knowledge bases, intent) into structured, block-based, interactive "living
books". Sits parallel to ``ChatOrchestrator`` and reuses the existing
``ToolRegistry`` / ``CapabilityRegistry`` / ``StreamBus`` plumbing.
"""

from .engine import BookEngine, get_book_engine
from .models import (
    Block,
    BlockStatus,
    BlockType,
    Book,
    BookInputs,
    BookPreset,
    BookProposal,
    BookStatus,
    Chapter,
    LessonPlanType,
    Page,
    PageStatus,
    Progress,
    Spine,
)

__all__ = [
    "BookEngine",
    "get_book_engine",
    "Book",
    "BookInputs",
    "BookPreset",
    "BookProposal",
    "BookStatus",
    "Spine",
    "Chapter",
    "LessonPlanType",
    "Page",
    "PageStatus",
    "Block",
    "BlockType",
    "BlockStatus",
    "Progress",
]
