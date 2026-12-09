import secrets
import threading
import time
import hashlib
from functools import wraps
from urllib.parse import urlsplit

from flask import current_app, g, jsonify, request
from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.security import check_password_hash

from backend.app.extensions import db
from backend.app.models import Student, StudentSession, User
from backend.models.student import (
    create_session,
    find_by_roll_number,
    find_by_session_token,
    remove_expired_sessions,
    revoke_session,
)
from backend.student_database import get_db

SESSION_DURATION_MS = 8 * 60 * 60 * 1000
REMEMBERED_SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_MAX_ATTEMPTS = 5
ROLL_NUMBER_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9/_-]{1,63}$"


def same_origin_request():
    origin = request.headers.get("Origin")
    forwarded_host = request.headers.get("X-Forwarded-Host")
    forwarded_protocol = request.headers.get("X-Forwarded-Proto")
    expected_host = forwarded_host or request.host
    expected_protocol = forwarded_protocol or request.scheme
    if not origin or not expected_host:
        return False
    try:
        parsed = urlsplit(origin)
        return (
            parsed.scheme == expected_protocol
            and parsed.netloc.casefold() == expected_host.casefold()
        )
    except ValueError:
        return False


def public_student(student):
    def value(key, default=None):
        try:
            return student[key]
        except (IndexError, KeyError):
            return default

    profile_photo = value("profile_photo") or value("photo_path")
    if isinstance(profile_photo, str) and profile_photo.startswith("/"):
        photo_url = profile_photo
    elif isinstance(profile_photo, str) and profile_photo.startswith("student_photos/"):
        photo_url = "/api/student/photo"
    else:
        photo_url = None

    return {
        "studentId": value("student_id"),
        "rollNumber": value("roll_number"),
        "fullName": value("full_name"),
        "name": value("full_name"),
        "email": value("email"),
        "branch": value("branch"),
        "classYear": value("class_year"),
        "division": value("division"),
        "semester": value("semester"),
        "academicYear": value("academic_year"),
        "collegeName": value("college_name"),
        "photoUrl": photo_url,
        "status": value("status"),
        "registrationStatus": value("registration_status", "APPROVED"),
        "gender": value("gender"),
        "course": value("course"),
        "academicSession": value("academic_session"),
        "address": value("address"),
        "city": value("city"),
        "state": value("state"),
        "pinCode": value("pin_code"),
    }


def _registered_student_row(student):
    registration_status = student.registration_status
    return {
        "student_id": student.student_id,
        "roll_number": student.roll_number,
        "full_name": student.full_name,
        "email": student.college_email,
        "branch": student.branch.name,
        "class_year": student.current_year,
        "division": student.division,
        "semester": str(student.semester),
        "academic_year": student.academic_year,
        "college_name": student.college_name,
        "photo_path": student.profile_photo,
        "profile_photo": student.profile_photo,
        "status": student.account_status.title(),
        "registration_status": registration_status,
        "gender": student.gender,
        "course": student.course,
        "academic_session": student.academic_session,
        "address": student.address,
        "city": student.city,
        "state": student.state,
        "pin_code": student.pin_code,
        "rejection_reason": student.rejection_reason,
        "correction_request": student.correction_request,
    }


def _registered_student_by_roll(roll_number):
    return (
        Student.query.join(User)
        .filter(
            func.lower(Student.roll_number) == roll_number.casefold(),
            User.role == "STUDENT",
        )
        .first()
    )


def _registered_student_for_session(token):
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    record = (
        db.session.query(Student, User)
        .join(StudentSession, StudentSession.student_id == Student.id)
        .join(User, User.id == Student.user_id)
        .filter(
            StudentSession.token_hash == token_hash,
            StudentSession.expires_at > int(time.time() * 1000),
        )
        .first()
    )
    if record is None:
        return None
    student, user = record
    if (
        student.registration_status != "APPROVED"
        or student.account_status != "ACTIVE"
        or not user.is_active
        or user.role != "STUDENT"
    ):
        db.session.delete(
            StudentSession.query.filter_by(token_hash=token_hash).first()
        )
        db.session.commit()
        return None
    return _registered_student_row(student)


