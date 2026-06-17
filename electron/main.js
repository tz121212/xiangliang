import { app, BrowserWindow } from 'electron'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const appIcon = path.join(projectRoot, 'buildResources', 'icon.png')

let mainWindow = null
let serverInstance = null

async function startLocalServer() {
  process.env.APP_STORAGE_DIR = path.join(app.getPath('userData'), 'storage')
  process.env.ELECTRON_RUN = 'true'

  const serverModuleUrl = pathToFileURL(path.join(projectRoot, 'server', 'index.js')).href
  const { startServer } = await import(serverModuleUrl)
  serverInstance = await startServer()
}

async function createWindow() {
  await startLocalServer()

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 760,
    icon: appIcon,
    autoHideMenuBar: true,
    backgroundColor: '#f6f2e8',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  await mainWindow.loadURL('http://127.0.0.1:3000')
}

app.whenReady().then(createWindow)

app.on('window-all-closed', async () => {
  if (serverInstance) {
    await new Promise((resolve) => serverInstance.close(resolve))
  }

  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createWindow()
  }
})
