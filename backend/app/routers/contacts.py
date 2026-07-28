import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from redis.asyncio import Redis
from sqlalchemy import and_, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.dependencies import get_current_user
from app.core.database import get_db
from app.core.rate_limit import enforce_rate_limit
from app.core.redis import get_redis
from app.models import Block, Contact, ContactRequest, ContactRequestStatus, Message, User
from app.schemas.contact import ContactPublic, ContactRequestCreate, ContactRequestPublic
from app.schemas.message import MessagePublic
from app.websockets.manager import manager

router = APIRouter()

CONTACT_REQUEST_RATE_LIMIT = 20
CONTACT_REQUEST_RATE_WINDOW_SECONDS = 60 * 60
MESSAGE_HISTORY_DEFAULT_LIMIT = 50
MESSAGE_HISTORY_MAX_LIMIT = 100


def _to_contact_public(
    contact: Contact,
    current_user_id: uuid.UUID,
    blocked_by_me: bool = False,
    blocked_by_them: bool = False,
) -> ContactPublic:
    other_user = contact.user_b if contact.user_a_id == current_user_id else contact.user_a
    return ContactPublic(
        id=contact.id,
        user=other_user,
        created_at=contact.created_at,
        blocked_by_me=blocked_by_me,
        blocked_by_them=blocked_by_them,
        online=manager.is_online(other_user.id),
    )


def _other_user_id(contact: Contact, current_user_id: uuid.UUID) -> uuid.UUID:
    return contact.user_b_id if contact.user_a_id == current_user_id else contact.user_a_id