def _create_registered_session(student, remember):
    token = secrets.token_urlsafe(32)
    duration = (
        REMEMBERED_SESSION_DURATION_MS if remember else SESSION_DURATION_MS
    )
    db.session.add(
        StudentSession(
            token_hash=hashlib.sha256(token.encode("ascii")).hexdigest(),
            student_id=student.id,
            expires_at=int(time.time() * 1000) + duration,
        )
    )
    db.session.commit()
    return token, duration


def _revoke_registered_session(token):
    if not token or len(token) < 40 or len(token) > 64:
        return
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    session = StudentSession.query.filter_by(token_hash=token_hash).first()
    if session is not None:
        db.session.delete(session)
        db.session.commit()


def current_student():
    token = request.cookies.get(current_app.config["STUDENT_COOKIE_NAME"], "")
    if len(token) < 40 or len(token) > 64:
        return None
    try:
        registered_student = _registered_student_for_session(token)
    except SQLAlchemyError:
        db.session.rollback()
        current_app.logger.warning(
            "SQLAlchemy student-session lookup failed; checking legacy sessions.",
            exc_info=True,
        )
        registered_student = None
    if registered_student is not None:
        return registered_student
    student = find_by_session_token(get_db(), token)
    if student is None:
        return None
    if student["status"].strip().lower() not in ("active", "enrolled"):
        revoke_session(get_db(), token)
        return None
    return student


def student_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        student = current_student()
        if student is None:
            return jsonify(message="Sign in to your student account to continue."), 401
        g.student = student
        return view(*args, **kwargs)

    return wrapped


def authenticate_student(connection, roll_number, password, dummy_hash):
    student = find_by_roll_number(connection, roll_number)
    encoded_hash = student["password_hash"] if student else dummy_hash
    password_matches = check_password_hash(encoded_hash, password)
    if (
        student is None
        or student["status"].strip().lower() not in ("active", "enrolled")
        or not password_matches
    ):
        return None
    return student


def issue_student_session(connection, student_id, remember):
    token = secrets.token_urlsafe(32)
    duration = (
        REMEMBERED_SESSION_DURATION_MS if remember else SESSION_DURATION_MS
    )
    create_session(connection, student_id, token, duration)
    return token, duration


def login_attempts_for(app):
    if "student_login_attempts" not in app.extensions:
        app.extensions["student_login_attempts"] = {
            "records": {},
            "lock": threading.Lock(),
        }
    return app.extensions["student_login_attempts"]


def login_is_limited(app, key):
    store = login_attempts_for(app)
    now = time.time()
    with store["lock"]:
        expired = [
            item_key
            for item_key, record in store["records"].items()
            if record["expires_at"] <= now
        ]
        for item_key in expired:
            del store["records"][item_key]
        record = store["records"].get(key)
        return bool(record and record["count"] >= LOGIN_MAX_ATTEMPTS)


def record_login_failure(app, key):
    store = login_attempts_for(app)
    now = time.time()
    with store["lock"]:
        record = store["records"].get(key)
        if record is None or record["expires_at"] <= now:
            record = {"count": 0, "expires_at": now + LOGIN_WINDOW_SECONDS}
            store["records"][key] = record
        record["count"] += 1


def clear_login_failures(app, key):
    store = login_attempts_for(app)
    with store["lock"]:
        store["records"].pop(key, None)


def remove_existing_session(connection, token):
    if token and 40 <= len(token) <= 64:
        try:
            _revoke_registered_session(token)
        except SQLAlchemyError:
            db.session.rollback()
            current_app.logger.warning(
                "Could not revoke SQLAlchemy student session.",
                exc_info=True,
            )
        revoke_session(connection, token)


def prepare_login():
    remove_expired_sessions(get_db())
