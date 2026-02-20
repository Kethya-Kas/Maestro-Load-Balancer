import os
import time
from flask import Flask, jsonify, request

app = Flask(__name__)

NAME = os.environ.get('NAME', 'backend')
BASE_SLEEP_MS = int(os.environ.get('BASE_SLEEP_MS', 0))

@app.route('/health')
def health():
    return jsonify({
        'status': 'healthy',
        'backend': NAME
    })

@app.route('/')
def index():
    # Simulate processing time
    if BASE_SLEEP_MS > 0:
        time.sleep(BASE_SLEEP_MS / 1000.0)
    
    request_id = request.headers.get('X-Request-Id', 'unknown')
    
    return jsonify({
        'message': f'Response from {NAME}',
        'backend': NAME,
        'request_id': request_id,
        'processing_time_ms': BASE_SLEEP_MS
    })

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=False)