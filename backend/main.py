"""FastAPI service for Career Guider."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from copy import deepcopy
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator

from pipeline.db import read_json
from .career_compass import assess_career_interest, load_quiz
from .code_runner import ExecutorBusy, ExecutorUnavailable, Mode, run_user_code
from .company_predictor import calculate_company_chances
from .workflow_engine import (
    bulk_opt_out_difficulty, get_company_workflow, get_role_workflow,
    load_workflows, swap_question, toggle_opt_out,
)

ROOT = Path(__file__).resolve().parents[1]
QUESTIONS_PATH = ROOT / "backend" / "questions.private.json"
PUBLIC_QUESTIONS_PATH = ROOT / "frontend" / "public" / "questions.json"
COMPANIES_PATH = ROOT / "frontend" / "public" / "company_profiles.json"
OVERRIDES_PATH = ROOT / "backend" / "admin_overrides.json"
DEFAULT_STATE = {"active_workflow": None, "solved_questions": [], "opted_out_questions": {}, "swaps": {}, "swapped_in_questions": []}

IS_PRODUCTION = os.getenv("JOBWAY_ENV", "development").lower() == "production"
default_dev_origins = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"
cors_origins = [value.strip() for value in os.getenv("JOBWAY_CORS_ORIGINS", default_dev_origins).split(",") if value.strip()]
trusted_hosts = [value.strip() for value in os.getenv("JOBWAY_TRUSTED_HOSTS", "localhost,127.0.0.1,testserver").split(",") if value.strip()]

@asynccontextmanager
async def lifespan(_: FastAPI):
    if os.getenv("JOBWAY_ENABLE_PIPELINE_SCHEDULER") == "1":
        threading.Thread(target=_pipeline_scheduler, daemon=True, name="jobway-pipeline").start()
    yield


app = FastAPI(
    title="Career Guider API", version="1.0.0",
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
    lifespan=lifespan,
)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=trusted_hosts)
app.add_middleware(
    CORSMiddleware, allow_origins=cors_origins, allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["Content-Type", "Authorization"], max_age=600,
)

REQUEST_LIMIT = 128 * 1024
RATE_WINDOWS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = threading.Lock()
RATE_LAST_CLEANUP = 0.0
MAX_RATE_BUCKETS = 10_000
EXECUTION_SLOTS = threading.BoundedSemaphore(2)
SESSION_COOKIE = "jobway_progress"
configured_session_secret = os.getenv("JOBWAY_SESSION_SECRET", "").encode("utf-8")
if IS_PRODUCTION and len(configured_session_secret) < 32:
    raise RuntimeError("JOBWAY_SESSION_SECRET must contain at least 32 characters in production")
SESSION_SECRET = configured_session_secret or secrets.token_bytes(32)
MAX_SESSION_COOKIE_BYTES = 3800


def _encode_session(value: dict[str, Any]) -> str:
    raw = json.dumps(value, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload = base64.urlsafe_b64encode(raw).rstrip(b"=")
    signature = hmac.new(SESSION_SECRET, payload, hashlib.sha256).hexdigest().encode("ascii")
    return b".".join((payload, signature)).decode("ascii")


def _decode_session(value: str) -> dict[str, Any]:
    try:
        payload, supplied_signature = value.encode("ascii").rsplit(b".", 1)
        expected_signature = hmac.new(SESSION_SECRET, payload, hashlib.sha256).hexdigest().encode("ascii")
        if not hmac.compare_digest(supplied_signature, expected_signature):
            return deepcopy(DEFAULT_STATE)
        padding = b"=" * (-len(payload) % 4)
        decoded = json.loads(base64.urlsafe_b64decode(payload + padding))
        if not isinstance(decoded, dict):
            return deepcopy(DEFAULT_STATE)
        return {**deepcopy(DEFAULT_STATE), **decoded}
    except (ValueError, UnicodeError, json.JSONDecodeError):
        return deepcopy(DEFAULT_STATE)


class LimitRequestBody:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > REQUEST_LIMIT:
                await JSONResponse({"detail": "Request body too large"}, status_code=413)(scope, receive, send)
                return
            body.extend(chunk)
            if not message.get("more_body", False):
                break

        delivered = False

        async def replay():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)


def _allow_request(client: str, group: str, limit: int) -> bool:
    global RATE_LAST_CLEANUP
    key = f"{client}:{group}"
    now = time.monotonic()
    cutoff = now - 60
    with RATE_LOCK:
        if now - RATE_LAST_CLEANUP >= 60:
            for old in [name for name, window in RATE_WINDOWS.items() if window[-1] <= cutoff]:
                del RATE_WINDOWS[old]
            RATE_LAST_CLEANUP = now
        if key not in RATE_WINDOWS and len(RATE_WINDOWS) >= MAX_RATE_BUCKETS:
            return False
        window = RATE_WINDOWS[key]
        while window and window[0] <= cutoff:
            window.popleft()
        if len(window) >= limit:
            return False
        window.append(now)
        return True


app.add_middleware(LimitRequestBody)


@app.middleware("http")
async def security_boundary(request: Request, call_next):
    path = request.url.path.rstrip("/")
    client = request.client.host if request.client else "unknown"
    if path in {"/api/code/run", "/api/code/submit"}:
        allowed = _allow_request(client, "code", 30)
    else:
        allowed = path != "/api/career/assess" or _allow_request(client, "assess", 60)
    if not allowed:
        return JSONResponse({"detail": "Too many requests; retry shortly"}, status_code=429, headers={"Retry-After": "60"})
    old_cookie = request.cookies.get("jobway_session", "")
    request.state.session_state = _decode_session(request.cookies.get(SESSION_COOKIE, old_cookie))
    response = await call_next(request)
    encoded_session = _encode_session(request.state.session_state)
    response.set_cookie(
        SESSION_COOKIE, encoded_session, max_age=30 * 24 * 60 * 60,
        httponly=True, secure=IS_PRODUCTION, samesite="lax", path="/",
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
    response.headers["Cache-Control"] = "no-store" if request.url.path.startswith("/api/") else "no-cache"
    if IS_PRODUCTION:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


def _question_records() -> list[dict[str, Any]]:
    values = read_json(QUESTIONS_PATH if QUESTIONS_PATH.exists() else PUBLIC_QUESTIONS_PATH, [])
    overrides = read_json(OVERRIDES_PATH, {})
    by_id = overrides.get("questions", overrides) if isinstance(overrides, dict) else {}
    return [{**item, **(by_id.get(str(item.get("id")), {}) if isinstance(by_id, dict) else {})} for item in values]


def _public_question(item: dict[str, Any], published: dict[str, Any]) -> dict[str, Any]:
    fields = {
        "id", "title", "title_slug", "source", "type", "difficulty", "category",
        "topics", "workflow_phase", "software_roles", "companies", "description",
        "starter_code", "verified", "related_videos", "company_details", "examples",
        "link", "constraints", "rating",
    }
    safe = {key: item[key] for key in fields if key in item}
    if safe.get("source") == "Job Way Core CS":
        safe["source"] = "Career Guider Core CS"
    public_cases = published.get("test_cases") or published.get("testCases") or []
    safe["test_cases"] = deepcopy(public_cases[:1])
    # Keep video edits in the published catalog effective even with a private grading file.
    if "related_videos" in published:
        safe["related_videos"] = published["related_videos"]
    return safe


def questions() -> list[dict[str, Any]]:
    published = {str(item["id"]): item for item in read_json(PUBLIC_QUESTIONS_PATH, [])}
    return [_public_question(item, published.get(str(item.get("id")), {})) for item in _question_records()]


def companies() -> dict[str, dict[str, Any]]:
    payload = read_json(COMPANIES_PATH, {})
    profiles = dict(payload.get("companies", payload))
    dataset = ROOT / "pipeline" / ".cache" / "liquidslr"
    if dataset.exists():
        local_questions = questions()
        for directory in dataset.iterdir():
            if directory.is_dir() and directory.name != ".git" and directory.name not in profiles:
                tagged = [item for item in local_questions if directory.name.lower() in {str(value).lower() for value in item.get("companies", [])}]
                profiles[directory.name] = {
                    "name": directory.name, "problem_count": 0,
                    "easy_pct": 0.0, "medium_pct": 0.0, "hard_pct": 0.0,
                    "top_topics": [], "problems": [
                        {"title_slug": item.get("title_slug"), "title": item.get("title"), "difficulty": item.get("difficulty")}
                        for item in tagged
                    ],
                }
    return profiles


def state(request: Request) -> dict[str, Any]:
    return deepcopy(request.state.session_state)


def save_state(request: Request, value: dict[str, Any]) -> dict[str, Any]:
    if len(_encode_session(value).encode("ascii")) > MAX_SESSION_COOKIE_BYTES:
        raise HTTPException(413, "Progress state is too large")
    request.state.session_state = deepcopy(value)
    return value


def find_question(question_id: str, *, include_private: bool = False) -> dict[str, Any]:
    source = _question_records() if include_private else questions()
    item = next((item for item in source if str(item.get("id")) == str(question_id) or item.get("title_slug") == question_id), None)
    if not item:
        raise HTTPException(404, "Question not found")
    return item


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class AssessmentBody(StrictBody):
    answers: list[str] | dict[str, str]

    @field_validator("answers")
    @classmethod
    def validate_answers(cls, value: list[str] | dict[str, str]):
        if not 1 <= len(value) <= 25:
            raise ValueError("Answer count must be between 1 and 25")
        if any(len(str(item)) > 20 for item in (value.values() if isinstance(value, dict) else value)):
            raise ValueError("Answer value is too long")
        return value


class SelectBody(StrictBody):
    mode: Literal["role", "company"]
    target_id: str = Field(min_length=1, max_length=100, pattern=r"^[\w .&/+\-]+$")


class OptOutBody(StrictBody):
    question_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9._:\-]+$")
    reason: str = Field(default="Skip for now", max_length=200)
    action: Literal["opt_out", "restore", "remove"] = "opt_out"


class BulkOptOutBody(StrictBody):
    phase_number: int = Field(ge=1, le=4)
    difficulty: Literal["Easy", "Medium", "Hard"]


class SwapBody(StrictBody):
    question_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9._:\-]+$")


class CodeBody(StrictBody):
    question_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9._:\-]+$")
    language: Literal["python", "python3", "java"]
    source_code: str = Field(min_length=1, max_length=50_000)


def require_admin(authorization: str | None = Header(default=None)) -> None:
    configured = os.getenv("JOBWAY_ADMIN_TOKEN", "")
    if len(configured) < 32:
        raise HTTPException(503, "Administrative API is disabled")
    supplied = authorization.removeprefix("Bearer ").strip() if authorization else ""
    if not secrets.compare_digest(supplied, configured):
        raise HTTPException(401, "Invalid administrative credentials", headers={"WWW-Authenticate": "Bearer"})


@app.get("/")
def root() -> dict[str, str]:
    return {"status": "live", "message": "Career Guider API"}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "healthy", "storage": "json-fallback"}


def _pipeline_scheduler() -> None:
    import time
    while True:
        time.sleep(1800)
        try:
            from pipeline.run_pipeline import run
            run()
        except Exception:
            # Offline operation is expected; the last verified JSON snapshot remains active.
            continue


@app.get("/api/questions")
def get_questions(difficulty: str | None = None, company: str | None = None, topic: str | None = None) -> list[dict[str, Any]]:
    output = questions()
    if difficulty:
        output = [item for item in output if item.get("difficulty", "").lower() == difficulty.lower()]
    if company:
        output = [item for item in output if company.lower() in {str(value).lower() for value in item.get("companies", [])}]
    if topic:
        output = [item for item in output if topic.lower() in {str(value).lower() for value in item.get("topics", [])}]
    return output


@app.get("/api/stats")
def stats(request: Request) -> dict[str, Any]:
    items = questions()
    current = state(request)
    return {"questions": len(items), "companies": len(companies()), "solved": len(current["solved_questions"]), "by_difficulty": {level: sum(item.get("difficulty") == level for item in items) for level in ("Easy", "Medium", "Hard")}}


@app.get("/api/companies")
def get_companies(search: str = "", limit: int = Query(100, ge=1, le=500)) -> list[dict[str, Any]]:
    values = [profile for name, profile in companies().items() if search.lower() in name.lower()]
    return sorted(values, key=lambda item: (-int(item.get("problem_count", 0)), item["name"]))[:limit]


@app.get("/api/export")
def export_questions() -> JSONResponse:
    return JSONResponse(questions(), headers={"Content-Disposition": "attachment; filename=jobway_questions.json"})


@app.post("/api/pipeline/run")
def run_pipeline_now(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    require_admin(authorization)
    def task() -> None:
        try:
            from pipeline.run_pipeline import run
            run()
        except Exception:
            pass
    threading.Thread(target=task, daemon=True).start()
    return {"started": True, "message": "Enrichment pipeline started in the background"}


@app.get("/api/admin/overrides")
def admin_overrides(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    require_admin(authorization)
    return read_json(OVERRIDES_PATH, {"questions": {}})


@app.get("/api/career/quiz")
def career_quiz() -> list[dict[str, Any]]:
    return load_quiz()


@app.post("/api/career/assess")
def career_assess(body: AssessmentBody) -> dict[str, Any]:
    return {"recommendations": assess_career_interest(body.answers)}


@app.get("/api/workflows/roles")
def workflow_roles() -> list[dict[str, Any]]:
    items = questions()
    return [{**role, "question_count": sum(role["id"] in item.get("software_roles", []) for item in items)} for role in load_workflows()]


@app.get("/api/workflows/role/{role_id}")
def role_workflow(role_id: str, request: Request) -> dict[str, Any]:
    try:
        return get_role_workflow(role_id, questions(), state(request))
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.get("/api/workflows/company/{company_name}")
def company_workflow(company_name: str, request: Request) -> dict[str, Any]:
    profile = next((value for name, value in companies().items() if name.lower() == company_name.lower()), {"name": company_name, "top_topics": []})
    return get_company_workflow(profile["name"], questions(), state(request), profile)


@app.post("/api/workflow/select")
def workflow_select(body: SelectBody, request: Request) -> dict[str, Any]:
    current = state(request)
    current["active_workflow"] = {"mode": body.mode, "target_id": body.target_id}
    save_state(request, current)
    return {"success": True, "active_workflow": current["active_workflow"]}


@app.get("/api/workflow/active")
def workflow_active(request: Request) -> dict[str, Any]:
    current = state(request)
    active = current.get("active_workflow")
    if not active:
        return {"active_workflow": None}
    if active["mode"] == "role":
        return get_role_workflow(active["target_id"], questions(), current)
    profile = companies().get(active["target_id"], {"name": active["target_id"], "top_topics": []})
    return get_company_workflow(active["target_id"], questions(), current, profile)


@app.post("/api/workflow/opt-out")
def workflow_opt_out(body: OptOutBody, request: Request) -> dict[str, Any]:
    find_question(body.question_id)
    current = toggle_opt_out(state(request), body.question_id, body.reason, body.action)
    save_state(request, current)
    return {"success": True, "user_state": current}


@app.post("/api/workflow/opt-out-tier")
def workflow_opt_out_tier(body: BulkOptOutBody, request: Request) -> dict[str, Any]:
    current = bulk_opt_out_difficulty(state(request), questions(), body.phase_number, body.difficulty)
    save_state(request, current)
    return {"success": True, "user_state": current}


@app.post("/api/workflow/swap")
def workflow_swap(body: SwapBody, request: Request) -> dict[str, Any]:
    current = state(request)
    replacement = swap_question(body.question_id, questions(), current)
    if not replacement:
        raise HTTPException(404, "No compatible replacement found")
    save_state(request, current)
    return {"success": True, "replacement": replacement, "user_state": current}


def _execute(body: CodeBody, mode: Mode, request: Request) -> dict[str, Any]:
    if not QUESTIONS_PATH.exists():
        raise HTTPException(503, "Private test execution is not configured for this deployment")
    if mode == "run":
        public = read_json(PUBLIC_QUESTIONS_PATH, [])
        question = next((item for item in public if body.question_id in {str(item.get("id")), item.get("title_slug")}), None)
        if question is None:
            raise HTTPException(404, "Public example not found")
    else:
        question = find_question(body.question_id, include_private=True)
    if not EXECUTION_SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Execution capacity reached", headers={"Retry-After": "1"})
    try:
        result = run_user_code(question, body.language, body.source_code, mode)
    except ExecutorBusy as exc:
        raise HTTPException(429, "Execution capacity reached", headers={"Retry-After": "1"}) from exc
    except ExecutorUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    finally:
        EXECUTION_SLOTS.release()
    if mode == "submit" and result.get("all_passed"):
        current = state(request)
        question_id = str(question["id"])
        if question_id not in current["solved_questions"]:
            current["solved_questions"].append(question_id)
            save_state(request, current)
        result["marked_solved"] = True
    return result

@app.post("/api/code/run")
def code_run(body: CodeBody, request: Request) -> dict[str, Any]:
    return _execute(body, "run", request)


@app.post("/api/code/submit")
def code_submit(body: CodeBody, request: Request) -> dict[str, Any]:
    return _execute(body, "submit", request)


@app.get("/api/companies/chances")
def company_chances(request: Request) -> dict[str, list[dict[str, Any]]]:
    return calculate_company_chances(questions(), companies(), state(request))
