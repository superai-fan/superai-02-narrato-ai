import io
import json
from contextlib import redirect_stderr
from pathlib import Path
import socket
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import urlopen

import pywebview_launcher as launcher


class LauncherTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dist = Path(temp.name) / 'dist'
        self.dist.mkdir()
        (self.dist / 'index.html').write_text('studio', encoding='utf8')
        self.args = launcher.parse_args(['--dist-dir', str(self.dist), '--no-webview'])

    def test_defaults_and_targets(self):
        args = launcher.parse_args([])
        self.assertEqual((args.host, args.port, args.no_webview), ('127.0.0.1', 0, False))
        self.assertEqual(args.dist_dir, Path(__file__).resolve().parents[1] / 'dist')
        config = json.loads(Path(__file__).with_name('electron-config.json').read_text(encoding='utf8'))
        self.assertIn('nsis', config['win']['target'])
        self.assertIn('dmg', config['mac']['target'])

    def test_invalid_bind_options(self):
        for flags in [['--host', '0.0.0.0'], ['--port', '-1'], ['--port', '65536']]:
            with self.subTest(flags=flags), redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                launcher.parse_args(flags)

    def test_exact_flags_and_port_boundary(self):
        args = launcher.parse_args(['--host', '::1', '--port', '65535', '--no-webview'])
        self.assertEqual((args.host, args.port, args.no_webview), ('::1', 65535, True))
        for flags in [['--po', '80'], ['--port', 'abc'], ['--no-web'], ['--unknown']]:
            with self.subTest(flags=flags), redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as error:
                launcher.parse_args(flags)
            self.assertEqual(error.exception.code, 2)

    def test_index_resolution(self):
        self.assertEqual(launcher.resolve_dist_dir(self.dist), self.dist.resolve())
        with self.assertRaisesRegex(FileNotFoundError, 'index.html'):
            launcher.resolve_dist_dir(self.dist.parent)
        with patch.object(launcher.sys, 'frozen', True, create=True), \
                patch.object(launcher.sys, '_MEIPASS', str(self.dist.parent), create=True):
            self.assertEqual(launcher.resolve_dist_dir(), self.dist.resolve())

    def test_port_selection_and_static_root(self):
        with launcher.serve_dist(self.args) as first, launcher.serve_dist(self.args) as second:
            port = urlsplit(first).port
            self.assertGreater(port, 0)
            self.assertNotEqual(first, second)
            with urlopen(first, timeout=2) as response:
                self.assertEqual(response.read(), b'studio')
            with self.assertRaises(HTTPError) as error:
                urlopen(first + 'missing', timeout=2)
            self.assertEqual(error.exception.code, 404)
        self.args.port = port
        self.args.host = 'localhost'
        with launcher.serve_dist(self.args) as fixed:
            self.assertEqual(fixed, first)

    def test_busy_explicit_port_fails(self):
        with socket.socket() as listener:
            listener.bind(('127.0.0.1', 0))
            listener.listen()
            self.args.port = listener.getsockname()[1]
            with self.assertRaises(OSError), launcher.serve_dist(self.args):
                self.fail('Port was already bound')


if __name__ == '__main__':
    unittest.main()
