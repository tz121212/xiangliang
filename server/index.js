import express from 'express'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const app = express()
const port = 3000

const storageDir = process.env.APP_STORAGE_DIR || path.join(__dirname, 'storage')
const imagesDir = path.join(storageDir, 'images')
const historyFile = path.join(storageDir, 'history.json')
const distDir = path.join(projectRoot, 'dist')

const gptGenerateEndpoint = 'https://api.vectorengine.ai/v1/images/generations'
const gptEditEndpoint = 'https://api.vectorengine.ai/v1/images/edits'
const maxGptEditImages = 16
const maxGptImageBytes = 50 * 1024 * 1024
const maxBananaEditImages = 5

app.use(express.json({ limit: '50mb' }))
app.use('/saved', express.static(imagesDir))
app.use(express.static(distDir))

async function ensureStorage() {
  await fs.mkdir(imagesDir, { recursive: true })

  try {
    await fs.access(historyFile)
  } catch {
    await fs.writeFile(historyFile, '[]', 'utf8')
  }
}

async function readHistory() {
  await ensureStorage()
  const content = await fs.readFile(historyFile, 'utf8')
  return JSON.parse(content)
}

async function writeHistory(items) {
  await fs.writeFile(historyFile, JSON.stringify(items, null, 2), 'utf8')
}

function sanitizeSegment(value) {
  return String(value || 'item').replace(/[^a-zA-Z0-9._-]/g, '-')
}

function extensionFromMimeType(mimeType) {
  if (mimeType === 'image/png') return 'png'
  if (mimeType === 'image/webp') return 'webp'
  if (mimeType === 'image/jpeg') return 'jpg'
  return 'bin'
}

function extensionFromFormat(format) {
  if (format === 'png') return 'png'
  if (format === 'webp') return 'webp'
  return 'jpg'
}

function resolveCreatedId(data) {
  return String(
    data?.createdId ||
      data?.created_id ||
      data?.created ||
      data?.responseId ||
      data?.response_id ||
      data?.id ||
      Date.now()
  )
}

function extractGptImages(data) {
  return (data?.data || [])
    .map((item, index) => ({
      index,
      url: item?.url || '',
      b64: item?.b64_json || '',
      mimeType: item?.mime_type || ''
    }))
    .filter((item) => item.url || item.b64)
}

function extractBananaImages(data) {
  const images = []
  const candidates = data?.candidates || []

  candidates.forEach((candidate, candidateIndex) => {
    const parts = candidate?.content?.parts || []

    parts.forEach((part, partIndex) => {
      const inlineData = part?.inlineData || part?.inline_data
      const mimeType = inlineData?.mimeType || inlineData?.mime_type || ''
      const encoded = inlineData?.data || ''

      if (encoded) {
        images.push({
          index: `${candidateIndex}-${partIndex}`,
          b64: encoded,
          mimeType
        })
      }
    })
  })

  return images
}

async function saveBuffer(buffer, fileName) {
  await ensureStorage()
  const fullPath = path.join(imagesDir, fileName)
  await fs.writeFile(fullPath, buffer)
  return `/saved/${fileName}`
}

async function saveRemoteImage(url, fileNameBase, formatHint) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`下载返回图片失败，状态码 ${response.status}`)
  }

  const contentType = response.headers.get('content-type') || ''
  const extension = contentType.startsWith('image/')
    ? extensionFromMimeType(contentType)
    : extensionFromFormat(formatHint)
  const fileName = `${fileNameBase}.${extension}`
  const buffer = Buffer.from(await response.arrayBuffer())
  const savedUrl = await saveBuffer(buffer, fileName)

  return {
    fileName,
    mimeType: contentType || `image/${extension}`,
    savedUrl,
    sourceUrl: url
  }
}

async function saveBase64Image(encoded, mimeType, fileNameBase, formatHint) {
  const extension = mimeType ? extensionFromMimeType(mimeType) : extensionFromFormat(formatHint)
  const fileName = `${fileNameBase}.${extension}`
  const buffer = Buffer.from(encoded, 'base64')
  const savedUrl = await saveBuffer(buffer, fileName)

  return {
    fileName,
    mimeType: mimeType || `image/${extension}`,
    savedUrl,
    sourceUrl: null
  }
}

