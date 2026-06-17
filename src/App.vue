<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

const providerOptions = [
  { label: 'GPT', value: 'gpt' },
  { label: 'Banana', value: 'banana' }
]

const modeOptions = [
  { label: '文生图', value: 'generate' },
  { label: '图片编辑', value: 'edit' }
]

const modelMap = {
  generate: {
    gpt: [
      { label: 'gpt-image-1', value: 'gpt-image-1' },
      { label: 'gpt-image-2', value: 'gpt-image-2' },
      { label: 'gpt-image-2-all', value: 'gpt-image-2-all' }
    ],
    banana: [
      { label: 'gemini-3-pro-image', value: 'gemini-3-pro-image' },
      { label: 'gemini-3.1-flash-image', value: 'gemini-3.1-flash-image' },
      { label: 'gemini-3.1-flash-image-preview', value: 'gemini-3.1-flash-image-preview' },
      { label: 'gemini-3-pro-image-preview', value: 'gemini-3-pro-image-preview' }
    ]
  },
  edit: {
    gpt: [
      { label: 'gpt-image-1', value: 'gpt-image-1' },
      { label: 'gpt-image-2', value: 'gpt-image-2' }
    ],
    banana: [
      { label: 'gemini-3-pro-image', value: 'gemini-3-pro-image' },
      { label: 'gemini-3.1-flash-image', value: 'gemini-3.1-flash-image' },
      { label: 'gemini-3.1-flash-image-preview', value: 'gemini-3.1-flash-image-preview' },
      { label: 'gemini-3-pro-image-preview', value: 'gemini-3-pro-image-preview' }
    ]
  }
}

const gptSizeOptions = [
  'auto',
  '1024x1024',
  '1536x1024',
  '1024x1536',
  '2048x2048',
  '2048x1152',
  '3840x2160',
  '2160x3840'
]

const bananaImageSizeOptions = ['0.5K', '1K', '2K', '4K']
const maxGptEditImages = 16
const maxGptImageBytes = 50 * 1024 * 1024
const maxBananaEditImages = 5

const form = reactive({
  apiKey: '',
  bananaQueryKey: '',
  provider: 'gpt',
  model: 'gpt-image-2',
  mode: 'generate',
  prompt:
    'A childrens book drawing of a veterinarian using a stethoscope to listen to the heartbeat of a baby otter.',
  size: 'auto',
  quality: 'low',
  format: 'jpeg',
  responseFormat: 'url',
  moderation: 'low',
  background: 'transparent',
  bananaAspectRatio: '9:16',
  bananaImageSize: '1K'
})

const loading = ref(false)
const errorMessage = ref('')
const savedImages = ref([])
const currentCreatedId = ref('')
const historyItems = ref([])
const gptEditImages = ref([])
const gptMaskFile = ref(null)
const gptMaskPreviewUrl = ref('')
const bananaEditImages = ref([])

const availableModels = computed(() => modelMap[form.mode][form.provider])
const isGenerateMode = computed(() => form.mode === 'generate')
const isEditMode = computed(() => form.mode === 'edit')
const isGptProvider = computed(() => form.provider === 'gpt')
const isBananaProvider = computed(() => form.provider === 'banana')
const supportsGptBackground = computed(
  () => isGptProvider.value && form.model === 'gpt-image-1'
)
const supportsGptResponseFormat = computed(
  () => isGptProvider.value && form.model !== 'gpt-image-1'
)

const endpointLabel = computed(() => {
  if (isGptProvider.value && isEditMode.value) {
    return 'POST /v1/images/edits'
  }

  if (isGptProvider.value) {
    return 'POST /v1/images/generations'
  }

  return `POST /v1beta/models/${form.model}:generateContent`
})

const requestPreview = computed(() => {
  if (isGptProvider.value && isGenerateMode.value) {
    const payload = {
      model: form.model,
      prompt: form.prompt,
      size: form.size,
      quality: form.quality,
      format: form.format
    }

    if (supportsGptResponseFormat.value) {
      payload.response_format = form.responseFormat
    }

    return JSON.stringify(payload, null, 2)
  }

  if (isGptProvider.value && isEditMode.value) {
    const payload = {
      image: gptEditImages.value.map((item) => item.name),
      prompt: form.prompt,
      mask: gptMaskFile.value?.name || '',
      model: form.model,
      n: 1,
      quality: form.quality,
      size: form.size,
      moderation: form.moderation
    }

    if (supportsGptBackground.value) {
      payload.background = form.background
    }

    if (supportsGptResponseFormat.value) {
      payload.response_format = form.responseFormat
    }

    return JSON.stringify(payload, null, 2)
  }

  const parts = [{ text: form.prompt }]

  if (isEditMode.value) {
    bananaEditImages.value.forEach((item) => {
      parts.push({
        inline_data: {
          mime_type: item.type,
          data: `[${item.name} base64 omitted]`
        }
      })
    })
  }

  return JSON.stringify(
    {
      contents: [
        {
          role: 'user',
          parts
        }
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {
          aspectRatio: form.bananaAspectRatio,
          imageSize: form.bananaImageSize
        }
      }
    },
    null,
    2
  )
})