async def _get_contact_for_user(db: AsyncSession, contact_id: uuid.UUID, user_id: uuid.UUID) -> Contact:
    contact = await _load_contact(db, contact_id)
    if contact is None or user_id not in (contact.user_a_id, contact.user_b_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Contacto no encontrado")
    return contact


async def _get_block_status(
    db: AsyncSession, user_id: uuid.UUID, other_user_id: uuid.UUID
) -> tuple[bool, bool]:
    blocks = (
        await db.scalars(
            select(Block).where(
                or_(
                    and_(Block.blocker_id == user_id, Block.blocked_id == other_user_id),
                    and_(Block.blocker_id == other_user_id, Block.blocked_id == user_id),
                )
            )
        )
    ).all()
    blocked_by_me = any(b.blocker_id == user_id for b in blocks)
    blocked_by_them = any(b.blocker_id == other_user_id for b in blocks)
    return blocked_by_me, blocked_by_them


async def _load_contact_request(db: AsyncSession, request_id: uuid.UUID) -> ContactRequest | None:
    stmt = (
        select(ContactRequest)
        .options(selectinload(ContactRequest.sender), selectinload(ContactRequest.receiver))
        .where(ContactRequest.id == request_id)
    )
    return await db.scalar(stmt)


async def _load_contact(db: AsyncSession, contact_id: uuid.UUID) -> Contact:
    stmt = (
        select(Contact)
        .options(selectinload(Contact.user_a), selectinload(Contact.user_b))
        .where(Contact.id == contact_id)
    )
    return await db.scalar(stmt)


@router.post(
    "/contact-requests", response_model=ContactRequestPublic, status_code=status.HTTP_201_CREATED
)
async def send_contact_request(
    payload: ContactRequestCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> ContactRequest:
    if payload.receiver_id == current_user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No puedes enviarte una solicitud a ti mismo")

    receiver = await db.get(User, payload.receiver_id)
    if receiver is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")

    blocked = await db.scalar(
        select(Block).where(
            or_(
                and_(Block.blocker_id == current_user.id, Block.blocked_id == receiver.id),
                and_(Block.blocker_id == receiver.id, Block.blocked_id == current_user.id),
            )
        )
    )
    if blocked is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No puedes enviar una solicitud a este usuario")

    user_a_id, user_b_id = sorted([current_user.id, receiver.id])
    existing_contact = await db.scalar(
        select(Contact).where(Contact.user_a_id == user_a_id, Contact.user_b_id == user_b_id)
    )
    if existing_contact is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya son contactos")

    existing_pending = await db.scalar(
        select(ContactRequest).where(
            ContactRequest.status == ContactRequestStatus.PENDING,
            or_(
                and_(
                    ContactRequest.sender_id == current_user.id,
                    ContactRequest.receiver_id == receiver.id,
                ),
                and_(
                    ContactRequest.sender_id == receiver.id,
                    ContactRequest.receiver_id == current_user.id,
                ),
            ),
        )
    )
    if existing_pending is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una solicitud pendiente entre ambos usuarios")

    await enforce_rate_limit(
        redis,
        f"rate:contact_requests:{current_user.id}",
        limit=CONTACT_REQUEST_RATE_LIMIT,
        window_seconds=CONTACT_REQUEST_RATE_WINDOW_SECONDS,
    )

    contact_request = ContactRequest(sender_id=current_user.id, receiver_id=receiver.id)
    db.add(contact_request)
    await db.commit()

    return await _load_contact_request(db, contact_request.id)


@router.get("/contact-requests/received", response_model=list[ContactRequestPublic])
async def list_received_requests(
    status_filter: ContactRequestStatus | None = Query(None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ContactRequest]:
    stmt = (
        select(ContactRequest)
        .options(selectinload(ContactRequest.sender), selectinload(ContactRequest.receiver))
        .where(ContactRequest.receiver_id == current_user.id)
        .order_by(ContactRequest.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(ContactRequest.status == status_filter)
    return list((await db.scalars(stmt)).all())


@router.get("/contact-requests/sent", response_model=list[ContactRequestPublic])
async def list_sent_requests(
    status_filter: ContactRequestStatus | None = Query(None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ContactRequest]:
    stmt = (
        select(ContactRequest)
        .options(selectinload(ContactRequest.sender), selectinload(ContactRequest.receiver))
        .where(ContactRequest.sender_id == current_user.id)
        .order_by(ContactRequest.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(ContactRequest.status == status_filter)
    return list((await db.scalars(stmt)).all())


@router.post("/contact-requests/{request_id}/accept", response_model=ContactPublic)
async def accept_contact_request(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContactPublic:
    contact_request = await _load_contact_request(db, request_id)
    if contact_request is None or contact_request.receiver_id != current_user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Solicitud no encontrada")
    if contact_request.status != ContactRequestStatus.PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "La solicitud ya fue respondida")

    contact_request.status = ContactRequestStatus.ACCEPTED
    contact_request.responded_at = datetime.now(timezone.utc)

    user_a_id, user_b_id = sorted([contact_request.sender_id, contact_request.receiver_id])
    contact = await db.scalar(
        select(Contact).where(Contact.user_a_id == user_a_id, Contact.user_b_id == user_b_id)
    )
    if contact is None:
        contact = Contact(user_a_id=user_a_id, user_b_id=user_b_id)
        db.add(contact)

    await db.commit()

    contact = await _load_contact(db, contact.id)
    return _to_contact_public(contact, current_user.id)


@router.post("/contact-requests/{request_id}/reject", status_code=status.HTTP_204_NO_CONTENT)
async def reject_contact_request(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    contact_request = await db.get(ContactRequest, request_id)
    if contact_request is None or contact_request.receiver_id != current_user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Solicitud no encontrada")
    if contact_request.status != ContactRequestStatus.PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "La solicitud ya fue respondida")

    contact_request.status = ContactRequestStatus.REJECTED
    contact_request.responded_at = datetime.now(timezone.utc)
    await db.commit()


@router.get("/contacts", response_model=list[ContactPublic])
async def list_contacts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ContactPublic]:
    stmt = (
        select(Contact)
        .options(selectinload(Contact.user_a), selectinload(Contact.user_b))
        .where(or_(Contact.user_a_id == current_user.id, Contact.user_b_id == current_user.id))
        .order_by(Contact.created_at.desc())
    )
    contacts = (await db.scalars(stmt)).all()

    other_user_ids = [_other_user_id(c, current_user.id) for c in contacts]
    blocks = (
        await db.scalars(
            select(Block).where(
                or_(
                    and_(Block.blocker_id == current_user.id, Block.blocked_id.in_(other_user_ids)),
                    and_(Block.blocked_id == current_user.id, Block.blocker_id.in_(other_user_ids)),
                )
            )
        )
    ).all()
    blocked_by_me = {b.blocked_id for b in blocks if b.blocker_id == current_user.id}
    blocked_by_them = {b.blocker_id for b in blocks if b.blocked_id == current_user.id}

    return [
        _to_contact_public(
            contact,
            current_user.id,
            blocked_by_me=_other_user_id(contact, current_user.id) in blocked_by_me,
            blocked_by_them=_other_user_id(contact, current_user.id) in blocked_by_them,
        )
        for contact in contacts
    ]


@router.post("/contacts/{contact_id}/block", response_model=ContactPublic)
async def block_contact(
    contact_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContactPublic:
    contact = await _get_contact_for_user(db, contact_id, current_user.id)
    other_user_id = _other_user_id(contact, current_user.id)

    existing = await db.scalar(
        select(Block).where(Block.blocker_id == current_user.id, Block.blocked_id == other_user_id)
    )
    if existing is None:
        db.add(Block(blocker_id=current_user.id, blocked_id=other_user_id))
        await db.commit()

    blocked_by_me, blocked_by_them = await _get_block_status(db, current_user.id, other_user_id)
    return _to_contact_public(contact, current_user.id, blocked_by_me, blocked_by_them)


@router.delete("/contacts/{contact_id}/block", response_model=ContactPublic)
async def unblock_contact(
    contact_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContactPublic:
    contact = await _get_contact_for_user(db, contact_id, current_user.id)
    other_user_id = _other_user_id(contact, current_user.id)

    await db.execute(
        delete(Block).where(Block.blocker_id == current_user.id, Block.blocked_id == other_user_id)
    )
    await db.commit()

    blocked_by_me, blocked_by_them = await _get_block_status(db, current_user.id, other_user_id)
    return _to_contact_public(contact, current_user.id, blocked_by_me, blocked_by_them)


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contact(
    contact_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    contact = await _get_contact_for_user(db, contact_id, current_user.id)
    # Borra los mensajes en cascada vía ON DELETE CASCADE (FK messages.contact_id -> contacts.id).
    await db.delete(contact)
    await db.commit()


@router.delete("/contacts/{contact_id}/messages", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    contact_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await _get_contact_for_user(db, contact_id, current_user.id)
    # Borra solo los mensajes; el contacto (y la posibilidad de seguir chateando) se conserva.
    await db.execute(delete(Message).where(Message.contact_id == contact_id))
    await db.commit()


@router.get("/contacts/{contact_id}/messages", response_model=list[MessagePublic])
async def get_conversation_history(
    contact_id: uuid.UUID,
    before: datetime | None = Query(None, description="Devuelve mensajes anteriores a esta fecha"),
    limit: int = Query(MESSAGE_HISTORY_DEFAULT_LIMIT, le=MESSAGE_HISTORY_MAX_LIMIT, gt=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Message]:
    await _get_contact_for_user(db, contact_id, current_user.id)

    stmt = select(Message).where(Message.contact_id == contact_id)
    if before is not None:
        stmt = stmt.where(Message.created_at < before)
    stmt = stmt.order_by(Message.created_at.desc()).limit(limit)

    messages = (await db.scalars(stmt)).all()
    return list(reversed(messages))  # orden ascendente para mostrar en el chat
