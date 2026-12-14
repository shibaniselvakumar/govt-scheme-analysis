import sys

# Windows consoles often default to a legacy code page (cp1252/cp437), which
# makes the startup log lines with emoji crash before the server can bind.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

import uuid
from flask import Flask, request, jsonify, g
from flask_cors import CORS
import pickle
import time
import os
from pathlib import Path
from pymongo import MongoClient
from bson import ObjectId
from datetime import datetime
import json
import csv
import collections
import statistics
import copy
import hashlib
import threading
import secrets
from functools import wraps
from datetime import timedelta
from werkzeug.security import generate_password_hash, check_password_hash

#-------------------- MODELS --------------------
from flask import Flask
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import inspect as sqlalchemy_inspect
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

# Create Flask app instance first
app = Flask(__name__)

# Configure CORS before initializing database
CORS(app, resources={r"/*": {"origins": "*"}},
     methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
     allow_headers=["Content-Type", "Authorization"])

# Replace PASSWORD with the postgres password you set in pgAdmin
app.config['SQLALCHEMY_DATABASE_URI'] = os.environ.get(
    "CIP_DATABASE_URL", "postgresql+psycopg2://raamji@localhost:5432/schemes_users"
)
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)
class User(db.Model):
    __tablename__ = 'users'

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    age = db.Column(db.Integer, nullable=False)
    gender = db.Column(db.String(10), nullable=False)
    state = db.Column(db.String(50), nullable=False)
    occupation = db.Column(db.String(50), nullable=False)
    monthly_income = db.Column(db.Numeric, nullable=False)
    created_at = db.Column(db.DateTime, server_default=db.func.now())
    updated_at = db.Column(db.DateTime, server_default=db.func.now(), onupdate=db.func.now())


class CitizenCredential(db.Model):
    __tablename__ = "citizen_credentials"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    email = db.Column(db.String(254), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(512), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now())


class CitizenSession(db.Model):
    __tablename__ = "citizen_sessions"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = db.Column(db.String(64), nullable=False, unique=True, index=True)
    expires_at = db.Column(db.DateTime, nullable=False, index=True)
    revoked_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now())


class CitizenDocumentRecord(db.Model):
    __tablename__ = "citizen_documents"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scheme_id = db.Column(db.String(120), nullable=False, index=True)
    document_type = db.Column(db.String(120), nullable=False)
    storage_key = db.Column(db.String(255), nullable=False, unique=True)
    validation_status = db.Column(db.String(40), nullable=False)
    validation_json = db.Column(db.JSON, nullable=False, default=dict)
    trust_json = db.Column(db.JSON, nullable=False, default=dict)
    created_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now())


class ApplicationPathwayVersion(db.Model):
    __tablename__ = "application_pathway_versions"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scheme_id = db.Column(db.String(120), nullable=False, index=True)
    version = db.Column(db.String(64), nullable=False)
    steps_json = db.Column(db.JSON, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now())
    __table_args__ = (
        db.UniqueConstraint("user_id", "scheme_id", "version", name="uq_pathway_owner_scheme_version"),
        db.UniqueConstraint("id", "user_id", "scheme_id", name="uq_pathway_version_owner_scheme"),
    )


class ApplicationStepProgress(db.Model):
    __tablename__ = "application_step_progress"
    id = db.Column(db.Integer, primary_key=True)
    pathway_version_id = db.Column(db.Integer, nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scheme_id = db.Column(db.String(120), nullable=False, index=True)
    step_id = db.Column(db.String(64), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="not_started")
    updated_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now(), onupdate=db.func.now())
    completed_at = db.Column(db.DateTime)
    __table_args__ = (
        db.UniqueConstraint("pathway_version_id", "step_id", name="uq_pathway_step_progress"),
        db.CheckConstraint("status IN ('not_started', 'in_progress', 'completed', 'blocked')", name="ck_application_step_progress_status"),
        db.ForeignKeyConstraint(
            ["pathway_version_id", "user_id", "scheme_id"],
            ["application_pathway_versions.id", "application_pathway_versions.user_id", "application_pathway_versions.scheme_id"],
            ondelete="CASCADE", name="fk_progress_owned_pathway_version",
        ),
    )


class EvidenceWorkflow(db.Model):
    __tablename__ = "evidence_workflows"

    id = db.Column(db.Integer, primary_key=True)
    workflow_id = db.Column(db.String(36), unique=True, nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    status = db.Column(db.String(40), nullable=False)
    state_json = db.Column(db.JSON, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now())
    updated_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now(), onupdate=db.func.now())


