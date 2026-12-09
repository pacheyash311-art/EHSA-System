"""Seed 240 fictional GWCET student demo records into a configured MySQL database."""

import argparse
import os
import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

COLLEGE_NAME = "Govindrao Wanjari College of Engineering and Technology, Nagpur"
PROFILE_PHOTO = "/assets/images/demo-student-avatar.svg"

BRANCHES = (
    ("CSE", "Computer Science and Engineering"),
    ("AIML", "Artificial Intelligence and Machine Learning"),
    ("IT", "Information Technology"),
    ("DS", "Data Science"),
    ("ENTC", "Electronics and Telecommunication Engineering"),
    ("EE", "Electrical Engineering"),
    ("ME", "Mechanical Engineering"),
    ("CE", "Civil Engineering"),
)

FIRST_NAMES = (
    "Aarav", "Aditi", "Advait", "Ananya", "Arjun", "Avani", "Dev", "Diya",
    "Ishaan", "Ira", "Kabir", "Kiara", "Mihir", "Myra", "Neel", "Nisha",
    "Om", "Rhea", "Rohan", "Saanvi", "Samar", "Sara", "Shaurya", "Siya",
    "Tanay", "Tara", "Vedant", "Veda", "Yash", "Zoya",
)

SURNAMES = (
    "Ahuja", "Bansal", "Bedi", "Chawla", "Deshmukh", "Dhawan", "Gokhale",
    "Gupta", "Iyer", "Jadhav", "Kapoor", "Kulkarni", "Mahajan", "Malhotra",
    "Menon", "Nair", "Pillai", "Rane", "Rao", "Saxena", "Shah", "Sharma",
    "Shetty", "Sinha", "Solanki", "Thakur", "Verma", "Wagh", "Yadav", "Joshi",
)


def build_demo_students():
    """Return a deterministic set of fictional students, one record per roll number."""
    students = []
    global_index = 0

    for branch_index, (code, branch_name) in enumerate(BRANCHES):
        for number in range(1, 31):
            global_index += 1
            roll_number = "24{}{:03d}".format(code, number)
            surname_index = (number - 1 + branch_index * 4) % len(SURNAMES)
            full_name = "{} {}".format(FIRST_NAMES[number - 1], SURNAMES[surname_index])
            account_status = "INACTIVE" if number in (15, 30) else "ACTIVE"

            students.append(
                {
                    "student_id": "GWCET-2024-{}-{:03d}".format(code, number),
                    "username": roll_number,
                    "full_name": full_name,
                    "roll_number": roll_number,
                    "profile_photo": PROFILE_PHOTO,
                    "branch": branch_name,
                    "admission_year": 2024,
                    "academic_year": "2026-27",
                    "current_year": "Third Year",
                    "semester": 5,
                    "division": "A" if number % 2 else "B",
                    "date_of_birth": date(2004, 1, 1)
                    + timedelta(days=(global_index * 11) % 730),
                    "college_email": "{}@student.demo.gwcet.example".format(
                        roll_number.lower()
                    ),
                    "contact_number": "+91-00000-{:05d}".format(global_index),
                    "college_name": COLLEGE_NAME,
                    "account_status": account_status,
                    "is_active": account_status == "ACTIVE",
                }
            )

    return students