async function saveImagesFromResponse({ provider, model, format, createdId, upstreamData }) {
  const rawImages =
    provider === 'gpt' ? extractGptImages(upstreamData) : extractBananaImages(upstreamData)

  const savedImages = []

  for (let index = 0; index < rawImages.length; index += 1) {
    const image = rawImages[index]
    const fileNameBase = [
      sanitizeSegment(provider),
      sanitizeSegment(model),
      sanitizeSegment(createdId),
      index + 1
    ].join('_')

    if (image.url) {
      savedImages.push(await saveRemoteImage(image.url, fileNameBase, format))
      continue
    }

    if (image.b64) {
      savedImages.push(await saveBase64Image(image.b64, image.mimeType, fileNameBase, format))
    }
  }

  return savedImages
}

function buildGptGeneratePayload({ model, prompt, size, quality, format, response_format }) {
  const payload = {
    model,
    prompt,
    n: 1,
    size,
    quality,
    format
  }

  if (model !== 'gpt-image-1' && response_format) {
    payload.response_format = response_format
  }

  return payload
}

function buildBananaPayload({ prompt, bananaEditImages, bananaAspectRatio, bananaImageSize }) {
  const parts = [{ text: prompt }]

  bananaEditImages.forEach((item) => {
    parts.push({
      inline_data: {
        mime_type: item.type || 'image/jpeg',
        data: item.data
      }
    })
  })

  return {
    contents: [
      {
        role: 'user',
        parts
      }
    ],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: {
        aspectRatio: bananaAspectRatio || '9:16',
        imageSize: bananaImageSize || '1K'
      }
    }
  }
}

function buildGptEditFormData({
  model,
  prompt,
  quality,
  size,
  background,
  moderation,
  response_format,
  gptEditImages,
  gptMaskImage
}) {
  const formData = new FormData()

  gptEditImages.forEach((item) => {
    const buffer = Buffer.from(item.data, 'base64')
    const blob = new Blob([buffer], { type: item.type || 'image/png' })
    formData.append('image', blob, item.name || 'image.png')
  })

  if (gptMaskImage?.data) {
    const buffer = Buffer.from(gptMaskImage.data, 'base64')
    const blob = new Blob([buffer], { type: gptMaskImage.type || 'image/png' })
    formData.append('mask', blob, gptMaskImage.name || 'mask.png')
  }

  formData.append('prompt', prompt)
  formData.append('model', model)
  formData.append('n', '1')

  if (quality) formData.append('quality', quality)
  if (size) formData.append('size', size)
  if (model === 'gpt-image-1' && background) formData.append('background', background)
  if (moderation) formData.append('moderation', moderation)
  if (model !== 'gpt-image-1' && response_format) formData.append('response_format', response_format)

  return formData
}

function buildUpstreamRequest(options) {
  const {
    apiKey,
    bananaQueryKey,
    provider,
    model,
    mode,
    prompt,
    size,
    quality,
    format,
    response_format,
    moderation,
    background,
    bananaAspectRatio,
    bananaImageSize,
    bananaEditImages,
    gptEditImages,
    gptMaskImage
  } = options

  if (provider === 'gpt' && mode === 'generate') {
    const payload = buildGptGeneratePayload({
      model,
      prompt,
      size,
      quality,
      format,
      response_format
    })

    return {
      url: gptGenerateEndpoint,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      payloadForLog: payload
    }
  }

  if (provider === 'gpt' && mode === 'edit') {
    return {
      url: gptEditEndpoint,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: buildGptEditFormData({
        model,
        prompt,
        quality,
        size,
        background,
        moderation,
        response_format,
        gptEditImages,
        gptMaskImage
      }),
      payloadForLog: {
        image: gptEditImages.map((item) => item.name),
        prompt,
        mask: gptMaskImage?.name || '',
        model,
        n: 1,
        quality,
        size,
        moderation,
      }
    }
  }

  const queryKey = bananaQueryKey || apiKey
  const url = new URL(`https://api.vectorengine.ai/v1beta/models/${model}:generateContent`)

  if (queryKey) {
    url.searchParams.set('key', queryKey)
  }

  const payload = buildBananaPayload({
    prompt,
    bananaEditImages,
    bananaAspectRatio,
    bananaImageSize
  })

  return {
    url: url.toString(),
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    payloadForLog: payload
  }
}

async function callUpstream(requestOptions) {
  const { url, headers, body, payloadForLog } = buildUpstreamRequest(requestOptions)

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body
  })

  const text = await response.text()
  let data

  try {
    data = JSON.parse(text)
  } catch {
    data = { raw: text }
  }

  return { response, data, url, payload: payloadForLog }
}

