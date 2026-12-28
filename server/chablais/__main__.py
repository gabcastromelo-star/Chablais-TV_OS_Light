"""Entry point: python -m chablais [--dev] [--port 8080] [--host 0.0.0.0]"""
import argparse
import logging
import os
import socket

from aiohttp import web

from .app import create_app


def main():
    ap = argparse.ArgumentParser(prog="chablais", description="Serveur Chablais OS")
    ap.add_argument("--dev", action="store_true", help="mode développement (système simulé)")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8080)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("aiohttp.access").setLevel(logging.WARNING)
    print(f"Chablais OS — interface : http://localhost:{args.port}/  télécommande : /remote"
          + ("  [mode dev]" if args.dev else ""))
    # port déjà ouvert par systemd (chablais-server.socket) : on le reprend
    if os.environ.get("LISTEN_PID") == str(os.getpid()) and os.environ.get("LISTEN_FDS") == "1":
        web.run_app(create_app(args.dev, args.port), sock=socket.socket(fileno=3), print=None, shutdown_timeout=0.5)
    else:
        web.run_app(create_app(args.dev, args.port), host=args.host, port=args.port, print=None, shutdown_timeout=0.5)


if __name__ == "__main__":
    main()