def seed_mysql(database_url, students):
    from sqlalchemy import bindparam, create_engine, text
    from sqlalchemy.exc import SQLAlchemyError

    if not database_url.startswith("mysql+pymysql://"):
        raise ValueError(
            "DATABASE_URL must use mysql+pymysql and point to ehsa_db."
        )

    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        roll_numbers = [student["roll_number"] for student in students]
        student_ids = [student["student_id"] for student in students]
        usernames = [student["username"] for student in students]

        with engine.begin() as connection:
            existing_query = text(
                """
                SELECT s.student_id, s.roll_number, u.username
                FROM students AS s
                LEFT JOIN users AS u ON u.id = s.user_id
                WHERE s.roll_number IN :roll_numbers
                   OR s.student_id IN :student_ids
                """
            ).bindparams(
                bindparam("roll_numbers", expanding=True),
                bindparam("student_ids", expanding=True),
            )
            existing_rows = connection.execute(
                existing_query,
                {"roll_numbers": roll_numbers, "student_ids": student_ids},
            ).mappings()
            existing_by_roll = {row["roll_number"]: row for row in existing_rows}
            existing_by_student_id = {
                row["student_id"]: row for row in existing_by_roll.values()
            }

            user_query = text(
                "SELECT id, username FROM users WHERE username IN :usernames"
            ).bindparams(bindparam("usernames", expanding=True))
            existing_users = {
                row["username"]: row["id"]
                for row in connection.execute(
                    user_query, {"usernames": usernames}
                ).mappings()
            }

            pending_students = []
            for student in students:
                existing = existing_by_roll.get(student["roll_number"])
                id_match = existing_by_student_id.get(student["student_id"])
                if id_match and id_match is not existing:
                    raise ValueError(
                        "Existing student ID conflicts with demo roll number {}."
                        .format(student["roll_number"])
                    )
                if existing:
                    if (
                        existing["student_id"] != student["student_id"]
                        or existing["username"] != student["username"]
                    ):
                        raise ValueError(
                            "Existing record conflicts with demo roll number {}."
                            .format(student["roll_number"])
                        )
                    continue
                if student["username"] in existing_users:
                    raise ValueError(
                        "Demo username {} already belongs to another record."
                        .format(student["username"])
                    )
                pending_students.append(student)

            if not pending_students:
                return 0

            connection.execute(
                text(
                    """
                    INSERT INTO users (username, password_hash, role, is_active)
                    VALUES (:username, NULL, 'STUDENT', :is_active)
                    """
                ),
                [
                    {
                        "username": student["username"],
                        "is_active": student["is_active"],
                    }
                    for student in pending_students
                ],
            )

            user_ids = {
                row["username"]: row["id"]
                for row in connection.execute(
                    user_query, {"usernames": usernames}
                ).mappings()
            }
            student_insert = text(
                """
                INSERT INTO students (
                    user_id, student_id, full_name, roll_number, profile_photo,
                    branch, admission_year, academic_year, current_year, semester,
                    division, date_of_birth, college_email, contact_number,
                    college_name, account_status
                ) VALUES (
                    :user_id, :student_id, :full_name, :roll_number, :profile_photo,
                    :branch, :admission_year, :academic_year, :current_year, :semester,
                    :division, :date_of_birth, :college_email, :contact_number,
                    :college_name, :account_status
                )
                """
            )
            connection.execute(
                student_insert,
                [
                    {
                        **student,
                        "user_id": user_ids[student["username"]],
                    }
                    for student in pending_students
                ],
            )

        return len(pending_students)
    except SQLAlchemyError:
        raise
    finally:
        engine.dispose()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="validate and count generated records without connecting to MySQL",
    )
    args = parser.parse_args(argv)
    students = build_demo_students()
    counts = Counter(student["branch"] for student in students)

    if len(students) != 240:
        parser.error("Expected exactly 240 demo students.")
    if any(counts[branch_name] != 30 for _code, branch_name in BRANCHES):
        parser.error("Expected exactly 30 demo students in every branch.")
    if len({student["roll_number"] for student in students}) != 240:
        parser.error("Generated roll numbers are not unique.")

    if args.dry_run:
        for code, branch_name in BRANCHES:
            branch_records = [
                student for student in students if student["branch"] == branch_name
            ]
            roll_numbers = [
                student["roll_number"] for student in branch_records
            ]
            print("{}: {} ({})".format(code, len(branch_records), roll_numbers[0]))
        print("Total: {}".format(len(students)))
        return 0

    project_root = Path(__file__).resolve().parents[1]
    from dotenv import load_dotenv

    load_dotenv(project_root / ".env")
    database_url = os.getenv("DATABASE_URL", "")
    if not database_url:
        parser.error("DATABASE_URL is missing. Configure it in the project .env file.")

    from sqlalchemy.exc import SQLAlchemyError

    try:
        inserted = seed_mysql(database_url, students)
    except (ValueError, SQLAlchemyError) as error:
        print("Seed failed: {}".format(error), file=sys.stderr)
        return 1

    print("Seed complete: {} new student records inserted.".format(inserted))
    print("Existing matching demo records were left unchanged.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
