import { createBridge } from './server.js'

const server = createBridge()
server.listen(8787, '127.0.0.1', () => console.log('Bridge listening on http://127.0.0.1:8787'))
process.once('SIGINT', server.shutdown)
process.once('SIGTERM', server.shutdown)
