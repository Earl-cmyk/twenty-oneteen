import json
import os
import re
import sqlite3
from pathlib import Path

from flask import Flask, abort, g, jsonify, render_template, request, send_from_directory


ROOT = Path(__file__).resolve().parent
INSTANCE_DIR = ROOT / "instance"
DATABASE = INSTANCE_DIR / "birthday_date.sqlite3"
MEDIA_FOLDERS = {"music": ROOT / "Music", "movies": ROOT / "Movies"}
AUDIO_EXTENSIONS = {".mp3", ".m4a", ".aac", ".ogg", ".wav", ".flac"}
VIDEO_EXTENSIONS = {".mp4", ".m4v", ".webm", ".mov", ".ogv"}

app = Flask(__name__, static_folder=str(ROOT / "public"), static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024


class DatabaseConfigurationError(RuntimeError):
    pass


def initialize_postgres_database(connection):
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS date_users (
            room_code TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('boy', 'girl')),
            nickname TEXT NOT NULL,
            joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (room_code, role)
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS board_events (
            id BIGSERIAL PRIMARY KEY,
            room_code TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('boy', 'girl')),
            event_type TEXT NOT NULL CHECK (event_type IN ('stroke', 'stamp', 'fill', 'clear')),
            payload TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS board_events_room_id ON board_events (room_code, id)"
    )
    connection.commit()


def get_db():
    if "db" not in g:
        database_url = os.environ.get("DATABASE_URL")
        if database_url:
            import psycopg
            from psycopg.rows import dict_row

            g.db = psycopg.connect(database_url, row_factory=dict_row, connect_timeout=5)
            if not app.extensions.get("postgres_schema_initialized"):
                initialize_postgres_database(g.db)
                app.extensions["postgres_schema_initialized"] = True
        elif os.environ.get("VERCEL"):
            raise DatabaseConfigurationError(
                "Connect a PostgreSQL database to Vercel and set DATABASE_URL."
            )
        else:
            connection = sqlite3.connect(DATABASE)
            connection.row_factory = sqlite3.Row
            g.db = connection
    return g.db


@app.teardown_appcontext
def close_db(_error=None):
    connection = g.pop("db", None)
    if connection is not None:
        connection.close()