async function appendHistory(entry) {
  const items = await readHistory()
  items.unshift(entry)
  await writeHistory(items.slice(0, 50))
}

function getBase64ByteLength(encoded) {
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  return Math.floor((encoded.length * 3) / 4) - padding
}

async function handleGenerate(req, res) {
  const {
    apiKey,
    bananaQueryKey = '',
    provider = 'gpt',
    model,
    mode = 'generate',
    prompt,
    size = 'auto',
    quality = 'low',
    format = 'jpeg',
    response_format = 'url',
    moderation = 'low',
    background = 'transparent',
    bananaAspectRatio = '9:16',
    bananaImageSize = '1K',
    bananaEditImages = [],
    gptEditImages = [],
    gptMaskImage = null
  } = req.body || {}

  if (!apiKey) {
    return res.status(400).json({ error: '缺少 apiKey。' })
  }

  if (!prompt) {
    return res.status(400).json({ error: '缺少 prompt。' })
  }

  if (!['gpt', 'banana'].includes(provider)) {
    return res.status(400).json({ error: 'provider 仅支持 gpt 或 banana。' })
  }

  if (provider === 'banana' && mode === 'edit') {
    if (!bananaEditImages.length) {
      return res.status(400).json({ error: 'Banana 图片编辑模式缺少参考图片。' })
    }

    if (bananaEditImages.length > maxBananaEditImages) {
      return res.status(400).json({ error: `Banana 图片编辑模式最多只能上传 ${maxBananaEditImages} 张参考图。` })
    }
  }

  if (provider === 'gpt' && mode === 'edit') {
    if (!gptEditImages.length) {
      return res.status(400).json({ error: 'GPT 图片编辑模式至少需要一张 image。' })
    }

    if (gptEditImages.length > maxGptEditImages) {
      return res.status(400).json({ error: `GPT 图片编辑模式最多只能上传 ${maxGptEditImages} 张参考图。` })
    }

    const oversize = gptEditImages.find((item) => getBase64ByteLength(item.data || '') > maxGptImageBytes)
    if (oversize) {
      return res.status(400).json({ error: `GPT 图片编辑模式单张图片不能超过 50MB：${oversize.name}` })
    }
  }

  try {
    const { response, data, url, payload } = await callUpstream({
      apiKey,
      bananaQueryKey,
      provider,
      model,
      mode,
      prompt,
      size,
      quality,
      format,
      response_format,
      moderation,
      background,
      bananaAspectRatio,
      bananaImageSize,
      bananaEditImages,
      gptEditImages,
      gptMaskImage
    })

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || data?.message || '上游接口调用失败。',
        details: data,
        upstreamUrl: url
      })
    }

    const createdId = resolveCreatedId(data)
    const savedImages = await saveImagesFromResponse({
      provider,
      model,
      format,
      createdId,
      upstreamData: data
    })

    if (!savedImages.length) {
      return res.status(502).json({
        error: '上游已返回成功，但没有解析出可保存的图片。',
        upstreamUrl: url,
        upstream: data
      })
    }

    const historyEntry = {
      id: `${sanitizeSegment(provider)}-${sanitizeSegment(model)}-${sanitizeSegment(createdId)}`,
      createdId,
      provider,
      model,
      mode,
      prompt,
      savedAt: new Date().toISOString(),
      upstreamUrl: url,
      requestBody: payload,
      images: savedImages
    }

    await appendHistory(historyEntry)

    return res.json({
      ok: true,
      createdId,
      provider,
      model,
      mode,
      savedImages,
      historyEntry
    })
  } catch (error) {
    return res.status(500).json({
      error: '服务端请求失败，请检查网络、模型或 API 配置。',
      details: error.message
    })
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/images/history', async (_req, res) => {
  try {
    const items = await readHistory()
    res.json({ items })
  } catch (error) {
    res.status(500).json({
      error: '读取历史记录失败。',
      details: error.message
    })
  }
})

app.get('/', async (_req, res, next) => {
  try {
    await fs.access(path.join(distDir, 'index.html'))
    res.sendFile(path.join(distDir, 'index.html'))
  } catch {
    next()
  }
})

app.post('/api/images/generate', handleGenerate)
app.post('/api/images/generations', handleGenerate)

export async function startServer() {
  await ensureStorage()

  return app.listen(port, '127.0.0.1', () => {
    console.log(`Server listening on http://127.0.0.1:${port}`)
  })
}

if (process.env.ELECTRON_RUN !== 'true') {
  await ensureStorage()

  app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`)
  })
}
