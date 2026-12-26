"""Serve the built studio on loopback, with an optional pywebview window."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sys
from threading import Event, Thread

TITLE = 'SuperAI FilmNarrator Studio'


def default_dist_dir():
    if getattr(sys, 'frozen', False):
        return Path(sys._MEIPASS) / 'dist'
    return Path(__file__).resolve().parents[1] / 'dist'


def resolve_dist_dir(directory=None):
    root = Path(directory or default_dist_dir()).expanduser().resolve()
    index = root / 'index.html'
    if not index.is_file() or not index.resolve().is_relative_to(root):
        raise FileNotFoundError(f'Missing {index}. Run npm run build or set --dist-dir.')
    return root


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=TITLE, allow_abbrev=False)
    parser.add_argument('--host', choices=('localhost', '127.0.0.1', '::1'), default='127.0.0.1')
    parser.add_argument('--port', type=int, default=0, help='HTTP port; 0 selects a free port')
    parser.add_argument('--dist-dir', type=Path, default=default_dist_dir())
    parser.add_argument('--no-webview', action='store_true', help='Serve only, even with pywebview installed')
    args = parser.parse_args(argv)
    if not 0 <= args.port <= 65535:
        parser.error('--port must be between 0 and 65535')
    return args


class StaticHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        path = Path(self.translate_path(self.path))
        if path == Path(self.directory):
            path = path / 'index.html'
        if not path.is_file() or not path.resolve().is_relative_to(self.directory):
            self.send_error(404)
            return None
        return super().send_head()

    def log_message(self, *args):
        # Avoid writing URL parameters or local filenames to logs.
        pass


class IPv6Server(ThreadingHTTPServer):
    address_family = socket.AF_INET6


@contextmanager
def serve_dist(args):
    root = resolve_dist_dir(args.dist_dir)
    handler = partial(StaticHandler, directory=str(root))
    server_type = IPv6Server if args.host == '::1' else ThreadingHTTPServer
    host = '127.0.0.1' if args.host == 'localhost' else args.host
    # Keep the socket bound from selection to shutdown; never probe and rebind.
    with server_type((host, args.port), handler) as server:
        thread = Thread(target=server.serve_forever, kwargs={'poll_interval': 0.1}, daemon=True)
        thread.start()
        try:
            address = '[::1]' if host == '::1' else host
            yield f'http://{address}:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def main(argv=None):
    args = parse_args(argv)
    try:
        with serve_dist(args) as url:
            if not args.no_webview:
                try:
                    import webview
                except ImportError:
                    print('pywebview unavailable; using HTTP only.', file=sys.stderr)
                else:
                    webview.create_window(TITLE, url, width=1440, height=900, min_size=(900, 600))
                    webview.start()
                    return 0
            print(f'Open {url} (Ctrl+C to stop)', flush=True)
            Event().wait()
    except KeyboardInterrupt:
        return 0
    except OSError as exc:
        print(f'Cannot start studio: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
