"""Add fictional sample students for every configured engineering branch."""

import argparse
import sys
from collections import Counter
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from scripts.seed_demo_students import BRANCHES, build_demo_students


def build_branch_sample_students():
    branch_codes = {name: code for code, name in BRANCHES}
    samples = []
    for student in build_demo_students():
        samples.append(
            {
                "student_id": student["student_id"],
                "roll_number": student["roll_number"],
                "full_name": student["full_name"],
                "gender": "",
                "course": "Bachelor of Engineering",
                "branch": branch_codes[student["branch"]],
                "academic_year": student["academic_year"],
                "admission_year": str(student["admission_year"]),
                "current_year": student["current_year"],
                "semester": str(student["semester"]),
                "division": student["division"],
                "date_of_birth": student["date_of_birth"].isoformat(),
                "college_email": student["college_email"],
                "contact_number": student["contact_number"],
                "college_name": (
                    "Govindrao Wanjari College of Engineering and Technology, Nagpur"
                ),
            }
        )

    counts = Counter(sample["branch"] for sample in samples)
    if len(samples) != 240 or any(counts[code] != 30 for code, _name in BRANCHES):
        raise ValueError("The sample generator must produce 30 students per branch.")
    if len({sample["student_id"].casefold() for sample in samples}) != 240:
        raise ValueError("Generated student IDs are not unique.")
    if len({sample["roll_number"].casefold() for sample in samples}) != 240:
        raise ValueError("Generated roll numbers are not unique.")
    if len({sample["college_email"].casefold() for sample in samples}) != 240:
        raise ValueError("Generated college emails are not unique.")
    if len({sample["full_name"].casefold() for sample in samples}) != 240:
        raise ValueError("Generated student names are not unique.")
    return samples


def _is_existing_sample(student, values):
    return (
        student.student_id == values["student_id"]
        and student.roll_number == values["roll_number"]
        and student.full_name == values["full_name"]
        and student.gender is None
        and student.course == values["course"]
        and student.branch.code == values["branch"]
        and student.admission_year == int(values["admission_year"])
        and student.academic_year == values["academic_year"]
        and student.current_year == values["current_year"]
        and student.semester == int(values["semester"])
        and student.division == values["division"]
        and student.date_of_birth.isoformat() == values["date_of_birth"]
        and student.college_email == values["college_email"]
        and student.contact_number == values["contact_number"]
        and student.address == ""
        and student.city == ""
        and student.state == ""
        and student.pin_code == ""
        and student.academic_session == ""
        and student.college_name == values["college_name"]
        and student.profile_photo == "/assets/images/demo-student-avatar.svg"
        and student.account_status == "INACTIVE"
        and student.registration_status == "PENDING"
        and student.rejection_reason is None
        and student.correction_request is None
        and student.user is not None
        and student.user.username == values["roll_number"]
        and student.user.email == values["college_email"]
        and student.user.password_hash is None
        and not student.user.is_active
    )


def apply_branch_sample_students(samples=None, app=None):
    from backend.app import create_app
    from backend.app.extensions import db
    from backend.app.models import AuditLog, Branch, Student, StudentImportBatch, User
    from backend.app.routes.admin_students import (
        _assess_import_rows,
        _new_imported_student,
        _validated_import_values,
    )

    samples = samples if samples is not None else build_branch_sample_students()
    app = app or create_app()
    with app.app_context():
        branches = {branch.code for branch in Branch.query.all()}
        missing_branches = {code for code, _name in BRANCHES} - branches
        if missing_branches:
            raise ValueError(
                "Configured database is missing branches: {}.".format(
                    ", ".join(sorted(missing_branches))
                )
            )

        students = Student.query.all()
        existing_by_student_id = {
            student.student_id.casefold(): student for student in students
        }
        existing_by_roll = {student.roll_number.casefold(): student for student in students}
        existing_by_email = {
            student.college_email.casefold(): student for student in students
        }
        existing_usernames = {
            user.username.casefold()
            for user in User.query.with_entities(User.username).all()
            if user.username
        }
        existing_emails = {
            user.email.casefold()
            for user in User.query.with_entities(User.email).all()
            if user.email
        }

        new_samples = []
        existing_count = 0
        for values in samples:
            matches = {
                id(student): student
                for student in (
                    existing_by_student_id.get(values["student_id"].casefold()),
                    existing_by_roll.get(values["roll_number"].casefold()),
                    existing_by_email.get(values["college_email"].casefold()),
                )
                if student is not None
            }
            if matches:
                if len(matches) != 1 or not _is_existing_sample(
                    next(iter(matches.values())),
                    values,
                ):
                    raise ValueError(
                        "A generated student ID, roll number, or email conflicts "
                        "with an existing record; no students were added."
                    )
                existing_count += 1
                continue
            if (
                values["roll_number"].casefold() in existing_usernames
                or values["college_email"].casefold() in existing_emails
            ):
                raise ValueError(
                    "A generated username or email conflicts with an existing "
                    "account; no students were added."
                )
            new_samples.append(values)

        if not new_samples:
            print("All 240 fictional branch sample students already exist; no changes made.")
            return {code: 0 for code, _name in BRANCHES}

        source_rows = [
            {"sourceRow": index + 2, "values": values}
            for index, values in enumerate(new_samples)
        ]
        assessed = _assess_import_rows(source_rows)
        invalid_rows = [
            row for row in assessed if row["status"] != "valid"
        ]
        if invalid_rows:
            first = invalid_rows[0]
            reason = (
                first["errors"][0]
                if first["errors"]
                else first["duplicateReasons"][0]
            )
            raise ValueError(
                "Generated sample data failed validation: " + reason
            )

        inserted_by_branch = Counter()
        try:
            for row in assessed:
                checked, _normalized = _validated_import_values(row["values"])
                student = _new_imported_student(checked)
                db.session.add(student)
                db.session.flush()
                inserted_by_branch[checked["branch"].code] += 1
                db.session.add(
                    AuditLog(
                        user_id=None,
                        action="student.bulk_imported",
                        entity_type="student",
                        entity_id=str(student.id),
                        details={
                            "source": "fictional-all-branch-sample-seed",
                            "rollNumber": student.roll_number,
                        },
                    )
                )

            db.session.add(
                StudentImportBatch(
                    filename="fictional-all-branch-sample-students.csv",
                    imported_by="EHSA fictional sample data",
                    total_records=len(samples),
                    imported_count=len(new_samples),
                    duplicate_count=existing_count,
                    failed_count=0,
                    error_report=[],
                )
            )
            db.session.commit()
        except Exception:
            db.session.rollback()
            raise

    return {code: inserted_by_branch[code] for code, _name in BRANCHES}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="insert missing records into the configured EHSA database",
    )
    args = parser.parse_args(argv)
    samples = build_branch_sample_students()
    if not args.apply:
        print("Prepared 240 fictional students (30 per branch).")
        for code, _name in BRANCHES:
            count = sum(sample["branch"] == code for sample in samples)
            print("{}: {}".format(code, count))
        print("Run with --apply to insert missing students.")
        return 0

    from sqlalchemy.exc import SQLAlchemyError

    try:
        inserted_by_branch = apply_branch_sample_students(samples)
    except (ValueError, SQLAlchemyError) as error:
        print("Sample student seed failed: {}".format(error), file=sys.stderr)
        return 1

    total_inserted = sum(inserted_by_branch.values())
    for code, _name in BRANCHES:
        print("{}: {} inserted".format(code, inserted_by_branch[code]))
    print("Total newly inserted: {}".format(total_inserted))
    print("Existing matching demo records were left unchanged.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
