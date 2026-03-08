from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit
import os

app = Flask(__name__)
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'default-secret-key')

# Initialize SocketIO
socketio = SocketIO(app, cors_allowed_origins="*")

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('connect')
def handle_connect():
    print(f"Client connected: {request.sid}")

@socketio.on('disconnect')
def handle_disconnect():
    print(f"Client disconnected: {request.sid}")
    # Tell all clients to remove this user's marker
    emit('user-disconnected', request.sid, broadcast=True)

@socketio.on('send-location')
def handle_location(data):
    # Safely broadcast location and ID to everyone
    if isinstance(data, dict):
        emit('receive-location', {'id': request.sid, **data}, broadcast=True)

if __name__ == '__main__':
    print("Starting server... Open https://<your-local-ip>:5000 on your phone.")
    socketio.run(app, host='0.0.0.0', port=5000, debug=True, allow_unsafe_werkzeug=True, ssl_context='adhoc')