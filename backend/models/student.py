import hashlib
import time


def find_by_roll_number(connection, roll_number):
    return connection.execute(
        """
        SELECT student_id, roll_number, password_hash, full_name, email,
               branch, class_year, division, semester, academic_year,
               college_name, photo_path, status
        FROM students
        WHERE roll_number = ?
        """,
        (roll_number,),
    ).fetchone()


def create_session(connection, student_id, token, lifetime_ms):
    now = int(time.time() * 1000)
    connection.execute(
        """
        INSERT INTO student_sessions (token_hash, student_id, expires_at, created_at)
        VALUES (?, ?, ?, datetime('now'))
        """,
        (hashlib.sha256(token.encode("ascii")).hexdigest(), student_id, now + lifetime_ms),
    )
    connection.commit()


def find_by_session_token(connection, token):
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    student = connection.execute(
        """
        SELECT students.student_id, students.roll_number, students.full_name,
               students.email, students.branch, students.class_year,
               students.division, students.semester, students.academic_year,
               students.college_name, students.photo_path, students.status,
               student_sessions.token_hash
        FROM student_sessions
        JOIN students ON students.student_id = student_sessions.student_id
        WHERE student_sessions.token_hash = ?
          AND student_sessions.expires_at > ?
        """,
        (token_hash, int(time.time() * 1000)),
    ).fetchone()
    return student


def revoke_session(connection, token):
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    connection.execute("DELETE FROM student_sessions WHERE token_hash = ?", (token_hash,))
    connection.commit()


def remove_expired_sessions(connection):
    connection.execute(
        "DELETE FROM student_sessions WHERE expires_at <= ?",
        (int(time.time() * 1000),),
    )
    connection.commit()