watch(
  () => [form.provider, form.mode],
  () => {
    const nextModels = availableModels.value
    if (!nextModels.some((item) => item.value === form.model)) {
      form.model = nextModels[0].value
    }
  },
  { immediate: true }
)

watch(
  () => [form.provider, form.mode],
  () => {
    if (!(isGptProvider.value && isEditMode.value)) {
      clearGptEditState()
    }

    if (!(isBananaProvider.value && isEditMode.value)) {
      clearBananaEditState()
    }
  }
)

function revokePreview(url) {
  if (url) {
    URL.revokeObjectURL(url)
  }
}

function clearGptEditState() {
  gptEditImages.value.forEach((item) => revokePreview(item.previewUrl))
  gptEditImages.value = []
  revokePreview(gptMaskPreviewUrl.value)
  gptMaskFile.value = null
  gptMaskPreviewUrl.value = ''
}

function clearBananaEditState() {
  bananaEditImages.value.forEach((item) => revokePreview(item.previewUrl))
  bananaEditImages.value = []
}

async function loadHistory() {
  try {
    const response = await fetch('/api/images/history')
    const result = await response.json()
    if (response.ok) {
      historyItems.value = result.items || []
    }
  } catch {
    historyItems.value = []
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      const result = String(reader.result || '')
      const marker = 'base64,'
      const index = result.indexOf(marker)
      resolve(index >= 0 ? result.slice(index + marker.length) : result)
    }

    reader.onerror = () => reject(new Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
}

async function buildPreviewItems(files) {
  const items = []

  for (const [index, file] of files.entries()) {
    items.push({
      id: `${file.name}-${file.size}-${index}`,
      file,
      name: file.name,
      type: file.type || 'image/jpeg',
      data: await fileToBase64(file),
      previewUrl: URL.createObjectURL(file)
    })
  }

  return items
}

async function handleBananaImageUpload(event) {
  const files = Array.from(event.target.files || [])

  try {
    if (bananaEditImages.value.length + files.length > maxBananaEditImages) {
      throw new Error(`Banana 图片编辑模式最多只能上传 ${maxBananaEditImages} 张参考图。`)
    }

    const nextItems = await buildPreviewItems(files)
    bananaEditImages.value = [...bananaEditImages.value, ...nextItems]
    event.target.value = ''
  } catch (error) {
    errorMessage.value = error.message || '读取参考图片失败。'
    event.target.value = ''
  }
}

function handleGptEditImagesUpload(event) {
  const files = Array.from(event.target.files || [])

  try {
    if (gptEditImages.value.length + files.length > maxGptEditImages) {
      throw new Error(`GPT 图片编辑模式最多只能上传 ${maxGptEditImages} 张参考图。`)
    }

    const oversize = files.find((file) => file.size > maxGptImageBytes)
    if (oversize) {
      throw new Error(`GPT 图片编辑模式单张图片不能超过 50MB：${oversize.name}`)
    }

    const startIndex = gptEditImages.value.length
    const nextItems = files.map((file, index) => ({
      id: `${file.name}-${file.size}-${startIndex + index}`,
      file,
      name: file.name,
      previewUrl: URL.createObjectURL(file)
    }))
    gptEditImages.value = [...gptEditImages.value, ...nextItems]
    event.target.value = ''
  } catch (error) {
    errorMessage.value = error.message || '读取编辑图片失败。'
    event.target.value = ''
  }
}

function removeGptEditImage(id) {
  const target = gptEditImages.value.find((item) => item.id === id)
  revokePreview(target?.previewUrl)
  gptEditImages.value = gptEditImages.value.filter((item) => item.id !== id)
}

function handleGptMaskUpload(event) {
  const file = event.target.files?.[0] || null
  revokePreview(gptMaskPreviewUrl.value)
  gptMaskFile.value = file
  gptMaskPreviewUrl.value = file ? URL.createObjectURL(file) : ''
  event.target.value = ''
}

function removeGptMaskImage() {
  revokePreview(gptMaskPreviewUrl.value)
  gptMaskFile.value = null
  gptMaskPreviewUrl.value = ''
}

function removeBananaEditImage(id) {
  const target = bananaEditImages.value.find((item) => item.id === id)
  revokePreview(target?.previewUrl)
  bananaEditImages.value = bananaEditImages.value.filter((item) => item.id !== id)
}

async function submitGenerate() {
  errorMessage.value = ''
  savedImages.value = []
  currentCreatedId.value = ''

  if (!form.apiKey.trim()) {
    errorMessage.value = '请先输入 API Key。'
    return
  }

  if (!form.prompt.trim()) {
    errorMessage.value = '请输入绘图提示词。'
    return
  }

  if (isEditMode.value && isGptProvider.value) {
    if (!gptEditImages.value.length) {
      errorMessage.value = 'GPT 图片编辑模式请至少上传一张图片。'
      return
    }

    if (gptEditImages.value.length > maxGptEditImages) {
      errorMessage.value = `GPT 图片编辑模式最多只能上传 ${maxGptEditImages} 张参考图。`
      return
    }

    const oversize = gptEditImages.value.find((item) => item.file.size > maxGptImageBytes)
    if (oversize) {
      errorMessage.value = `GPT 图片编辑模式单张图片不能超过 50MB：${oversize.name}`
      return
    }
  }

  if (isEditMode.value && isBananaProvider.value) {
    if (!bananaEditImages.value.length) {
      errorMessage.value = `Banana 图片编辑模式请先上传参考图，最多 ${maxBananaEditImages} 张。`
      return
    }

    if (bananaEditImages.value.length > maxBananaEditImages) {
      errorMessage.value = `Banana 图片编辑模式最多只能上传 ${maxBananaEditImages} 张参考图。`
      return
    }
  }

  loading.value = true

  try {
    const requestPayload = {
      apiKey: form.apiKey,
      bananaQueryKey: form.bananaQueryKey,
      provider: form.provider,
      model: form.model,
      mode: form.mode,
      prompt: form.prompt,
      n: 1,
      size: form.size,
      quality: form.quality,
      format: form.format,
      moderation: form.moderation,
      background: form.background,
      bananaAspectRatio: form.bananaAspectRatio,
      bananaImageSize: form.bananaImageSize,
      bananaEditImages: [],
      gptEditImages: [],
      gptMaskImage: null
    }

    if (!(isGptProvider.value && form.model === 'gpt-image-1')) {
      requestPayload.response_format = form.responseFormat
    }

    if (isEditMode.value && isGptProvider.value) {
      requestPayload.gptEditImages = await Promise.all(
        gptEditImages.value.map(async (item) => ({
          name: item.file.name,
          type: item.file.type || 'image/png',
          data: await fileToBase64(item.file)
        }))
      )

      if (gptMaskFile.value) {
        requestPayload.gptMaskImage = {
          name: gptMaskFile.value.name,
          type: gptMaskFile.value.type || 'image/png',
          data: await fileToBase64(gptMaskFile.value)
        }
      }
    }

    if (isEditMode.value && isBananaProvider.value) {
      requestPayload.bananaEditImages = bananaEditImages.value.map((item) => ({
        name: item.name,
        type: item.type,
        data: item.data
      }))
    }

    const response = await fetch('/api/images/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestPayload)
    })

    const result = await response.json()
    if (!response.ok) {
      throw new Error(result.error || '生成失败，请稍后重试。')
    }

    savedImages.value = result.savedImages || []
    currentCreatedId.value = result.createdId || ''

    if (!savedImages.value.length) {
      throw new Error('接口已返回，但没有拿到已保存图片。')
    }

    await loadHistory()
  } catch (error) {
    errorMessage.value = error.message || '请求失败，请检查网络或参数。'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadHistory()
})