class EvidenceEvent(db.Model):
    __tablename__ = "evidence_events"

    id = db.Column(db.Integer, primary_key=True)
    workflow_id = db.Column(db.String(36), db.ForeignKey("evidence_workflows.workflow_id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    event_type = db.Column(db.String(60), nullable=False)
    event_json = db.Column(db.JSON, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, server_default=db.func.now(), index=True)

# -------------------- IMPORT AGENTS --------------------
import sys
from pathlib import Path as _Path
# Ensure project root is on sys.path so local packages (llm, agents) import reliably
project_root = str(_Path(__file__).resolve().parent.parent)
if project_root not in sys.path:
    sys.path.append(project_root)

from llm.local_llm import LocalLLM
from agents.policy_retriever_agent import PolicyRetrieverAgent
from agents.eligibility_agent import EligibilityAgent
from agents.document_validation_agent import DocumentValidationAgent
from agents.document_trust import score_document_trust
from agents.pathway_generation_agent import PathwayGenerationAgent
from agents.rule_normalizer import normalize_benchmark_rules
from agents.evidence_reconciliation import (
    assess_decision_relevance,
    extract_structured_evidence,
    reconcile_profile_evidence,
)
from agents.adaptive_orchestrator import AdaptiveEvidenceOrchestrator

# -------------------- TESSERACT AUTO-DETECTION --------------------
import pytesseract

# Try to find Tesseract automatically on Windows
if os.name == 'nt':  # Windows
    possible_paths = [
        r'C:\Program Files\Tesseract-OCR\tesseract.exe',
        r'C:\Program Files (x86)\Tesseract-OCR\tesseract.exe',
        r'C:\Users\shibs\AppData\Local\Tesseract-OCR\tesseract.exe',
        r'C:\Users\shibs\Downloads\Tesseract-OCR\tesseract.exe',
        r'C:\Users\shibs\Downloads\tesseract\tesseract.exe',
    ]
    for path in possible_paths:
        if os.path.exists(path):
            pytesseract.pytesseract.tesseract_cmd = path
            print(f"✅ Found Tesseract at: {path}")
            break
    else:
        print("⚠️  Tesseract not found in common locations. OCR will fail if not in PATH.")

# -------------------- APP SETUP --------------------
# Flask app and CORS already initialized above

UPLOAD_FOLDER = "uploads"
ALLOWED_EXTENSIONS = {"pdf", "png", "jpg", "jpeg"}
MAX_FILE_SIZE = 5 * 1024 * 1024

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_SIZE


# -------------------- GLOBALS --------------------
faiss_indexes = {}
llm = None
policy_agent = None
elig_agent = None
doc_agent = None
pathway_agent = None
schemes_collection = None
AGENTS_READY = False
workflow_controller = None
M1_TABLES_READY = False
# In-memory IndiaWelfare-606 records for EligibilityAgent
india_welfare_records = []

# Guidance is deterministic for a given eligibility matrix + document matrix.
# Cache completed plans so revisiting the page does not spend another CPU pass.
GUIDANCE_CACHE = collections.OrderedDict()
GUIDANCE_CACHE_LIMIT = 128
GUIDANCE_CACHE_LOCK = threading.Lock()


def guidance_cache_key(eligibility_output, document_status):
    seed = json.dumps(
        {"eligibility": eligibility_output, "documents": document_status},
        sort_keys=True,
        default=str,
    )
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()


def read_guidance_cache(key):
    with GUIDANCE_CACHE_LOCK:
        payload = GUIDANCE_CACHE.get(key)
        if payload is not None:
            GUIDANCE_CACHE.move_to_end(key)
        return copy.deepcopy(payload)


def write_guidance_cache(key, payload):
    with GUIDANCE_CACHE_LOCK:
        GUIDANCE_CACHE[key] = copy.deepcopy(payload)
        GUIDANCE_CACHE.move_to_end(key)
        while len(GUIDANCE_CACHE) > GUIDANCE_CACHE_LIMIT:
            GUIDANCE_CACHE.popitem(last=False)


# -------------------- HELPERS --------------------
def get_json():
    return request.get_json(silent=True)


def serialize(obj):
    if isinstance(obj, dict):
        return {k: serialize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [serialize(v) for v in obj]
    if isinstance(obj, ObjectId):
        return str(obj)
    return obj


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


# -------------------- BENCHMARK DATA LOADING --------------------
def load_benchmark_schemes():
    """Download IndiaWelfare-606 from HuggingFace, load benchmark schemes into MongoDB
       and populate in-memory `india_welfare_records` for the eligibility agent."""
    global india_welfare_records
    india_welfare_records = []
    try:
        client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
        db = client["policy_db"]
        schemes_collection = db["schemes"]

        # If DB already has benchmark data, populate in-memory list and return
        benchmark_count = schemes_collection.count_documents({"is_benchmark": True})
        if benchmark_count > 0:
            print(f"✅ Benchmark data already loaded in MongoDB ({benchmark_count} schemes)")
            for doc in schemes_collection.find({"is_benchmark": True}):
                india_welfare_records.append(doc)
            return True

        print("📥 Downloading IndiaWelfare-606 benchmark dataset from HuggingFace...")
        from huggingface_hub import snapshot_download

        data_root = Path(__file__).resolve().parent.parent / "IW606-related" / "backend" / "data" / "IndiaWelfare-606"
        snapshot_download(
            repo_id="sudhaksmanian/IndiaWelfare-606",
            repo_type="dataset",
            local_dir=str(data_root),
            local_dir_use_symlinks=False,
        )

        def extract_records(obj):
            if isinstance(obj, list):
                return obj
            if isinstance(obj, dict):
                for key in ("schemes", "data", "records", "items", "examples", "train"):
                    value = obj.get(key)
                    if isinstance(value, list):
                        return value
                return [obj]
            return []

        def load_json_records(path):
            with open(path, "r", encoding="utf-8") as f:
                payload = json.load(f)
            return extract_records(payload)

        def load_csv_records(path):
            with open(path, "r", encoding="utf-8-sig", newline="") as f:
                return list(csv.DictReader(f))

        candidate_files = []
        for pattern in ("**/schemes.json", "**/schemes.csv", "**/*scheme*.json", "**/*scheme*.csv"):
            candidate_files.extend(data_root.glob(pattern))

        candidate_files = [p for p in candidate_files if p.is_file()]
        if not candidate_files:
            raise FileNotFoundError(f"No scheme file found in {data_root}")

        inserted = 0
        seen_ids = set()
        for file_path in sorted(candidate_files):
            if file_path.suffix.lower() == ".json":
                records = load_json_records(file_path)
            elif file_path.suffix.lower() == ".csv":
                records = load_csv_records(file_path)
            else:
                continue

            print(f"   📄 Loading {len(records)} records from {file_path.relative_to(data_root)}")
            for idx, record in enumerate(records):
                if not isinstance(record, dict):
                    continue

                benchmark_id = str(
                    record.get("id")
                    or record.get("scheme_id")
                    or record.get("benchmark_id")
                    or f"{file_path.stem}_{idx}"
                )
                if benchmark_id in seen_ids:
                    continue
                seen_ids.add(benchmark_id)

                scheme_doc = {
                    "benchmark_id": benchmark_id,
                    "scheme_name": record.get("scheme_name") or record.get("name") or record.get("title") or "",
                    "description": record.get("description") or record.get("scheme_description") or "",
                    "eligibility_text": record.get("eligibility_text") or record.get("eligibility") or record.get("eligibility_criteria") or "",
                    "eligibility_rules_json": record.get("eligibility_rules_json") or record.get("eligibility_rules") or record.get("rules") or "",
                    "documents_required_text": record.get("documents_required_text") or record.get("documents_required") or record.get("documents") or "",
                    "benefits_text": record.get("benefits_text") or record.get("benefits") or record.get("benefit") or "",
                    "state": record.get("state") or record.get("states") or "",
                    "category": record.get("category") or record.get("sector") or "",
                    "is_benchmark": True,
                    "source": "IndiaWelfare-606",
                    "source_file": str(file_path.relative_to(data_root)),
                    "loaded_at": datetime.utcnow(),
                    "raw_record": record,
                }

                # Phase 2: Normalize eligibility rules if present
                eligibility_rules = scheme_doc.get("eligibility_rules_json")
                if eligibility_rules:
                    try:
                        # Parse if it's a string
                        if isinstance(eligibility_rules, str):
                            eligibility_rules = json.loads(eligibility_rules) if eligibility_rules.strip() else []

                        # Normalize to canonical format
                        if isinstance(eligibility_rules, list) and len(eligibility_rules) > 0:
                            canonical_rules = normalize_benchmark_rules(
                                eligibility_rules,
                                scheme_id=benchmark_id,
                                scheme_name=scheme_doc.get("scheme_name", ""),
                                source="IndiaWelfare-606"
                            )
                            scheme_doc["canonical_rules"] = canonical_rules
                    except Exception as e:
                        # If normalization fails, just skip it (don't break loading)
                        pass

                schemes_collection.update_one(
                    {"benchmark_id": scheme_doc["benchmark_id"]},
                    {"$set": scheme_doc},
                    upsert=True,
                )
                india_welfare_records.append(scheme_doc)
                inserted += 1

        schemes_collection.create_index("benchmark_id", unique=True)
        schemes_collection.create_index("scheme_name")
        schemes_collection.create_index("state")
        schemes_collection.create_index("is_benchmark")

        print(f"✅ Loaded {inserted} benchmark schemes into MongoDB and in-memory from HuggingFace")
        return inserted > 0

    except Exception as e:
        print(f"⚠️  Warning: Could not load benchmark data: {str(e)[:150]}")
        return False


# -------------------- DATASET QUALITY EVALUATION --------------------
def evaluate_dataset_quality(records):
    """Return simple quality metrics for IndiaWelfare-606 records (list of dicts)."""
    if not records:
        return {"records": 0}

    total = len(records)
    key_fields = ["scheme_name", "eligibility_text", "eligibility_rules_json", "documents_required_text", "state", "category"]
    missing_counts = {k: 0 for k in key_fields}
    bench_ids = set()
    elig_text_lengths = []
    state_counter = collections.Counter()
    category_counter = collections.Counter()
    rules_present = 0

    for r in records:
        bench_ids.add(r.get("benchmark_id") or r.get("scheme_id") or r.get("_id"))
        for k in key_fields:
            v = r.get(k, "") if isinstance(r, dict) else ""
            if v is None or (isinstance(v, str) and v.strip() == ""):
                missing_counts[k] += 1
        et = r.get("eligibility_text") or ""
        elig_text_lengths.append(len(et))
        state = r.get("state") or ""
        if state:
            state_counter.update([state.strip()])
        cat = r.get("category") or ""
        if cat:
            category_counter.update([cat.strip()])
        rules = r.get("eligibility_rules_json") or r.get("eligibility_rules") or r.get("rules")
        if rules:
            rules_present += 1

    avg_elig_len = statistics.mean(elig_text_lengths) if elig_text_lengths else 0
    median_elig_len = statistics.median(elig_text_lengths) if elig_text_lengths else 0
    unique_ids = len(bench_ids)
    completeness = {k: round(100 * (1 - missing_counts[k] / total), 2) for k in key_fields}
    top_states = state_counter.most_common(10)
    top_categories = category_counter.most_common(10)
    rules_coverage = round(100 * rules_present / total, 2)

    return {
        "records": total,
        "unique_benchmark_ids": unique_ids,
        "avg_eligibility_text_length": avg_elig_len,
        "median_eligibility_text_length": median_elig_len,
        "field_completeness_percent": completeness,
        "top_states_sample": top_states,
        "top_categories_sample": top_categories,
        "eligibility_rules_coverage_percent": rules_coverage
    }


# -------------------- AGENT INITIALIZATION --------------------
def initialize_agents():
    global faiss_indexes, llm, policy_agent, elig_agent
    global doc_agent, pathway_agent, schemes_collection, AGENTS_READY, india_welfare_records, workflow_controller

    if AGENTS_READY:
        return

    print("🔄 Initializing agents...")
    start_time = time.time()

    # Load FAISS indexes
    FIELDS = ["description", "eligibility_text", "documents_required_text", "benefits_text"]
    for field in FIELDS:
        path = f"../indexes/faiss_index_{field}.pkl"
        if os.path.exists(path):
            with open(path, "rb") as f:
                faiss_indexes[field] = pickle.load(f)
        else:
            print(f"⚠️ FAISS index missing for {field}")

    # MongoDB
    client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
    db = client["policy_db"]
    schemes_collection = db["schemes"]

    # Agents
    try:
        llm = LocalLLM()
    except Exception as e:
        print(f"⚠️ Could not initialize LocalLLM: {e}")
        llm = None

    policy_agent = PolicyRetrieverAgent(faiss_indexes, llm)
    elig_agent = EligibilityAgent(faiss_indexes, llm)
    doc_agent = DocumentValidationAgent(llm)
    pathway_agent = PathwayGenerationAgent(llm)
    workflow_controller = AdaptiveEvidenceOrchestrator(elig_agent)

    AGENTS_READY = True
    print(f"✅ Agents ready in {round(time.time() - start_time, 2)}s")


def ensure_m1_tables():
    global M1_TABLES_READY
    if not M1_TABLES_READY:
        db.metadata.create_all(bind=db.engine, tables=[User.__table__, EvidenceWorkflow.__table__, EvidenceEvent.__table__])
        M1_TABLES_READY = True


MEMBER2_SCHEMA_TABLES = {
    "citizen_credentials", "citizen_sessions", "citizen_documents",
    "application_pathway_versions", "application_step_progress",
}


def member2_schema_ready():
    try:
        return MEMBER2_SCHEMA_TABLES.issubset(set(sqlalchemy_inspect(db.engine).get_table_names()))
    except Exception:
        return False


def citizen_schema_ready():
    try:
        ensure_m1_tables()
        return member2_schema_ready()
    except SQLAlchemyError:
        db.session.rollback()
        app.logger.warning("Citizen schema is unavailable; apply the Member 2 migration and verify PostgreSQL connectivity.")
        return False


def authenticated_user():
    """Resolve an opaque bearer session; never accept a user ID as identity."""
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    raw_token = header[7:].strip()
    if len(raw_token) < 32:
        return None
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    session = CitizenSession.query.filter_by(token_hash=token_hash, revoked_at=None).first()
    now = datetime.utcnow()
    if not session or session.expires_at <= now:
        return None
    return db.session.get(User, session.user_id)


def require_citizen(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not citizen_schema_ready():
            return jsonify({"error": "Citizen identity schema is unavailable. Apply backend/migrations/001_member2_citizen_progress.up.sql."}), 503
        citizen = authenticated_user()
        if not citizen:
            return jsonify({"error": "Authentication required."}), 401
        g.citizen = citizen
        return view(*args, **kwargs)
    return wrapped


def issue_citizen_session(user):
    raw_token = secrets.token_urlsafe(40)
    row = CitizenSession(
        user_id=user.id,
        token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
        expires_at=datetime.utcnow() + timedelta(hours=12),
    )
    db.session.add(row)
    db.session.commit()
    return raw_token


def json_safe(value):
    if isinstance(value, dict):
        return {str(key): json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(item) for item in value]
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat() + ("Z" if value.tzinfo is None else "")
    if hasattr(value, "__float__") and value.__class__.__name__ == "Decimal":
        return float(value)
    return value


def profile_from_user(user):
    return {
        "user_id": user.id,
        "name": user.name,
        "age": user.age,
        "gender": user.gender,
        "state": user.state,
        "occupation": user.occupation,
        "monthly_income": float(user.monthly_income) if user.monthly_income is not None else None,
    }


def load_scheme_for_workflow(scheme_id):
    try:
        scheme = schemes_collection.find_one({"_id": ObjectId(str(scheme_id))})
    except Exception:
        scheme = None
    if not scheme:
        scheme = schemes_collection.find_one({"_id": str(scheme_id)})
    if not scheme:
        return None
    scheme = {
        "_id": str(scheme.get("_id", scheme_id)),
        "scheme_name": scheme.get("scheme_name", ""),
        "canonical_rules": scheme.get("canonical_rules"),
        "eligibility_rules": scheme.get("eligibility_rules") or elig_agent.precomputed_rules.get(str(scheme_id), {}),
        "eligibility_text": scheme.get("eligibility_text", ""),
    }
    return json_safe(scheme)


def persist_workflow_state(row, workflow_id):
    state = json_safe(workflow_controller.export_state(workflow_id))
    row.state_json = state
    row.status = state.get("status", "ready")
    db.session.commit()
    return state


def append_evidence_event(workflow_id, user_id, event):
    event = json_safe(event)
    db.session.add(EvidenceEvent(
        workflow_id=workflow_id,
        user_id=user_id,
        event_type=str(event.get("kind") or event.get("source", {}).get("kind") or "evidence"),
        event_json=event,
    ))


def get_owned_workflow(workflow_id, user_id):
    row = EvidenceWorkflow.query.filter_by(workflow_id=str(workflow_id), user_id=int(user_id)).first()
    return row


def hydrate_document_agent_documents(scheme_id, user_id):
    """Restore PASS/FAIL upload state after process restart for this principal."""
    owner_key = (str(user_id), str(scheme_id))
    submitted = {}
    for record in CitizenDocumentRecord.query.filter_by(user_id=user_id, scheme_id=str(scheme_id)).order_by(CitizenDocumentRecord.created_at.asc()).all():
        submitted[record.document_type] = {
            "mandatory": doc_agent.doc_rules.get(str(scheme_id), {}).get("required_documents", {}).get(record.document_type, {}).get("mandatory", True),
            "submitted": True,
            "status": record.validation_status,
            "reason": (record.validation_json or {}).get("reason"),
            "confidence": (record.validation_json or {}).get("confidence"),
        }
    doc_agent.user_documents[owner_key] = submitted


@app.route("/api/schemes/<scheme_id>/documents", methods=["GET"])
@require_citizen
def list_citizen_scheme_documents(scheme_id):
    rows = CitizenDocumentRecord.query.filter_by(user_id=g.citizen.id, scheme_id=str(scheme_id)).order_by(CitizenDocumentRecord.created_at.desc()).all()
    return jsonify({"documents": [{
        "id": row.id, "scheme_id": row.scheme_id, "document_type": row.document_type,
        "validation_status": row.validation_status,
        "trust": row.trust_json,
        "uploaded_at": row.created_at.isoformat() if row.created_at else None,
    } for row in rows]}), 200


def restore_workflow(row):
    if workflow_controller is None:
        raise RuntimeError("Adaptive workflow controller is not initialized.")
    workflow_controller.restore(row.state_json)
    return workflow_controller.get_status(row.workflow_id)


# -------------------- ROUTES --------------------

@app.route("/api/auth/register", methods=["POST"])
def register_citizen():
    if not citizen_schema_ready():
        return jsonify({"error": "Citizen identity schema is unavailable. Apply backend/migrations/001_member2_citizen_progress.up.sql."}), 503
    data = get_json()
    required = ("name", "age", "gender", "state", "occupation", "monthly_income", "email", "password")
    if not isinstance(data, dict) or any(data.get(key) in (None, "") for key in required):
        return jsonify({"error": "Profile, email and password are required."}), 400
    email = str(data["email"]).strip().lower()
    password = str(data["password"])
    if "@" not in email or len(email) > 254:
        return jsonify({"error": "Enter a valid email address."}), 400
    if len(password) < 12 or len(password) > 1024:
        return jsonify({"error": "Password must contain between 12 and 1024 characters."}), 400
    if CitizenCredential.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists."}), 409
    try:
        user = User(name=str(data["name"]).strip(), age=int(data["age"]), gender=str(data["gender"]),
                    state=str(data["state"]), occupation=str(data["occupation"]), monthly_income=float(data["monthly_income"]))
        if (not user.name or len(user.name) > 100 or user.age < 1 or user.age > 125 or
                len(user.gender) > 10 or len(user.state) > 50 or len(user.occupation) > 50 or
                user.monthly_income < 0):
            raise ValueError("Invalid profile")
    except (TypeError, ValueError, OverflowError):
        return jsonify({"error": "Profile values are invalid."}), 400
    db.session.add(user)
    db.session.flush()
    db.session.add(CitizenCredential(user_id=user.id, email=email, password_hash=generate_password_hash(password, method="scrypt")))
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "An account with this email already exists."}), 409
    token = issue_citizen_session(user)
    return jsonify({"status": "success", "profile": profile_from_user(user), "access_token": token, "expires_in": 43200}), 201


@app.route("/api/auth/login", methods=["POST"])
def login_citizen():
    if not citizen_schema_ready():
        return jsonify({"error": "Citizen identity schema is unavailable. Apply backend/migrations/001_member2_citizen_progress.up.sql."}), 503
    data = get_json()
    email = str((data or {}).get("email", "")).strip().lower()
    credential = CitizenCredential.query.filter_by(email=email).first()
    if not credential or not check_password_hash(credential.password_hash, str((data or {}).get("password", ""))):
        return jsonify({"error": "Email or password is incorrect."}), 401
    user = db.session.get(User, credential.user_id)
    token = issue_citizen_session(user)
    return jsonify({"profile": profile_from_user(user), "access_token": token, "expires_in": 43200}), 200


@app.route("/api/auth/me", methods=["GET"])
@require_citizen
def current_citizen():
    return jsonify({"profile": profile_from_user(g.citizen)}), 200


@app.route("/api/auth/logout", methods=["POST"])
@require_citizen
def logout_citizen():
    raw_token = request.headers.get("Authorization", "")[7:].strip()
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    session = CitizenSession.query.filter_by(token_hash=token_hash, user_id=g.citizen.id, revoked_at=None).first()
    if session:
        session.revoked_at = datetime.utcnow()
        db.session.commit()
    return jsonify({"status": "signed_out"}), 200

@app.route("/api/benchmark/load", methods=["POST"])
def load_benchmark():
    """Manually trigger loading of IndiaWelfare-606 benchmark data"""
    try:
        success = load_benchmark_schemes()
        if success:
            client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
            db = client["policy_db"]
            count = db["schemes"].count_documents({"is_benchmark": True})
            return jsonify({
                "status": "success",
                "message": f"Benchmark data loaded",
                "schemes_count": count
            }), 200
        else:
            return jsonify({
                "status": "error",
                "message": "Failed to load benchmark data"
            }), 500
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500


@app.route("/api/benchmark/status", methods=["GET"])
def benchmark_status():
    """Get benchmark data status"""
    try:
        client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
        db = client["policy_db"]
        schemes_collection = db["schemes"]

        benchmark_count = schemes_collection.count_documents({"is_benchmark": True})
        total_count = schemes_collection.count_documents({})

        return jsonify({
            "benchmark_schemes": benchmark_count,
            "total_schemes": total_count,
            "benchmark_source": "IndiaWelfare-606",
            "status": "loaded" if benchmark_count > 0 else "not_loaded"
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500


@app.route("/api/benchmark/evaluate", methods=["GET"])
def benchmark_evaluate():
    """Return dataset quality metrics for the in-memory IndiaWelfare-606 dataset.
    This endpoint avoids initializing LLM/models so it can run even when local
    model files are missing — it only loads the benchmark dataset and evaluates it."""
    # Ensure benchmark data is present in-memory (no LLM required)
    load_benchmark_schemes()
    global india_welfare_records
    metrics = evaluate_dataset_quality(india_welfare_records)
    # include a few sample records for spot-checking (trim large fields)
    samples = []
    for r in india_welfare_records[:5]:
        samples.append({
            "benchmark_id": r.get("benchmark_id"),
            "scheme_name": r.get("scheme_name")[:200] if r.get("scheme_name") else "",
            "eligibility_text_length": len(r.get("eligibility_text") or ""),
            "state": r.get("state"),
            "source_file": r.get("source_file")
        })
    return jsonify({"metrics": metrics, "samples": samples})

@app.route("/api/users/<int:user_id>", methods=["GET"])
@require_citizen
def get_user(user_id):
    if int(user_id) != g.citizen.id:
        return jsonify({"error": "User not found."}), 404
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    return jsonify({
        "id": user.id,
        "name": user.name,
        "age": user.age,
        "gender": user.gender,
        "state": user.state,
        "occupation": user.occupation,
        "monthly_income": float(user.monthly_income)
    })

@app.route("/api/health")
def health():
    try:
        client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
        db = client["policy_db"]
        benchmark_count = db["schemes"].count_documents({"is_benchmark": True})

        return jsonify({
            "status": "ok",
            "agents_ready": AGENTS_READY,
            "benchmark_schemes_loaded": benchmark_count,
            "data_source": "IndiaWelfare-606"
        })
    except Exception as e:
        return jsonify({
            "status": "ok",
            "agents_ready": AGENTS_READY,
            "benchmark_schemes_loaded": 0,
            "warning": "Could not connect to MongoDB"
        })


@app.route("/api/evidence/workflows", methods=["POST"])
@require_citizen
def create_evidence_workflow():
    initialize_agents()
    ensure_m1_tables()
    payload = get_json()
    if not isinstance(payload, dict):
        return jsonify({"error": "A JSON object is required."}), 400
    user_id = g.citizen.id
    scheme_ids = payload.get("scheme_ids")
    if not isinstance(user_id, int) or user_id <= 0:
        return jsonify({"error": "user_id must be a positive integer."}), 400
    if not isinstance(scheme_ids, list) or not scheme_ids or len(scheme_ids) > 50:
        return jsonify({"error": "scheme_ids must be a non-empty list of at most 50 IDs."}), 400
    scheme_ids = list(dict.fromkeys(str(item).strip() for item in scheme_ids if str(item).strip()))
    if not scheme_ids:
        return jsonify({"error": "At least one valid scheme ID is required."}), 400
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404

    parent_workflow_id = payload.get("based_on_workflow_id")
    parent_snapshot = None
    if parent_workflow_id is not None:
        if not isinstance(parent_workflow_id, str) or not parent_workflow_id.strip():
            return jsonify({"error": "based_on_workflow_id must be a non-empty workflow ID."}), 400
        parent_row = get_owned_workflow(parent_workflow_id.strip(), user_id)
        if not parent_row:
            return jsonify({"error": "Parent workflow not found for this user."}), 404
        try:
            parent_snapshot = restore_workflow(parent_row)
        except Exception as e:
            return jsonify({"error": "Could not restore parent workflow.", "detail": str(e)}), 500
        if parent_snapshot.get("status") != "complete" or parent_snapshot.get("action", {}).get("action") != "continue":
            return jsonify({"error": "A new scheme workflow can start only after the prior workflow is resolved."}), 409
        profile = copy.deepcopy(parent_snapshot.get("current_profile") or profile_from_user(user))
        prior_evidence = copy.deepcopy(parent_snapshot.get("extracted_evidence") or [])
    else:
        profile = profile_from_user(user)
        prior_evidence = []

    schemes = [load_scheme_for_workflow(scheme_id) for scheme_id in scheme_ids]
    missing_ids = [scheme_id for scheme_id, scheme in zip(scheme_ids, schemes) if scheme is None]
    if missing_ids:
        return jsonify({"error": "One or more schemes were not found.", "scheme_ids": missing_ids}), 404

    # Reuse an open workflow for the same user and scheme set after an HTTP retry or page revisit.
    existing_rows = EvidenceWorkflow.query.filter_by(user_id=user_id).order_by(EvidenceWorkflow.created_at.desc()).limit(20).all()
    for existing in existing_rows:
        state = existing.state_json or {}
        if existing.status in {"ready", "awaiting_input"} and state.get("scheme_ids") == sorted(scheme_ids) and state.get("parent_workflow_id") == (parent_workflow_id.strip() if parent_workflow_id else None):
            restore_workflow(existing)
            return jsonify({"workflow": workflow_controller.get_status(existing.workflow_id), "workflow_id": existing.workflow_id}), 200

    snapshot = workflow_controller.start(profile, prior_evidence, schemes)
    workflow_id = snapshot["workflow_id"]
    if parent_snapshot:
        child = workflow_controller.workflows[workflow_id]
        child["parent_workflow_id"] = parent_snapshot["workflow_id"]
        child["evidence_history"].append({
            "kind": "workflow_continuation",
            "parent_workflow_id": parent_snapshot["workflow_id"],
            "source": {"kind": "resolved_prior_workflow"},
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "payload": {"scheme_ids": sorted(scheme_ids)},
        })
        snapshot = workflow_controller.get_status(workflow_id)
    state = json_safe(workflow_controller.export_state(workflow_id))
    row = EvidenceWorkflow(workflow_id=workflow_id, user_id=user_id, status=state["status"], state_json=state)
    try:
        db.session.add(row)
        # EvidenceEvent has a database FK to EvidenceWorkflow. There is no ORM
        # relationship ordering these inserts, so persist the parent first in
        # this transaction before adding any initial evidence rows.
        db.session.flush()
        for event in state.get("evidence_history", []):
            append_evidence_event(workflow_id, user_id, event)
        db.session.commit()
    except Exception:
        db.session.rollback()
        # The workflow is not durable if any initial event failed; discard its
        # in-memory copy as well so a retry starts from persisted state.
        if workflow_controller is not None:
            workflow_controller.workflows.pop(workflow_id, None)
        app.logger.exception("Could not persist initial evidence workflow %s", workflow_id)
        return jsonify({"error": "Could not create evidence workflow."}), 500
    return jsonify({"workflow_id": workflow_id, "workflow": workflow_controller.get_status(workflow_id)}), 201


@app.route("/api/evidence/workflows/<workflow_id>", methods=["GET"])
@require_citizen
def get_evidence_workflow(workflow_id):
    ensure_m1_tables()
    user_id = g.citizen.id
    row = get_owned_workflow(workflow_id, user_id)
    if not row:
        return jsonify({"error": "Workflow not found for this user."}), 404
    try:
        snapshot = restore_workflow(row)
    except Exception as e:
        return jsonify({"error": "Could not restore workflow.", "detail": str(e)}), 500
    events = EvidenceEvent.query.filter_by(workflow_id=workflow_id, user_id=user_id).order_by(EvidenceEvent.id.asc()).all()
    snapshot["evidence_history"] = [event.event_json for event in events]
    return jsonify({"workflow": json_safe(snapshot)}), 200


@app.route("/api/users/<int:user_id>/evidence-workflows", methods=["GET"])
@require_citizen
def list_user_evidence_workflows(user_id):
    ensure_m1_tables()
    if int(user_id) != g.citizen.id:
        return jsonify({"error": "User not found."}), 404
    if not db.session.get(User, user_id):
        return jsonify({"error": "User not found."}), 404
    rows = EvidenceWorkflow.query.filter_by(user_id=user_id).order_by(EvidenceWorkflow.created_at.desc()).limit(100).all()
    return jsonify({"workflows": [
        {"workflow_id": row.workflow_id, "status": row.status, "created_at": row.created_at.isoformat() if row.created_at else None,
         "scheme_ids": (row.state_json or {}).get("scheme_ids", []), "action": (row.state_json or {}).get("action", {})}
        for row in rows
    ]}), 200


def process_workflow_response(workflow_id, payload, expected_action):
    ensure_m1_tables()
    if not isinstance(payload, dict):
        return jsonify({"error": "A JSON object is required."}), 400
    user_id = g.citizen.id
    responses = payload.get("responses")
    if not isinstance(responses, dict) or not responses:
        return jsonify({"error": "responses must be a non-empty object."}), 400
    allowed = {"income", "monthly_income", "age", "dob", "date_of_birth", "state"}
    if set(responses) - allowed:
        return jsonify({"error": "Unsupported clarification field.", "fields": sorted(set(responses) - allowed)}), 400
    row = get_owned_workflow(workflow_id, user_id)
    if not row:
        return jsonify({"error": "Workflow not found for this user."}), 404
    snapshot = restore_workflow(row)
    allowed_actions = set(expected_action) if isinstance(expected_action, (list, tuple, set)) else {expected_action}
    if snapshot.get("action", {}).get("action") not in allowed_actions:
        return jsonify({"error": "Workflow is not requesting this kind of information.", "action": snapshot.get("action")}), 409
    old_history_count = len(workflow_controller.export_state(workflow_id).get("evidence_history", []))
    try:
        snapshot = workflow_controller.submit_clarification(workflow_id, responses)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    state = workflow_controller.export_state(workflow_id)
    persist_workflow_state(row, workflow_id)
    for event in state.get("evidence_history", [])[old_history_count:]:
        append_evidence_event(workflow_id, user_id, event)
    db.session.commit()
    return jsonify({"workflow": json_safe(snapshot)}), 200


@app.route("/api/evidence/workflows/<workflow_id>/clarifications", methods=["POST"])
@require_citizen
def submit_evidence_clarification(workflow_id):
    initialize_agents()
    # Accept a corrected value for any clarification request. The controller
    # treats the citizen confirmation as the current value and recomputes the
    # affected schemes without a human-review stage.
    return process_workflow_response(workflow_id, get_json(), {"request_clarification", "escalate"})


@app.route("/api/evidence/workflows/<workflow_id>/missing-information", methods=["POST"])
@require_citizen
def submit_missing_information(workflow_id):
    initialize_agents()
    return process_workflow_response(workflow_id, get_json(), "request_missing_information")


@app.route("/api/evidence/workflows/<workflow_id>/reevaluate", methods=["POST"])
@require_citizen
def reevaluate_evidence_workflow(workflow_id):
    initialize_agents()
    ensure_m1_tables()
    payload = get_json()
    if not isinstance(payload, dict):
        return jsonify({"error": "A JSON object is required."}), 400
    row = get_owned_workflow(workflow_id, g.citizen.id)
    if not row:
        return jsonify({"error": "Workflow not found for this user."}), 404
    snapshot = restore_workflow(row)
    scheme_ids = payload.get("scheme_ids")
    if scheme_ids is not None and (not isinstance(scheme_ids, list) or not all(isinstance(item, str) for item in scheme_ids)):
        return jsonify({"error": "scheme_ids must be a list of strings."}), 400
    if snapshot.get("status") == "complete" and set(scheme_ids or snapshot.get("reevaluated_scheme_ids", [])) <= set(snapshot.get("reevaluated_scheme_ids", [])):
        return jsonify({"workflow": json_safe(snapshot)}), 200
    try:
        snapshot = workflow_controller.selective_reevaluate(workflow_id, scheme_ids)
    except ValueError as e:
        return jsonify({"error": str(e)}), 409
    except RuntimeError as e:
        return jsonify({"error": str(e)}), 503
    persist_workflow_state(row, workflow_id)
    for event in workflow_controller.export_state(workflow_id).get("evidence_history", [])[-1:]:
        append_evidence_event(workflow_id, g.citizen.id, event)
    db.session.commit()
    return jsonify({"workflow": json_safe(snapshot)}), 200


@app.route("/api/save-profile", methods=["POST"])
@require_citizen
def save_profile():
    # Saving a profile only needs PostgreSQL. Agent/vector initialization is
    # deliberately skipped here: on a cold start it takes ~20s and, when the
    # search stack is degraded, it used to leave the form stuck on "Saving".
    data = request.get_json()
    if not data:
        return jsonify({"error": "Invalid JSON"}), 400

    user = g.citizen
    required = ("name", "age", "gender", "state", "occupation", "monthly_income")
    if any(data.get(key) in (None, "") for key in required):
        return jsonify({"error": "All profile fields are required."}), 400
    try:
        age = int(data["age"])
        income = float(data["monthly_income"])
        name, gender, state, occupation = (str(data[key]).strip() for key in ("name", "gender", "state", "occupation"))
        if (not name or len(name) > 100 or age < 1 or age > 125 or income < 0 or
                len(gender) > 10 or len(state) > 50 or len(occupation) > 50 or
                not all((gender, state, occupation))):
            raise ValueError("Invalid profile")
    except (TypeError, ValueError, OverflowError):
        return jsonify({"error": "Profile values are invalid."}), 400
    user.name, user.age, user.gender, user.state = name, age, gender, state
    user.occupation, user.monthly_income = occupation, income
    db.session.commit()

    return jsonify({"status": "success", "profile": profile_from_user(user), "user_id": user.id})


# -------------------- SEARCH SCHEMES --------------------
@app.route("/api/search-schemes", methods=["POST"])
@require_citizen
def search_schemes():
    initialize_agents()
    data = get_json()
    interaction_id = str(uuid.uuid4())

    # 🔹 SYSTEM TRACE (NEW)
    system_trace = []

    if not data:
        return jsonify({"error": "Invalid JSON"}), 400

    query = data.get("query")
    user_profile = profile_from_user(g.citizen)

    if not query:
        return jsonify({"error": "Query required"}), 400

    def citizen_progress(scheme_id):
        version = ApplicationPathwayVersion.query.filter_by(
            user_id=g.citizen.id, scheme_id=str(scheme_id)
        ).order_by(ApplicationPathwayVersion.created_at.desc()).first()
        if not version or not version.steps_json:
            return None
        rows = ApplicationStepProgress.query.filter_by(
            user_id=g.citizen.id, scheme_id=str(scheme_id), pathway_version_id=version.id
        ).all()
        completed = {row.step_id for row in rows if row.status == "completed"}
        return {"version": version.version, "steps": version.steps_json, "completed": completed}

    # 🔹 TRACE: request accepted
    system_trace.append({
        "step": 1,
        "event": "SEARCH_REQUEST_ACCEPTED",
        "node": "API_GATEWAY",
        "details": {
            "has_query": True,
            "has_profile": bool(user_profile)
        }
    })

    # 🔹 POLICY RETRIEVER (PASS TRACE)
    retrieved = policy_agent.retrieve_policies(
        query=query,
        user_profile=user_profile,
        top_k=10,
        system_trace=system_trace
    )

    # ❗ These agents are NOT visualized yet (kept unchanged)
    eligible, rejected = elig_agent.validate_user_for_schemes(
        user_profile, retrieved
    )

    retrieved_by_id = {
        str(item.get("scheme_id") or item.get("_id")): item
        for item in retrieved
    }
    eligible_ids = {str(item.get("scheme_id") or item.get("_id")) for item in eligible}
    rejected_by_id = {str(item.get("scheme_id") or item.get("_id")): item for item in rejected}
    rejected_ids = set(rejected_by_id)

    def enrich(schemes):
        enriched = []
        for s in schemes:
            sid = str(s.get("scheme_id") or s.get("_id"))
            retrieval_row = retrieved_by_id.get(sid, {})
            try:
                full = schemes_collection.find_one({"_id": ObjectId(sid)})
            except Exception:
                full = schemes_collection.find_one({"_id": sid})

            s["_id"] = sid
            s["scheme_id"] = sid
            for score_field in ("similarity_score", "semantic_score", "query_overlap", "occupation_overlap", "profile_score", "rank"):
                if score_field not in s and score_field in retrieval_row:
                    s[score_field] = retrieval_row[score_field]
            # Keep the retriever's independently measured contributions when
            # EligibilityAgent returns a separate result object.
            components = dict(retrieval_row.get("component_scores") or s.get("component_scores") or {})
            for factor in ("relevance", "profile_alignment"):
                components.setdefault(factor, {
                    "score": None,
                    "status": "unavailable",
                    "provenance": "PolicyRetrieverAgent component not present for this scheme",
                })
            rejected_result = rejected_by_id.get(sid, {})
            has_unknown_rule = bool(rejected_result.get("unknown_fields")) or any(
                rule.get("status") == "UNKNOWN"
                for rule in (rejected_result.get("per_rule_results") or [])
                if isinstance(rule, dict)
            ) or any(
                value.get("status") == "UNKNOWN"
                for value in (rejected_result.get("eligibility_matrix") or {}).values()
                if isinstance(value, dict)
            )
            eligibility_status = (
                "eligible" if sid in eligible_ids else
                "unknown" if sid in rejected_ids and has_unknown_rule else
                "ineligible" if sid in rejected_ids else "unknown"
            )
            components["eligibility"] = {
                "score": 1.0 if eligibility_status == "eligible" else 0.0 if eligibility_status == "ineligible" else None,
                "status": eligibility_status,
                "provenance": "EligibilityAgent hard gate; UNKNOWN criteria stay unknown in diagnostics and the gate is unchanged",
            }
            components["document_trust"] = {
                "score": None,
                "status": "unavailable",
                "provenance": "No uploaded document trust score is available for this citizen and scheme",
            }
            trust_rows = CitizenDocumentRecord.query.filter_by(user_id=g.citizen.id, scheme_id=sid).all()
            trust_scores = [row.trust_json.get("score") for row in trust_rows
                            if isinstance(row.trust_json, dict) and isinstance(row.trust_json.get("score"), (int, float))]
            if trust_scores:
                components["document_trust"] = {
                    "score": round(sum(trust_scores) / len(trust_scores), 4), "status": "measured_heuristic",
                    "provenance": f"Mean of {len(trust_scores)} saved per-upload processing-trust scores; authenticity is unverified",
                }
            components["completion_readiness"] = {
                "score": None,
                "status": "unavailable",
                "provenance": "No versioned pathway progress has been recorded for this citizen and scheme",
            }
            progress = citizen_progress(sid)
            if progress and progress["steps"]:
                completion = len(progress["completed"]) / len(progress["steps"])
                components["completion_readiness"] = {
                    "score": round(completion, 4), "status": "measured",
                    "provenance": f"Completed steps in pathway version {progress['version']} / total steps",
                }
                version_row = ApplicationPathwayVersion.query.filter_by(
                    user_id=g.citizen.id, scheme_id=sid, version=progress["version"]
                ).first()
                saved_rows = {row.step_id: row.status for row in ApplicationStepProgress.query.filter_by(
                    user_id=g.citizen.id, scheme_id=sid, pathway_version_id=version_row.id
                ).all()} if version_row else {}
                s["application_progress"] = {
                    "version": progress["version"], "completed_steps": len(progress["completed"]),
                    "total_steps": len(progress["steps"]),
                    "steps": [{**step, "status": saved_rows.get(step["step_id"], "not_started")} for step in progress["steps"]],
                }
            s["component_scores"] = components
            s["unattributed_ranking_adjustments"] = retrieval_row.get("unattributed_ranking_adjustments", {})

            if full:
                s["description"] = full.get("description", "")
                s["benefits_text"] = full.get("benefits_text", "")
                s["eligibility_text"] = full.get("eligibility_text", "")
                s["documents_required_text"] = full.get("documents_required_text", "")
                # The guidance journey shows the scheme's own procedure alongside
                # the generated plan. This is read-only context, not a new rule.
                s["application_steps_text"] = full.get("application_steps_text", "")
                s["scheme_name"] = full.get("scheme_name", s.get("scheme_name", ""))
                # Add eligibility rules if present
                if "eligibility_rules" not in s and "eligibility_rules" in full:
                    s["eligibility_rules"] = full.get("eligibility_rules", {})
                # Add additional metadata from the scheme
                s["category"] = full.get("category", "")
                s["max_income"] = full.get("max_income", "")
                s["min_age"] = full.get("min_age", "")
                s["max_age"] = full.get("max_age", "")
                s["state"] = full.get("state", "")
                s["gender"] = full.get("gender", "")
                s["occupation"] = full.get("occupation", "")
                s["community"] = full.get("community", "")
                s["application_url"] = full.get("application_url", "")
                s["ministry"] = full.get("ministry", "")

            enriched.append(s)
        return enriched

    # 🔹 SYSTEM SNAPSHOT (UPGRADED, NOT BROKEN)
    system_snapshot = {
        "interaction_id": interaction_id,
        "active_phase": "SCHEME_DISCOVERY",
        "active_agent": "POLICY_RETRIEVER_AGENT",
        "trace": system_trace,
        "metrics": {
            "query": query,
            "schemes_found": len(retrieved)
        }
    }

    print("\n📊 SYSTEM SNAPSHOT")
    print(json.dumps(system_snapshot, indent=2))

    eligible_enriched = enrich(eligible)
    completion_ranking = []
    recommendations = []
    for item in eligible_enriched:
        readiness = item["component_scores"]["completion_readiness"]["score"]
        progress = item.get("application_progress")
        if not progress or readiness is None:
            continue
        suitability = max(0.0, min(1.0, float(item.get("similarity_score") or 0.0) / 2.4))
        combined = 0.7 * suitability + 0.3 * readiness
        total = progress.get("total_steps", 0) if progress else None
        completed = progress.get("completed_steps", 0) if progress else None
        completion_ranking.append({
            "scheme_id": str(item.get("scheme_id") or item.get("_id")),
            "normalized_suitability": round(suitability, 4),
            "readiness_score": readiness,
            "extended_score": round(combined, 4),
            "burden": {"remaining_steps": total - completed if total is not None else None,
                       "estimated_effort": "unknown"},
            "application_progress": progress,
            "score_explanation": "Uses the existing 0.7 suitability / 0.3 readiness blend when saved progress exists; otherwise falls back to suitability.",
        })
        if progress:
            pending = next((step for step in progress["steps"] if step["status"] != "completed"), None)
            if pending:
                recommendations.append({"scheme_id": str(item.get("scheme_id") or item.get("_id")),
                                        "description": pending["label"], "action_type": "complete_application_step",
                                        "step_id": pending["step_id"], "version": progress["version"]})
    completion_ranking.sort(key=lambda item: (-item["extended_score"], -item["normalized_suitability"], item["scheme_id"]))

    return jsonify(serialize({
        "interaction_id": interaction_id,
        "top_schemes": enrich(retrieved),
        "eligible_schemes": eligible_enriched,
        "rejected_schemes": enrich(rejected),
        "completion_ranking": completion_ranking,
        "readiness_recommendations": recommendations,
        "completion_ranking_status": "available_for_schemes_with_saved_pathways" if any(
            item["readiness_score"] is not None for item in completion_ranking
        ) else "awaiting_saved_pathways",
        "_system": system_snapshot
    }))



# -------------------- REQUIRED DOCUMENTS --------------------
@app.route("/api/get-required-documents", methods=["POST"])
def get_required_documents():
    initialize_agents()
    data = get_json()

    if not data:
        return jsonify({"error": "Invalid JSON"}), 400

    scheme_id = data.get("scheme_id")
    if not scheme_id:
        return jsonify({"error": "scheme_id required"}), 400

    try:
        scheme = schemes_collection.find_one({"_id": ObjectId(scheme_id)})
    except Exception:
        scheme = schemes_collection.find_one({"_id": scheme_id})

    if not scheme:
        return jsonify({"error": "Scheme not found"}), 404

    required_docs = doc_agent.get_required_documents(
        scheme_id=scheme_id,
        raw_documents_text=scheme.get("documents_required_text", "")
    )
    extraction = doc_agent.extract_required_documents(scheme_id, scheme.get("documents_required_text", ""))
    return jsonify({
        "required_documents": serialize(required_docs),
        "requirements_status": extraction.get("requirements_status", "unknown"),
        "source": "mongodb.documents_required_text",
    })


# -------------------- DOCUMENT VALIDATION --------------------
@app.route("/api/validate-document", methods=["POST"])
@require_citizen
def validate_document():
    initialize_agents()

    # ===== STEP 1: VALIDATE REQUEST =====
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files["file"]
    scheme_id = request.form.get("scheme_id")
    document_type = request.form.get("document_type")
    workflow_id = request.form.get("workflow_id")
    workflow_user_id = g.citizen.id if workflow_id else None
    try:
        user_profile = json.loads(request.form.get("user_profile", "{}"))
        if not isinstance(user_profile, dict):
            user_profile = {}
    except (TypeError, json.JSONDecodeError):
        user_profile = {}

    workflow_row = None
    workflow_history_count = 0
    if workflow_id or workflow_user_id:
        if not workflow_id or not workflow_user_id:
            return jsonify({"error": "workflow_id and user_id must be supplied together."}), 400
        ensure_m1_tables()
        workflow_row = get_owned_workflow(workflow_id, workflow_user_id)
        if not workflow_row:
            return jsonify({"error": "Workflow not found for this user."}), 404
        try:
            workflow_snapshot = restore_workflow(workflow_row)
        except Exception as e:
            return jsonify({"error": "Could not restore workflow.", "detail": str(e)}), 500
        if str(scheme_id) not in workflow_snapshot.get("scheme_ids", []):
            return jsonify({"error": "Scheme is not part of this workflow."}), 400
        workflow_history_count = len(workflow_controller.export_state(workflow_id).get("evidence_history", []))
        user_profile = workflow_snapshot.get("current_profile", {})

    document_owner_id = str(g.citizen.id)

    if not file or file.filename == "":
        return jsonify({"error": "Invalid file"}), 400

    if not scheme_id or not document_type:
        return jsonify({"error": "Missing scheme_id or document_type"}), 400

    if not allowed_file(file.filename):
        return jsonify({"error": f"File type not allowed. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"}), 400

    # Load the scheme and its actual MongoDB requirements before saving bytes.
    try:
        source_scheme = schemes_collection.find_one({"_id": ObjectId(scheme_id)})
    except Exception:
        source_scheme = schemes_collection.find_one({"_id": scheme_id})
    if not source_scheme:
        return jsonify({"error": "Scheme not found"}), 404
    try:
        doc_agent.get_required_documents(scheme_id, source_scheme.get("documents_required_text", ""))
    except Exception as e:
        return jsonify({"error": f"Could not load scheme document rules: {str(e)}"}), 500

    print(f"\n📋 DOCUMENT VALIDATION START")
    print(f"  Scheme ID: {scheme_id}")
    print(f"  Document Type: {document_type}")
    print(f"  File: {file.filename}")

    # ===== STEP 2: SAVE FILE =====
    filename = f"{secrets.token_hex(20)}{Path(file.filename).suffix.lower()}"
    timestamp = int(time.time())
    path = os.path.join(app.config["UPLOAD_FOLDER"], filename)

    try:
        file.save(path)
        if not os.path.exists(path):
            return jsonify({"error": "Failed to save file"}), 500
        os.chmod(path, 0o600)
        print(f"  ✅ File saved under private storage key: {filename}")
    except Exception:
        app.logger.warning("Document storage failed for citizen %s", g.citizen.id)
        return jsonify({"error": "File save failed."}), 500

    # ===== STEP 3: INITIALIZE SCHEME RULES IN AGENT =====
    try:
        if scheme_id not in doc_agent.doc_rules:
            print(f"  ℹ️  Initializing doc_rules for {scheme_id}...")
            required_docs = doc_agent.get_required_documents(scheme_id, "")
        hydrate_document_agent_documents(scheme_id, g.citizen.id)
    except Exception as e:
        print(f"  ⚠️  Warning initializing doc_rules: {str(e)}")

    # ===== STEP 4: VALIDATE DOCUMENT =====
    try:
        result = doc_agent.validate_single_document(
            scheme_id,
            document_type,
            {"file_path": path},
            profile=user_profile,
            citizen_id=document_owner_id,
        )
        print(f"  📋 Validation result: {result}")
    except Exception as e:
        print(f"  ❌ Validation error: {str(e)}")
        try:
            os.remove(path)
        except:
            pass
        app.logger.exception("Document validation failed for citizen %s, scheme %s", g.citizen.id, scheme_id)
        return jsonify({"error": "Document validation failed."}), 500

    # Keep OCR/document-type validation independent from attribute extraction.
    # Older agent results (or a valid certificate with no supported labels) can
    # contain OCR text but no evidence list, so reuse the existing conservative
    # extractor at this boundary when the agent did not provide observations.
    evidence = result.get("extracted_evidence")
    if not isinstance(evidence, list) or not evidence:
        evidence = extract_structured_evidence(
            result.get("ocr_text_full", result.get("ocr_text", "")),
            document_type=document_type,
            source=path,
        )
        result["extracted_evidence"] = evidence
        result["reconciliation"] = reconcile_profile_evidence(user_profile, evidence)

    def remove_private_paths(value):
        if isinstance(value, dict):
            clean = {key: remove_private_paths(item) for key, item in value.items() if key != "file_path"}
            source = clean.get("source")
            if isinstance(source, dict) and source.get("kind") in {"document_ocr", "document_upload"}:
                source.setdefault("storage_key", filename)
            return clean
        if isinstance(value, list):
            return [remove_private_paths(item) for item in value]
        return value

    evidence = remove_private_paths(evidence)
    result["extracted_evidence"] = evidence
    result["reconciliation"] = remove_private_paths(result.get("reconciliation", {}))

    workflow_snapshot = None
    if workflow_row:
        document_event = {
            "kind": "document_observation",
            "scheme_id": str(scheme_id),
            "document_type": document_type,
            "source": {"kind": "document_upload", "storage_key": filename},
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "confidence": result.get("confidence", 0.0),
            "ocr_text": result.get("ocr_text_full", result.get("ocr_text", "")),
            "validation": {"status": result.get("status"), "reason": result.get("reason")},
            "extracted_values": evidence,
        }
        workflow_snapshot = workflow_controller.add_document_evidence(workflow_id, evidence, document_event)
        try:
            state = json_safe(workflow_controller.export_state(workflow_id))
            workflow_row.state_json = state
            workflow_row.status = state.get("status", "ready")
            for event in state.get("evidence_history", [])[workflow_history_count:]:
                append_evidence_event(workflow_id, workflow_user_id, event)
            db.session.commit()
        except Exception:
            db.session.rollback()
            app.logger.exception("Could not persist upload evidence for workflow %s", workflow_id)
            return jsonify({"error": "Could not persist document evidence."}), 500
        result["reconciliation"] = workflow_snapshot.get("reconciliation", result.get("reconciliation", {}))
        decision_relevance = workflow_snapshot.get("decision_relevance", {})
    else:
        try:
            try:
                scheme_for_relevance = schemes_collection.find_one({"_id": ObjectId(scheme_id)})
            except Exception:
                scheme_for_relevance = schemes_collection.find_one({"_id": scheme_id})
            scheme_for_relevance = scheme_for_relevance or {"_id": scheme_id}
            if not scheme_for_relevance.get("canonical_rules"):
                scheme_for_relevance["eligibility_rules"] = elig_agent.precomputed_rules.get(str(scheme_id), {})
            decision_relevance = assess_decision_relevance(
                result.get("reconciliation", {}),
                user_profile,
                [scheme_for_relevance],
            )
        except Exception as e:
            decision_relevance = {
                "schemes": [{"scheme_id": str(scheme_id), "assessment": "indeterminate", "review_required": True, "explanation": f"Eligibility impact could not be assessed: {str(e)}"}],
                "affected_scheme_ids": [],
                "review_required_scheme_ids": [str(scheme_id)],
            }

    # ===== STEP 5: GET VALIDATION MATRIX =====
    try:
        status_snapshot = doc_agent.get_document_validation_status(scheme_id, citizen_id=document_owner_id)
        print(f"\n📊 DOCUMENT VALIDATION MATRIX")
        print(json.dumps(status_snapshot, indent=2))
    except Exception as e:
        print(f"  ⚠️  Could not get validation matrix: {str(e)}")
        status_snapshot = {}

    # ===== STEP 6: EXTRACT OCR DETAILS FROM RESULT =====
    ocr_text_full = result.get("ocr_text_full", result.get("ocr_text", ""))
    ocr_text = result.get("ocr_text", ocr_text_full)
    extracted_keywords = result.get("extracted_keywords", [])
    file_size = os.path.getsize(path) if os.path.exists(path) else 0
    file_type = os.path.splitext(path)[1].lower()
    document_trust = score_document_trust(
        validation_status=result.get("status"),
        validation_confidence=result.get("confidence"),
        source_kind="document_upload",
        source_timestamp=str(timestamp),
        source_reference_present=bool(path and os.path.isfile(path)),
        extracted_evidence=result.get("extracted_evidence"),
        reconciliation=result.get("reconciliation"),
    )

    # ===== STEP 7: RETURN ENHANCED RESPONSE =====
    response = {
        "status": "valid" if result.get("status") == "PASS" else "invalid",
        "reason": result.get("reason", "Document validation complete"),
        "file_type": file_type,
        "file_size": file_size,
        "document_type": document_type,
        "scheme_id": scheme_id,
        "validation_matrix": status_snapshot.get("document_validation_matrix", {}),
        "ocr_text": ocr_text[:500],  # First 500 chars of OCR
        "ocr_text_full": ocr_text_full,
        "ocr_text_length": len(ocr_text),
        "ocr_text_full_length": len(ocr_text_full),
        "extracted_keywords": extracted_keywords,
        "extracted_evidence": result.get("extracted_evidence", []),
        "reconciliation": result.get("reconciliation", {}),
        "decision_relevance": decision_relevance,
        "document_trust": document_trust,
        "workflow": json_safe(workflow_snapshot) if workflow_snapshot else None,
        "matching_keywords": result.get("matched_keywords", []),
        "fuzzy_match_threshold": 0.75,
        "processing_timestamp": int(time.time()),
        "validation_details": {
            "document_recognized": result.get("status") == "PASS",
            "keywords_found": len(result.get("matched_keywords", [])) > 0,
            "confidence_score": result.get("confidence", 0.0)
        }
    }

    # Store only a private storage key and derived validation metadata. The raw
    # file remains in the configured private uploads directory.
    trust_payload = response.get("document_trust") or {}
    db.session.add(CitizenDocumentRecord(
        user_id=g.citizen.id, scheme_id=str(scheme_id), document_type=str(document_type),
        storage_key=filename, validation_status=str(result.get("status", "unknown")),
        validation_json={"confidence": result.get("confidence"), "reason": result.get("reason"),
                         "extracted_evidence": json_safe(evidence),
                         "reconciliation": json_safe(result.get("reconciliation", {}))},
        trust_json=json_safe(trust_payload),
    ))
    db.session.commit()

    print(f"\n✅ RESPONSE: {response}\n")
    return jsonify(response)


# -------------------- PATHWAY GENERATION --------------------
@app.route("/api/generate-guidance", methods=["POST"])
@require_citizen
def generate_pathway():
    initialize_agents()
    data = request.get_json(silent=True)

    if not data:
        return jsonify({"error": "Invalid JSON"}), 400

    eligibility_output = data.get("eligibility_output")
    document_status = data.get("document_status")  # keep missing docs here

    if not isinstance(eligibility_output, dict):
        eligibility_output = {}
    if not isinstance(document_status, dict):
        document_status = {}

    if not eligibility_output and not document_status:
        return jsonify({"error": "eligibility_output and document_status required"}), 400

    scheme_id = str(eligibility_output.get("scheme_id") or "").strip()
    if not scheme_id:
        return jsonify({"error": "scheme_id is required to save application progress."}), 400
    try:
        source_scheme = schemes_collection.find_one({"_id": ObjectId(scheme_id)})
    except Exception:
        source_scheme = None
    if not source_scheme and schemes_collection:
        source_scheme = schemes_collection.find_one({"_id": scheme_id})
    if not source_scheme:
        return jsonify({"error": "Scheme not found."}), 404
    source_scheme = dict(source_scheme)
    # Use the canonical scheme record and this authenticated citizen's saved
    # upload validations; caller-supplied scheme/document descriptions cannot
    # create readiness evidence.
    eligibility_output = {**eligibility_output, "scheme_id": scheme_id,
                          "scheme_name": source_scheme.get("scheme_name", ""),
                          "scheme_details": {key: source_scheme.get(key, "") for key in
                                             ("description", "benefits_text", "application_url")}}
    requirements = doc_agent.get_required_documents(
        scheme_id, source_scheme.get("documents_required_text", "")
    )
    saved_documents = CitizenDocumentRecord.query.filter_by(
        user_id=g.citizen.id, scheme_id=scheme_id
    ).order_by(CitizenDocumentRecord.created_at.asc()).all()
    latest_by_type = {row.document_type: row for row in saved_documents}
    validation_matrix = {}
    for doc_type, rule in requirements.items():
        saved = latest_by_type.get(str(doc_type))
        status = saved.validation_status if saved else "FAIL"
        validation_matrix[str(doc_type)] = {
            **rule,
            "status": status,
            "description": rule.get("description", str(doc_type)),
            "extracted_evidence": ((saved.validation_json or {}).get("extracted_evidence", []) if saved else []),
            "reconciliation": ((saved.validation_json or {}).get("reconciliation", {}) if saved else {}),
        }
    has_missing_mandatory = any(
        item.get("mandatory", True) and item.get("status") != "PASS"
        for item in validation_matrix.values()
    )
    document_status = {
        "final_document_status": "INCOMPLETE" if has_missing_mandatory else "COMPLETE",
        "document_validation_matrix": validation_matrix,
    }

    cache_key = guidance_cache_key(eligibility_output, document_status)
    cache_key = hashlib.sha256(f"{g.citizen.id}:{cache_key}".encode("utf-8")).hexdigest()
    cached = read_guidance_cache(cache_key)
    if cached is not None:
        scheme_id = str(eligibility_output.get("scheme_id") or "")
        version_row = ApplicationPathwayVersion.query.filter_by(
            user_id=g.citizen.id, scheme_id=scheme_id
        ).order_by(ApplicationPathwayVersion.created_at.desc()).first()
        if version_row:
            cached["application_progress"] = serialize_progress(version_row)
        print(
            "[GUIDANCE] cache hit "
            f"scheme={eligibility_output.get('scheme_id') or eligibility_output.get('scheme_name')}"
        )
        return jsonify({"success": True, **cached, "cached": True})

    started = time.perf_counter()
    try:
        pathway = pathway_agent.generate_pathway(eligibility_output, document_status)
        step_specs = []
        for phase in ("pre_application", "missing_documents", "application_steps", "post_application"):
            entries = pathway.get(phase, [])
            if isinstance(entries, list):
                for entry in entries:
                    label = str(entry).strip()
                    if label:
                        step_specs.append({"phase": phase, "label": label})
        canonical = json.dumps(step_specs, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        version = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:32]
        version_row = ApplicationPathwayVersion.query.filter_by(
            user_id=g.citizen.id, scheme_id=scheme_id, version=version
        ).first()
        if not version_row:
            steps = []
            for spec in step_specs:
                step_id = hashlib.sha256(f"{spec['phase']}\0{len(steps)}\0{spec['label']}".encode("utf-8")).hexdigest()[:20]
                steps.append({**spec, "step_id": step_id})
            version_row = ApplicationPathwayVersion(
                user_id=g.citizen.id, scheme_id=scheme_id, version=version, steps_json=steps
            )
            db.session.add(version_row)
            db.session.commit()
        scheme_details = eligibility_output.get("scheme_details", {}) if isinstance(eligibility_output, dict) else {}
        scheme_payload = {
            "scheme_name": eligibility_output.get("scheme_name", "") if isinstance(eligibility_output, dict) else "",
            "description": scheme_details.get("description", "") if isinstance(scheme_details, dict) else "",
            "benefits_text": scheme_details.get("benefits_text", "") if isinstance(scheme_details, dict) else "",
            "application_url": scheme_details.get("application_url", "") if isinstance(scheme_details, dict) else "",
        }

        payload = {"pathway": pathway, "scheme": scheme_payload,
                   "application_progress": serialize_progress(version_row)}
        write_guidance_cache(cache_key, payload)
        elapsed = round(time.perf_counter() - started, 2)
        print(
            "[GUIDANCE] generated "
            f"scheme={eligibility_output.get('scheme_id') or eligibility_output.get('scheme_name')} "
            f"missing_documents={len(pathway.get('missing_documents', []))} elapsed={elapsed}s"
        )
        return jsonify({"success": True, **payload, "elapsed_seconds": elapsed})
    except Exception as e:
        print(f"[GENERATE_GUIDANCE_ERROR] {e}")
        return jsonify({"success": False, "error": str(e)}), 500


def serialize_progress(version_row):
    rows = {row.step_id: row for row in ApplicationStepProgress.query.filter_by(
        pathway_version_id=version_row.id, user_id=g.citizen.id
    ).all()}
    steps = [{**step, "status": rows[step["step_id"]].status if step["step_id"] in rows else "not_started"}
             for step in version_row.steps_json]
    completed_count = sum(step["status"] == "completed" for step in steps)
    return {
        "scheme_id": version_row.scheme_id,
        "version": version_row.version,
        "steps": steps,
        "completed_steps": completed_count,
        "total_steps": len(steps),
        "updated_at": version_row.created_at.isoformat() if version_row.created_at else None,
    }


@app.route("/api/schemes/<scheme_id>/application-progress", methods=["GET"])
@require_citizen
def get_application_progress(scheme_id):
    version = ApplicationPathwayVersion.query.filter_by(
        user_id=g.citizen.id, scheme_id=str(scheme_id)
    ).order_by(ApplicationPathwayVersion.created_at.desc()).first()
    if not version:
        return jsonify({"error": "No saved pathway exists for this scheme."}), 404
    return jsonify({"progress": serialize_progress(version)}), 200


@app.route("/api/schemes/<scheme_id>/application-progress/<step_id>", methods=["PUT"])
@require_citizen
def update_application_progress(scheme_id, step_id):
    data = get_json()
    status = (data or {}).get("status")
    allowed = {"not_started", "in_progress", "completed", "blocked"}
    if status not in allowed:
        return jsonify({"error": "status must be not_started, in_progress, completed or blocked."}), 400
    version_id = (data or {}).get("version")
    version = ApplicationPathwayVersion.query.filter_by(
        user_id=g.citizen.id, scheme_id=str(scheme_id), version=version_id
    ).first() if isinstance(version_id, str) else None
    if not version or not any(step.get("step_id") == step_id for step in version.steps_json):
        return jsonify({"error": "Pathway step not found for this citizen."}), 404
    row = ApplicationStepProgress.query.filter_by(
        pathway_version_id=version.id, user_id=g.citizen.id, scheme_id=str(scheme_id), step_id=step_id
    ).first()
    if not row:
        row = ApplicationStepProgress(pathway_version_id=version.id, user_id=g.citizen.id,
                                      scheme_id=str(scheme_id), step_id=step_id, status=status)
        db.session.add(row)
    row.status = status
    row.completed_at = datetime.utcnow() if status == "completed" else None
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        row = ApplicationStepProgress.query.filter_by(
            pathway_version_id=version.id, user_id=g.citizen.id,
            scheme_id=str(scheme_id), step_id=step_id,
        ).first()
        if not row:
            return jsonify({"error": "Application progress could not be saved."}), 409
        row.status = status
        row.completed_at = datetime.utcnow() if status == "completed" else None
        db.session.commit()
    return jsonify({"progress": serialize_progress(version)}), 200


# -------------------- RUN --------------------
if __name__ == "__main__":
    # Try to initialize agents, but continue if model files are missing so
    # lightweight endpoints (like benchmark evaluation) remain available.
    try:
        initialize_agents()
    except Exception as e:
        print("⚠️  initialize_agents failed — continuing without full agents:", e)
    # Run in production-like mode for stability (no auto-reloader or debugger thread)
    app.run(host="127.0.0.1", port=5000, debug=False, use_reloader=False, threaded=True)
