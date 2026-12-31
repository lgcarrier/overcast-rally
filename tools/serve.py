"""Run from the project root with python3 tools/serve.py."""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class StageServer(ThreadingHTTPServer):
    # The default backlog on older Python versions can drop parallel module
    # and texture requests on a cold browser load.
    request_queue_size = 128


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8777
    with StageServer(("127.0.0.1", port), SimpleHTTPRequestHandler) as server:
        print(f"Overcast Rally at http://127.0.0.1:{port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