onBeforeUnmount(() => {
  clearGptEditState()
  clearBananaEditState()
})
</script>

<template>
  <div class="page-shell">
    <main class="app-card">
      <section class="hero">
        <div>
          <h1>多通道 AI 绘图工作台</h1>
        </div>
      </section>

      <section class="workspace">
        <form class="panel form-panel" @submit.prevent="submitGenerate">
          <div class="panel-header">
            <h2>参数配置</h2>
            <span class="panel-tag">{{ endpointLabel }}</span>
          </div>

          <label class="field">
            <span>API Key / Bearer Token</span>
            <input
              v-model="form.apiKey"
              type="password"
              placeholder="输入你的 VectorEngine API Key"
              autocomplete="off"
            />
          </label>

          <label v-if="isBananaProvider" class="field">
            <span>Banana Query key</span>
            <input
              v-model="form.bananaQueryKey"
              type="text"
              placeholder="可单独填写 key；留空则默认复用上面的 API Key"
              autocomplete="off"
            />
          </label>

          <div class="grid-three">
            <label class="field">
              <span>通道 Provider</span>
              <select v-model="form.provider">
                <option v-for="item in providerOptions" :key="item.value" :value="item.value">
                  {{ item.label }}
                </option>
              </select>
            </label>

            <label class="field">
              <span>模式</span>
              <select v-model="form.mode">
                <option v-for="item in modeOptions" :key="item.value" :value="item.value">
                  {{ item.label }}
                </option>
              </select>
            </label>

            <label class="field">
              <span>模型</span>
              <select v-model="form.model">
                <option v-for="item in availableModels" :key="item.value" :value="item.value">
                  {{ item.label }}
                </option>
              </select>
            </label>
          </div>

          <div class="mode-block">
            <label class="field">
              <span>提示词 Prompt</span>
              <textarea
                v-model="form.prompt"
                rows="7"
                placeholder="描述你想生成或编辑的图像内容、风格、构图和细节"
              />
            </label>

            <div class="provider-note">
              <p class="provider-note-title">当前模式说明</p>
              <p v-if="isGenerateMode">
                {{ isGptProvider
                  ? 'GPT 文生图已经接通。'
                  : 'Banana 文生图会按 generateContent + imageConfig 格式请求。' }}
              </p>
              <p v-else>
                {{ isBananaProvider
                  ? `Banana 图片编辑支持最多 ${maxBananaEditImages} 张参考图。`
                  : `GPT 图片编辑支持最多 ${maxGptEditImages} 张参考图，且单张不超过 50MB。` }}
              </p>
            </div>

            <template v-if="isGptProvider">
              <div v-if="isEditMode" class="grid-two">
                <label class="field">
                  <span>编辑图片 image</span>
                  <input type="file" accept="image/*" multiple @change="handleGptEditImagesUpload" />
                  <p class="field-hint">
                    已上传 {{ gptEditImages.length }} / {{ maxGptEditImages }} 张。最多 16 张，且每张不大于
                    50MB。
                  </p>
                </label>

                <label class="field">
                  <span>蒙版 mask</span>
                  <input type="file" accept="image/*" @change="handleGptMaskUpload" />
                </label>
              </div>

              <div v-if="isEditMode && gptEditImages.length" class="upload-gallery">
                <article v-for="item in gptEditImages" :key="item.id" class="upload-gallery-card">
                  <button class="remove-upload-btn" type="button" @click="removeGptEditImage(item.id)">
                    删除
                  </button>
                  <img :src="item.previewUrl" :alt="item.name" />
                  <p>{{ item.name }}</p>
                </article>
              </div>

              <div v-if="isEditMode && gptMaskPreviewUrl" class="upload-preview">
                <button class="remove-upload-btn" type="button" @click="removeGptMaskImage">
                  删除
                </button>
                <img :src="gptMaskPreviewUrl" alt="mask preview" />
                <p>{{ gptMaskFile?.name }}</p>
              </div>

              <div class="grid-three">
                <label class="field">
                  <span>尺寸 size</span>
                  <div class="stack-field">
                    <select v-model="form.size">
                      <option v-for="item in gptSizeOptions" :key="item" :value="item">
                        {{ item }}
                      </option>
                    </select>
                    <input
                      v-model="form.size"
                      type="text"
                      placeholder="也可以自行填写，例如 2304x1296"
                    />
                  </div>
                  <p class="field-hint">
                    限制：最长边不超过 3840px，宽高都必须是 16px 的倍数，长边/短边比例不超过
                    3:1，总像素范围 655360 到 8294400。
                  </p>
                </label>

                <label class="field">
                  <span>质量 quality</span>
                  <select v-model="form.quality">
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                  </select>
                </label>

                <label v-if="isGenerateMode" class="field">
                  <span>格式 format</span>
                  <select v-model="form.format">
                    <option value="jpeg">jpeg</option>
                    <option value="png">png</option>
                    <option value="webp">webp</option>
                  </select>
                </label>

                <label v-if="isEditMode && supportsGptBackground" class="field">
                  <span>背景 background</span>
                  <select v-model="form.background">
                    <option value="transparent">transparent</option>
                    <option value="opaque">opaque</option>
                    <option value="auto">auto</option>
                  </select>
                </label>

                <label v-if="isEditMode" class="field">
                  <span>审核 moderation</span>
                  <select v-model="form.moderation">
                    <option value="low">low</option>
                    <option value="auto">auto</option>
                  </select>
                </label>
              </div>
            </template>

            <template v-if="isBananaProvider">
              <div class="grid-two">
                <label class="field">
                  <span>aspectRatio</span>
                  <select v-model="form.bananaAspectRatio">
                    <option value="1:1">1:1</option>
                    <option value="3:4">3:4</option>
                    <option value="4:3">4:3</option>
                    <option value="9:16">9:16</option>
                    <option value="16:9">16:9</option>
                  </select>
                </label>

                <label class="field">
                  <span>imageSize</span>
                  <select v-model="form.bananaImageSize">
                    <option v-for="item in bananaImageSizeOptions" :key="item" :value="item">
                      {{ item }}
                    </option>
                  </select>
                </label>
              </div>

              <label v-if="isEditMode" class="field">
                <span>参考图片</span>
                <input type="file" accept="image/*" multiple @change="handleBananaImageUpload" />
                <p class="field-hint">
                  已上传 {{ bananaEditImages.length }} / {{ maxBananaEditImages }} 张。最多 5 张参考图。
                </p>
              </label>

              <div v-if="isEditMode && bananaEditImages.length" class="upload-gallery">
                <article v-for="item in bananaEditImages" :key="item.id" class="upload-gallery-card">
                  <button class="remove-upload-btn" type="button" @click="removeBananaEditImage(item.id)">
                    删除
                  </button>
                  <img :src="item.previewUrl" :alt="item.name" />
                  <p>{{ item.name }}</p>
                </article>
              </div>
            </template>
          </div>

          <button class="submit-btn" type="submit" :disabled="loading">
            {{ loading ? '请求并保存中...' : '发送请求' }}
          </button>

          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
        </form>

        <section class="panel result-panel">
          <div class="panel-header">
            <h2>结果预览</h2>
            <span class="panel-tag">本地保存结果</span>
          </div>

          <div class="preview-block">
            <p class="preview-title">请求体示例</p>
            <pre>{{ requestPreview }}</pre>
          </div>

          <div class="preview-block">
            <p class="preview-title">本次 createdId</p>
            <div class="meta-box">
              {{ currentCreatedId || '生成后会显示 createdId' }}
            </div>
          </div>

          <div class="preview-block">
            <p class="preview-title">本次保存图片</p>
            <div v-if="savedImages.length" class="saved-grid">
              <article v-for="item in savedImages" :key="item.fileName" class="saved-card">
                <img :src="item.savedUrl" :alt="item.fileName" />
                <div class="saved-card-body">
                  <p>{{ item.fileName }}</p>
                  <a :href="item.savedUrl" target="_blank" rel="noreferrer">查看本地保存图</a>
                </div>
              </article>
            </div>
            <div v-else class="empty-state">图片生成并保存后会展示在这里。</div>
          </div>
        </section>
      </section>

      <section class="panel history-panel">
        <div class="panel-header">
          <h2>保存历史</h2>
          <span class="panel-tag">{{ historyItems.length }} 条记录</span>
        </div>

        <div v-if="historyItems.length" class="history-grid">
          <article v-for="item in historyItems" :key="item.id" class="history-card">
            <div class="history-card-head">
              <span class="provider-pill">{{ item.provider }}</span>
              <span class="history-model">{{ item.model }}</span>
            </div>
            <p class="history-created">createdId: {{ item.createdId }}</p>
            <p class="history-created">mode: {{ item.mode }}</p>
            <p class="history-prompt">{{ item.prompt }}</p>
            <div class="history-images">
              <a
                v-for="image in item.images"
                :key="image.fileName"
                :href="image.savedUrl"
                target="_blank"
                rel="noreferrer"
              >
                <img :src="image.savedUrl" :alt="image.fileName" />
              </a>
            </div>
          </article>
        </div>
        <div v-else class="empty-state history-empty">还没有保存记录。</div>
      </section>
    </main>
  </div>
</template>
