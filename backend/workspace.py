import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field as PydanticField, field_validator, model_validator
from sqlalchemy import delete, func, update
from sqlalchemy.engine import Engine
from sqlmodel import Field, Session, SQLModel, create_engine, select


def _default_db_path() -> Path:
    return Path(os.getenv("LEARN_ANYTHING_DB", str(Path(__file__).parent / "data" / "learn_anything.db")))


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


_engine: Engine | None = None


def init_db(db_path: Path | None = None) -> Engine:
    global _engine
    target = db_path or _default_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    if _engine is not None:
        _engine.dispose()
    _engine = create_engine(f"sqlite:///{target}", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(_engine)
    return _engine


def get_engine() -> Engine:
    if _engine is None:
        return init_db()
    return _engine


def reset_engine() -> None:
    global _engine
    if _engine is not None:
        _engine.dispose()
        _engine = None


class Project(SQLModel, table=True):
    id: str = Field(default_factory=lambda: uuid4().hex, primary_key=True)
    title: str
    description: str = ""
    created_at: str = Field(default_factory=_now_iso)
    updated_at: str = Field(default_factory=_now_iso)


class Thread(SQLModel, table=True):
    id: str = Field(default_factory=lambda: uuid4().hex, primary_key=True)
    project_id: str | None = Field(default=None, foreign_key="project.id", index=True)
    title: str
    selected_id: str | None = None
    created_at: str = Field(default_factory=_now_iso)
    updated_at: str = Field(default_factory=_now_iso)


class ExchangeRow(SQLModel, table=True):
    __tablename__ = "exchange"

    pk: int | None = Field(default=None, primary_key=True)
    thread_id: str = Field(foreign_key="thread.id", index=True)
    node_id: str
    parent_id: str | None = None
    position: int = 0
    question: str
    answer: str = ""


class ExchangePayload(BaseModel):
    id: str
    parentId: str | None = None
    question: str
    answer: str = ""


class ProjectCreate(BaseModel):
    title: str
    description: str = ""

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Project title cannot be blank")
        return stripped

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        return value.strip()


class ProjectUpdate(BaseModel):
    title: str | None = None
    description: str | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> "ProjectUpdate":
        if "title" in self.model_fields_set:
            if self.title is None or not self.title.strip():
                raise ValueError("Project title cannot be blank")
            self.title = self.title.strip()
        if "description" in self.model_fields_set and self.description is not None:
            self.description = self.description.strip()
        return self


class ThreadCreate(BaseModel):
    title: str = "New thread"
    projectId: str | None = None
    selectedId: str | None = None
    exchanges: list[ExchangePayload] = PydanticField(default_factory=list)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        stripped = value.strip()
        return stripped or "New thread"


class ThreadUpdate(BaseModel):
    title: str | None = None
    projectId: str | None = None
    selectedId: str | None = None
    exchanges: list[ExchangePayload] | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> "ThreadUpdate":
        if "title" in self.model_fields_set:
            if self.title is None or not self.title.strip():
                raise ValueError("Thread title cannot be blank")
            self.title = self.title.strip()
        return self


class ProjectOut(BaseModel):
    id: str
    title: str
    description: str
    createdAt: str
    updatedAt: str


class ThreadSummaryOut(BaseModel):
    id: str
    projectId: str | None
    title: str
    selectedId: str | None
    exchangeCount: int
    createdAt: str
    updatedAt: str


class ThreadDetailOut(ThreadSummaryOut):
    exchanges: list[ExchangePayload]


class WorkspaceOut(BaseModel):
    projects: list[ProjectOut]
    threads: list[ThreadSummaryOut]


def _project_out(project: Project) -> ProjectOut:
    return ProjectOut(
        id=project.id,
        title=project.title,
        description=project.description,
        createdAt=project.created_at,
        updatedAt=project.updated_at,
    )


def _thread_summary_out(thread: Thread, exchange_count: int) -> ThreadSummaryOut:
    return ThreadSummaryOut(
        id=thread.id,
        projectId=thread.project_id,
        title=thread.title,
        selectedId=thread.selected_id,
        exchangeCount=exchange_count,
        createdAt=thread.created_at,
        updatedAt=thread.updated_at,
    )


def _exchange_out(row: ExchangeRow) -> ExchangePayload:
    return ExchangePayload(
        id=row.node_id,
        parentId=row.parent_id,
        question=row.question,
        answer=row.answer,
    )


def _thread_detail_out(thread: Thread, rows: list[ExchangeRow]) -> ThreadDetailOut:
    return ThreadDetailOut(
        id=thread.id,
        projectId=thread.project_id,
        title=thread.title,
        selectedId=thread.selected_id,
        exchangeCount=len(rows),
        exchanges=[_exchange_out(row) for row in rows],
        createdAt=thread.created_at,
        updatedAt=thread.updated_at,
    )


def _load_exchanges(session: Session, thread_id: str) -> list[ExchangeRow]:
    return list(
        session.exec(
            select(ExchangeRow)
            .where(ExchangeRow.thread_id == thread_id)
            .order_by(ExchangeRow.position.asc(), ExchangeRow.pk.asc())
        ).all()
    )


def _replace_exchanges(session: Session, thread_id: str, exchanges: list[ExchangePayload]) -> list[ExchangeRow]:
    session.exec(delete(ExchangeRow).where(ExchangeRow.thread_id == thread_id))
    rows = [
        ExchangeRow(
            thread_id=thread_id,
            node_id=exchange.id,
            parent_id=exchange.parentId,
            position=idx,
            question=exchange.question,
            answer=exchange.answer,
        )
        for idx, exchange in enumerate(exchanges)
    ]
    for row in rows:
        session.add(row)
    return rows


router = APIRouter(prefix="/api")


@router.get("/workspace", response_model=WorkspaceOut)
def get_workspace() -> WorkspaceOut:
    with Session(get_engine()) as session:
        projects = session.exec(select(Project).order_by(Project.updated_at.desc())).all()
        threads = session.exec(select(Thread).order_by(Thread.updated_at.desc())).all()
        counts = dict(
            session.exec(
                select(ExchangeRow.thread_id, func.count(ExchangeRow.pk)).group_by(ExchangeRow.thread_id)
            ).all()
        )
        return WorkspaceOut(
            projects=[_project_out(project) for project in projects],
            threads=[_thread_summary_out(thread, counts.get(thread.id, 0)) for thread in threads],
        )


@router.post("/projects", status_code=201, response_model=ProjectOut)
def create_project(body: ProjectCreate) -> ProjectOut:
    with Session(get_engine()) as session:
        project = Project(title=body.title, description=body.description)
        session.add(project)
        session.commit()
        session.refresh(project)
        return _project_out(project)


@router.patch("/projects/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, body: ProjectUpdate) -> ProjectOut:
    with Session(get_engine()) as session:
        project = session.get(Project, project_id)
        if project is None:
            raise HTTPException(404, "Project not found")
        if "title" in body.model_fields_set:
            project.title = body.title  # validated non-null in ProjectUpdate
        if "description" in body.model_fields_set:
            project.description = body.description or ""
        project.updated_at = _now_iso()
        session.add(project)
        session.commit()
        session.refresh(project)
        return _project_out(project)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str) -> Response:
    with Session(get_engine()) as session:
        project = session.get(Project, project_id)
        if project is None:
            raise HTTPException(404, "Project not found")
        session.exec(update(Thread).where(Thread.project_id == project_id).values(project_id=None))
        session.delete(project)
        session.commit()
        return Response(status_code=204)


@router.post("/threads", status_code=201, response_model=ThreadDetailOut)
def create_thread(body: ThreadCreate) -> ThreadDetailOut:
    with Session(get_engine()) as session:
        if body.projectId is not None and session.get(Project, body.projectId) is None:
            raise HTTPException(404, "Project not found")
        thread = Thread(
            project_id=body.projectId,
            title=body.title,
            selected_id=body.selectedId,
        )
        session.add(thread)
        session.flush()
        rows = _replace_exchanges(session, thread.id, body.exchanges)
        session.commit()
        session.refresh(thread)
        return _thread_detail_out(thread, rows)


@router.get("/threads/{thread_id}", response_model=ThreadDetailOut)
def get_thread(thread_id: str) -> ThreadDetailOut:
    with Session(get_engine()) as session:
        thread = session.get(Thread, thread_id)
        if thread is None:
            raise HTTPException(404, "Thread not found")
        rows = _load_exchanges(session, thread_id)
        return _thread_detail_out(thread, rows)


@router.patch("/threads/{thread_id}", response_model=ThreadDetailOut)
def update_thread(thread_id: str, body: ThreadUpdate) -> ThreadDetailOut:
    with Session(get_engine()) as session:
        thread = session.get(Thread, thread_id)
        if thread is None:
            raise HTTPException(404, "Thread not found")
        fields = body.model_fields_set
        touched = False

        if "projectId" in fields:
            if body.projectId is not None and session.get(Project, body.projectId) is None:
                raise HTTPException(404, "Project not found")
            thread.project_id = body.projectId
            touched = True

        if "title" in fields:
            thread.title = body.title  # validated non-null in ThreadUpdate
            touched = True

        if "selectedId" in fields:
            thread.selected_id = body.selectedId

        if "exchanges" in fields and body.exchanges is not None:
            rows = _replace_exchanges(session, thread_id, body.exchanges)
            touched = True
        else:
            rows = _load_exchanges(session, thread_id)

        if touched:
            thread.updated_at = _now_iso()

        session.add(thread)
        session.commit()
        session.refresh(thread)
        return _thread_detail_out(thread, rows)


@router.delete("/threads/{thread_id}", status_code=204)
def delete_thread(thread_id: str) -> Response:
    with Session(get_engine()) as session:
        thread = session.get(Thread, thread_id)
        if thread is None:
            raise HTTPException(404, "Thread not found")
        session.exec(delete(ExchangeRow).where(ExchangeRow.thread_id == thread_id))
        session.delete(thread)
        session.commit()
        return Response(status_code=204)
