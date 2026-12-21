"""Entry point: python -m chablais [--dev] [--port 8080] [--host 0.0.0.0]"""
import argparse
import logging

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
    web.run_app(create_app(args.dev, args.port), host=args.host, port=args.port, print=None)


if __name__ == "__main__":
    main()
