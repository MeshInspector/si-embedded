"""Static server for the demo, sending the COOP/COEP headers the patient viewer needs.

`http://localhost` is a secure context, so cross-origin isolation works without TLS; on any other
host pass --certfile/--keyfile.
"""

import argparse
import ssl
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler


class CrossOriginIsolatedHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Must be real response headers: <meta http-equiv> does not work for these.
        self.send_header("Cross-Origin-Embedder-Policy", "credentialless")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        super().end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--certfile")
    parser.add_argument("--keyfile")
    args = parser.parse_args()

    httpd = HTTPServer(("0.0.0.0", args.port), partial(CrossOriginIsolatedHandler, directory="."))

    scheme = "http"
    if args.certfile:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(certfile=args.certfile, keyfile=args.keyfile)
        httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
        scheme = "https"

    print(f"Serving on {scheme}://localhost:{args.port}/")
    httpd.serve_forever()