def initialize_database():
    INSTANCE_DIR.mkdir(exist_ok=True)
    for folder in MEDIA_FOLDERS.values():
        folder.mkdir(exist_ok=True)

    with sqlite3.connect(DATABASE) as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS date_users (
                room_code TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('boy', 'girl')),
                nickname TEXT NOT NULL,
                joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (room_code, role)
            );
            CREATE TABLE IF NOT EXISTS board_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room_code TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('boy', 'girl')),
                event_type TEXT NOT NULL CHECK (event_type IN ('stroke', 'stamp', 'fill', 'clear')),
                payload TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS board_events_room_id
                ON board_events (room_code, id);
            """
        )


def execute_query(query, params=()):
    if os.environ.get("DATABASE_URL"):
        query = query.replace("?", "%s")
    return get_db().execute(query, params)


def valid_room_code(value):
    return isinstance(value, str) and re.fullmatch(r"\d{4}", value) is not None


def natural_filename_key(filename):
    return tuple(
        (0, int(part)) if part.isdigit() else (1, part.casefold())
        for part in re.split(r"(\d+)", filename)
    )


def request_json():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None
    return data


def list_blob_media(kind):
    from vercel.blob import sync as blob

    allowed_extensions = AUDIO_EXTENSIONS if kind == "music" else VIDEO_EXTENSIONS
    files = [
        {"name": item.pathname.rsplit("/", 1)[-1], "url": item.url}
        for item in blob.query_blobs(prefix=f"{kind.title()}/")
        if Path(item.pathname).suffix.lower() in allowed_extensions
    ]
    sort_key = natural_filename_key if kind == "music" else lambda filename: filename.casefold()
    return sorted(files, key=lambda item: sort_key(item["name"]))


@app.errorhandler(DatabaseConfigurationError)
def handle_database_configuration_error(error):
    return jsonify(error=str(error)), 503


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/api/room/<room_code>")
def room_state(room_code):
    if not valid_room_code(room_code):
        return jsonify(error="Use the same 4-digit date code on both signups."), 400
    users = execute_query(
        "SELECT role, nickname FROM date_users WHERE room_code = ? ORDER BY role",
        (room_code,),
    ).fetchall()
    return jsonify(players={row["role"]: row["nickname"] for row in users})


@app.post("/api/signup")
def signup():
    data = request_json()
    if data is None:
        return jsonify(error="Please send the signup details."), 400

    room_code = data.get("roomCode", "")
    role = data.get("role", "")
    nickname = data.get("nickname", "")
    if not valid_room_code(room_code):
        return jsonify(error="Your shared date code must be exactly 4 digits."), 400
    if role not in {"boy", "girl"}:
        return jsonify(error="Choose the Boy or Girl signup."), 400
    if not isinstance(nickname, str) or not nickname.strip() or len(nickname.strip()) > 40:
        return jsonify(error="Enter a nickname between 1 and 40 characters."), 400

    execute_query(
        """
        INSERT INTO date_users (room_code, role, nickname)
        VALUES (?, ?, ?)
        ON CONFLICT (room_code, role)
        DO UPDATE SET nickname = excluded.nickname, joined_at = CURRENT_TIMESTAMP
        """,
        (room_code, role, nickname.strip()),
    )
    get_db().commit()
    return room_state(room_code)


@app.get("/api/board")
def get_board_events():
    room_code = request.args.get("room", "")
    if not valid_room_code(room_code):
        return jsonify(error="A valid 4-digit date code is required."), 400
    try:
        since = max(0, int(request.args.get("since", "0")))
    except ValueError:
        return jsonify(error="The board cursor must be a number."), 400

    rows = execute_query(
        """
        SELECT id, role, event_type, payload
        FROM board_events
        WHERE room_code = ? AND id > ?
        ORDER BY id
        LIMIT 500
        """,
        (room_code, since),
    ).fetchall()
    return jsonify(
        events=[
            {
                "id": row["id"],
                "role": row["role"],
                "type": row["event_type"],
                "payload": json.loads(row["payload"]),
            }
            for row in rows
        ]
    )


@app.post("/api/board")
def add_board_event():
    data = request_json()
    if data is None:
        return jsonify(error="Please send a board action."), 400

    room_code = data.get("roomCode", "")
    role = data.get("role", "")
    event_type = data.get("type", "")
    payload = data.get("payload")
    if not valid_room_code(room_code) or role not in {"boy", "girl"}:
        return jsonify(error="A valid date code and signup role are required."), 400
    if event_type not in {"stroke", "stamp", "fill", "clear"}:
        return jsonify(error="That board action is not supported."), 400
    try:
        serialized = json.dumps(payload, separators=(",", ":"), allow_nan=False)
    except (TypeError, ValueError):
        return jsonify(error="The board action could not be saved."), 400
    if len(serialized) > 16000:
        return jsonify(error="That drawing is too large to sync."), 413

    cursor = execute_query(
        """
        INSERT INTO board_events (room_code, role, event_type, payload)
        VALUES (?, ?, ?, ?)
        RETURNING id
        """,
        (room_code, role, event_type, serialized),
    )
    event_id = cursor.fetchone()["id"]
    get_db().commit()
    return jsonify(id=event_id), 201


@app.get("/api/media/<kind>")
def list_media(kind):
    if kind not in MEDIA_FOLDERS:
        abort(404)
    if (
        os.environ.get("VERCEL")
        and (os.environ.get("BLOB_STORE_ID") or os.environ.get("BLOB_READ_WRITE_TOKEN"))
    ):
        return jsonify(files=list_blob_media(kind))
    allowed_extensions = AUDIO_EXTENSIONS if kind == "music" else VIDEO_EXTENSIONS
    folder = MEDIA_FOLDERS[kind]
    media_files = [
        file for file in folder.iterdir()
        if file.is_file() and file.suffix.lower() in allowed_extensions
    ] if folder.is_dir() else []
    sort_key = natural_filename_key if kind == "music" else lambda filename: filename.casefold()
    tracks = [
        {"name": file.name, "url": f"/media/{kind}/{file.name}"}
        for file in sorted(media_files, key=lambda item: sort_key(item.name))
    ]
    return jsonify(files=tracks)


@app.get("/media/<kind>/<path:filename>")
def media_file(kind, filename):
    if kind not in MEDIA_FOLDERS:
        abort(404)
    allowed_extensions = AUDIO_EXTENSIONS if kind == "music" else VIDEO_EXTENSIONS
    if Path(filename).suffix.lower() not in allowed_extensions:
        abort(404)
    return send_from_directory(MEDIA_FOLDERS[kind], filename)


@app.get("/api/health")
def health():
    return jsonify(status="ok")


if not os.environ.get("VERCEL") and not os.environ.get("DATABASE_URL"):
    initialize_database()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=False)
