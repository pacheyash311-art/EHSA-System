"""Add 30 fictional, inactive ENTC students to the configured EHSA database."""

import argparse
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from scripts.seed_demo_students import BRANCHES, build_demo_students


def build_entc_sample_students():
    branch_name = next(name for code, name in BRANCHES if code == "ENTC")
    samples = []
    for student in build_demo_students():
        if student["branch"] != branch_name:
            continue
        samples.append(
            {
                "student_id": student["student_id"],
                "roll_number": student["roll_number"],
                "full_name": student["full_name"],
                "gender": "",
                "course": "Bachelor of Engineering",
                "branch": "ENTC",
                "academic_year": student["academic_year"],
                "admission_year": str(student["admission_year"]),
                "current_year": student["current_year"],
                "semester": str(student["semester"]),
                "division": student["division"],
                "date_of_birth": student["date_of_birth"].isoformat(),
                "college_email": student["college_email"],
                "contact_number": student["contact_number"],
                "college_name": "Govindrao Wanjari College of Engineering and Technology, Nagpur",
            }
        )
    if len(samples) != 30:
        raise ValueError("The ENTC sample generator must produce exactly 30 students.")
    return samples


def _is_existing_sample(student, values):
    return (
        student.student_id == values["student_id"]
        and student.roll_number == values["roll_number"]
        and student.full_name == values["full_name"]
        and student.branch.code == "ENTC"
        and student.semester == int(values["semester"])
        and student.division == values["division"]
        and student.date_of_birth.isoformat() == values["date_of_birth"]
        and student.college_email == values["college_email"]
        and student.user.username == values["roll_number"]
        and student.user.email == values["college_email"]
        and student.user.password_hash is None
        and not student.user.is_active
        and student.account_status == "INACTIVE"
        and student.registration_status == "PENDING"
    )


def apply_entc_sample_students(samples, app=None):
    from sqlalchemy import or_

    from backend.app import create_app
    from backend.app.extensions import db
    from backend.app.models import AuditLog, Student, StudentImportBatch
    from backend.app.routes.admin_students import (
        _assess_import_rows,
        _new_imported_student,
        _validated_import_values,
    )

    app = app or create_app()
    with app.app_context():
        source_rows = [
            {"sourceRow": index + 2, "values": values}
            for index, values in enumerate(samples)
        ]
        assessed = _assess_import_rows(source_rows)
        invalid_rows = [row for row in assessed if row["status"] == "invalid"]
        if invalid_rows:
            first_error = invalid_rows[0]["errors"][0]
            raise ValueError(
                "Generated ENTC sample data failed validation: " + first_error
            )

        pending = []
        existing_count = 0
        for row in assessed:
            if row["status"] != "duplicate":
                pending.append(row)
                continue
            values = row["values"]
            matching_students = Student.query.filter(
                or_(
                    Student.student_id == values["student_id"],
                    Student.roll_number == values["roll_number"],
                    Student.college_email == values["college_email"],
                )
            ).all()
            if len(matching_students) != 1 or not _is_existing_sample(
                matching_students[0], values
            ):
                raise ValueError(
                    "An ENTC sample identifier conflicts with another student; "
                    "no sample records were added."
                )
            existing_count += 1

        if not pending:
            print("All 30 fictional ENTC sample students already exist; no changes made.")
            return 0

        imported = 0
        try:
            for row in pending:
                checked, _normalized = _validated_import_values(row["values"])
                student = _new_imported_student(checked)
                db.session.add(student)
                db.session.flush()
                db.session.add(
                    AuditLog(
                        user_id=None,
                        action="students.bulk_imported",
                        entity_type="student",
                        entity_id=str(student.id),
                        details={
                            "source": "fictional-entc-sample-seed",
                            "rollNumber": student.roll_number,
                        },
                    )
                )
                imported += 1

            db.session.add(
                StudentImportBatch(
                    filename="fictional-entc-sample-students.csv",
                    imported_by="EHSA fictional sample data",
                    total_records=len(samples),
                    imported_count=imported,
                    duplicate_count=existing_count,
                    failed_count=0,
                    error_report=[],
                )
            )
            db.session.commit()
        except Exception:
            db.session.rollback()
            raise

    return imported


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="add the sample students to the configured database",
    )
    args = parser.parse_args(argv)
    samples = build_entc_sample_students()
    if not args.apply:
        print(
            "Prepared 30 fictional ENTC students. Use --apply to add them "
            "to the configured database."
        )
        return
    imported = apply_entc_sample_students(samples)
    if imported:
        print(
            "Added {} fictional ENTC students as pending, inactive, "
            "password-less records.".format(imported)
        )


if __name__ == "__main__":
    main()
