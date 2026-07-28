from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.core.database import get_db
from app.models import User
from app.schemas.contact import SearchResult

router = APIRouter()

SUGGESTIONS_LIMIT = 10


@router.get("/search", response_model=SearchResult)
async def search_users(
    q: str = Query(..., min_length=1, max_length=30),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SearchResult:
    exact_match = await db.scalar(
        select(User).where(func.lower(User.username) == q.lower(), User.id != current_user.id)
    )

    suggestions_stmt = (
        select(User)
        .where(User.username.ilike(f"%{q}%"), User.id != current_user.id)
        .order_by(User.username)
        .limit(SUGGESTIONS_LIMIT)
    )
    suggestions = [
        user
        for user in (await db.scalars(suggestions_stmt)).all()
        if exact_match is None or user.id != exact_match.id
    ]

    return SearchResult(exact_match=exact_match, suggestions=suggestions)
