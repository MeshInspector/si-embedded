from http.server import HTTPServer, SimpleHTTPRequestHandler
from functools import partial
import ssl
import argparse

class CORPCOEPHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Embedder-Policy", "credentialless")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")
        super().end_headers()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", default=".", help="Static files directory")
    parser.add_argument("--port", type=int, default=4443)
    parser.add_argument("--certfile", default="smileinspector.local.pem")
    parser.add_argument("--keyfile", default="smileinspector.local-key.pem")
    args = parser.parse_args()

    handler = partial(CORPCOEPHandler, directory=args.directory)

    httpd = HTTPServer(("0.0.0.0", args.port), handler)

    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile=args.certfile, keyfile=args.keyfile)
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)

    print(f"Serving {args.directory} at https://smileinspector.local:{args.port}/")
    httpd.serve_forever()
