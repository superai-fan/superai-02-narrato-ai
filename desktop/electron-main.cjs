const { app, BrowserWindow, net } = require('electron')
const { createServer } = require('node:http')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

// Use the same loopback origin policy as the Python shell, never a file:// renderer.
const server = createServer(async (req, res) => {
  const resource = req.url.split('?')[0]
  const file = resource === '/' ? '/index.html' : resource
  if (req.method !== 'GET' || !/^\/(index\.html|assets\/[\w.-]+)$/.test(file)) {
    return res.writeHead(404).end()
  }
  try {
    const url = pathToFileURL(path.join(app.getAppPath(), 'dist', file))
    const response = await net.fetch(url.href)
    if (!response.ok) return res.writeHead(404).end()
    res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream')
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(404).end()
  }
})

app.whenReady().then(() => {
  server.listen(0, '127.0.0.1', () => {
    const window = new BrowserWindow({
      width: 1440, height: 900,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', event => event.preventDefault())
    window.loadURL(`http://127.0.0.1:${server.address().port}/`)
  })
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => server.close())
