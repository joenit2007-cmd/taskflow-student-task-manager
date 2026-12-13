
import os
import sqlite3
from functools import wraps

from flask import (
    Flask, render_template, request, jsonify,
    redirect, url_for, session, flash
)
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)

app.secret_key = os.environ.get(
    "SECRET_KEY",
    "taskflow-development-secret-change-before-deployment"
)

DATABASE = "taskflow.db"


# Database connection
def get_db_connection():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


# Initialize database and safely migrate existing tasks
def initialize_database():
    conn = get_db_connection()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            date TEXT NOT NULL,
            priority TEXT NOT NULL,
            completed INTEGER DEFAULT 0
        )
    """)

    columns = [
        row["name"]
        for row in conn.execute("PRAGMA table_info(tasks)").fetchall()
    ]

    if "user_id" not in columns:
        conn.execute("""
            ALTER TABLE tasks
            ADD COLUMN user_id INTEGER REFERENCES users(id)
        """)

    conn.commit()
    conn.close()


# Protect routes that require login
def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            if request.path.startswith("/api/"):
                return jsonify({"error": "Please log in"}), 401
            return redirect(url_for("login"))

        return function(*args, **kwargs)

    return wrapper


# Registration page
@app.route("/register", methods=["GET", "POST"])
def register():
    if "user_id" in session:
        return redirect(url_for("home"))

    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")

        if len(username) < 3:
            flash("Username must contain at least 3 characters.")
            return render_template("register.html")

        if len(password) < 8:
            flash("Password must contain at least 8 characters.")
            return render_template("register.html")

        hashed_password = generate_password_hash(password)

        conn = get_db_connection()

        try:
            cursor = conn.execute(
                "INSERT INTO users (username, password) VALUES (?, ?)",
                (username, hashed_password)
            )

            new_user_id = cursor.lastrowid

            # Assign older unowned tasks to the first registered account
            conn.execute(
                "UPDATE tasks SET user_id = ? WHERE user_id IS NULL",
                (new_user_id,)
            )

            conn.commit()

            session["user_id"] = new_user_id
            session["username"] = username

            return redirect(url_for("home"))

        except sqlite3.IntegrityError:
            flash("That username is already taken.")

        finally:
            conn.close()

    return render_template("register.html")


# Login page
@app.route("/login", methods=["GET", "POST"])
def login():
    if "user_id" in session:
        return redirect(url_for("home"))

    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")

        conn = get_db_connection()

        user = conn.execute(
            "SELECT * FROM users WHERE username = ?",
            (username,)
        ).fetchone()

        conn.close()

        if user and check_password_hash(user["password"], password):
            session.clear()
            session["user_id"] = user["id"]
            session["username"] = user["username"]

            return redirect(url_for("home"))

        flash("Invalid username or password.")

    return render_template("login.html")


# Logout
@app.route("/logout")
@login_required
def logout():
    session.clear()
    return redirect(url_for("login"))


# Dashboard
@app.route("/")
@login_required
def home():
    return render_template("index.html")


# Get logged-in user's tasks
@app.route("/api/tasks", methods=["GET"])
@login_required
def get_tasks():
    conn = get_db_connection()

    tasks = conn.execute(
        "SELECT * FROM tasks WHERE user_id = ? ORDER BY id DESC",
        (session["user_id"],)
    ).fetchall()

    conn.close()

    return jsonify([dict(task) for task in tasks])


# Add a task
@app.route("/api/tasks", methods=["POST"])
@login_required
def add_task():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Invalid request"}), 400

    name = data.get("name", "").strip()
    date = data.get("date", "").strip()
    priority = data.get("priority", "")

    if not name or not date:
        return jsonify({"error": "Task name and date are required"}), 400

    if priority not in ["Low", "Medium", "High"]:
        return jsonify({"error": "Invalid priority"}), 400

    conn = get_db_connection()

    cursor = conn.execute(
        """INSERT INTO tasks (name, date, priority, user_id)
           VALUES (?, ?, ?, ?)""",
        (name, date, priority, session["user_id"])
    )

    conn.commit()
    task_id = cursor.lastrowid
    conn.close()

    return jsonify({
        "message": "Task added successfully",
        "id": task_id
    }), 201


# Update task completion
@app.route("/api/tasks/<int:task_id>", methods=["PATCH"])
@login_required
def update_task(task_id):
    data = request.get_json()

    if not data or not isinstance(data.get("completed"), bool):
        return jsonify({"error": "Invalid completion status"}), 400

    conn = get_db_connection()

    cursor = conn.execute(
        """UPDATE tasks SET completed = ?
           WHERE id = ? AND user_id = ?""",
        (int(data["completed"]), task_id, session["user_id"])
    )

    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        return jsonify({"error": "Task not found"}), 404

    return jsonify({"message": "Task updated successfully"})


# Delete a task
@app.route("/api/tasks/<int:task_id>", methods=["DELETE"])
@login_required
def delete_task(task_id):
    conn = get_db_connection()

    cursor = conn.execute(
        "DELETE FROM tasks WHERE id = ? AND user_id = ?",
        (task_id, session["user_id"])
    )

    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        return jsonify({"error": "Task not found"}), 404

    return jsonify({"message": "Task deleted successfully"})


if __name__ == "__main__":
    initialize_database()
    app.run(debug=True)
