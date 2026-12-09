import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from sqlalchemy.exc import IntegrityError

from backend.app import create_app
from backend.app.extensions import db
from backend.app.models import Branch


BRANCHES = (
    ("CSE", "Computer Science and Engineering", "TECH"),
    ("AIML", "Artificial Intelligence and Machine Learning", "TECH"),
    ("IT", "Information Technology", "TECH"),
    ("DS", "Data Science", "TECH"),
    ("ENTC", "Electronics and Telecommunication Engineering", "TECH"),
    ("EE", "Electrical Engineering", "CORE"),
    ("ME", "Mechanical Engineering", "CORE"),
    ("CE", "Civil Engineering", "CORE"),
)


def main():
    app = create_app()
    database_url = app.config["SQLALCHEMY_DATABASE_URI"]
    if not database_url.startswith("sqlite"):
        raise SystemExit(
            "This helper is for local SQLite setup only. Apply database/schema.sql "
            "and its migrations to MySQL instead."
        )

    with app.app_context():
        db.create_all()
        try:
            for code, name, group_type in BRANCHES:
                branch = Branch.query.filter_by(code=code).first()
                if branch is None:
                    branch = Branch.query.filter_by(name=name).first()
                if branch is None:
                    db.session.add(Branch(code=code, name=name, group_type=group_type))
                elif branch.code != code or branch.name != name:
                    raise SystemExit(
                        "Branch seed conflict for {}. Resolve the existing record before continuing.".format(
                            code
                        )
                    )
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            raise SystemExit(
                "Branch seed conflicts with existing data. No branch changes were committed."
            )
    print("Local EHSA registration database is ready.")
    print("Database: {}".format(database_url))


if __name__ == "__main__":
    main()
