<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmModal from '@/components/ConfirmModal.vue'
import UploadProgressModal from '@/components/UploadProgressModal.vue'

const router = useRouter()
const files = ref<Array<{ key: string; size: number; uploaded: string }>>([])
const totalSize = ref(0)
const totalSizeFormatted = ref('0 B')
const quota = ref<{
  used: number
  usedFormatted: string
  total: number
  totalFormatted: string
  remaining: number
  remainingFormatted: string
  percentage: number
} | null>(null)
const loading = ref(false)
const uploadLoading = ref(false)
const error = ref('')
const success = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const uploadProgress = ref(0)
const isChunkedUpload = ref(false)
const currentUploadId = ref('') // 当前上传 ID，用于失败时清理
const uploadingFileName = ref('') // 正在上传的文件名

// Modal 状态
const showConfirmModal = ref(false)
const confirmModalConfig = ref({
  title: '',
  message: '',
  type: 'warning' as 'info' | 'warning' | 'danger',
  confirmText: '确定',
  onConfirm: () => {}
})
const pendingFile = ref<File | null>(null) // 待上传的文件

// 格式化文件大小
const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i]
}

// 检查登录状态
const checkAuth = () => {
  const token = localStorage.getItem('token')
  if (!token) {
    router.push('/auth')
    return false
  }
  return token
}

// 页面关闭保护
const handleBeforeUnload = (e: BeforeUnloadEvent) => {
  if (isChunkedUpload.value && uploadProgress.value < 100) {
    e.preventDefault()
    e.returnValue = '文件正在上传中，确定要离开吗？'
    return e.returnValue
  }
}

// 获取文件列表
const fetchFiles = async () => {
  const token = checkAuth()
  if (!token) return

  loading.value = true
  error.value = ''

  try {
    const response = await fetch('/api/files', {
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    })

    const data = await response.json()

    if (!response.ok) {
      error.value = data.error || '获取文件列表失败'
      return
    }

    files.value = data.files
    totalSize.value = data.totalSize
    totalSizeFormatted.value = data.totalSizeFormatted
    quota.value = data.quota
  } catch (err) {
    error.value = '网络错误，请稍后重试'
    console.error(err)
  } finally {
    loading.value = false
  }
}

// 上传文件
const handleUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  
  if (!file) return

  // 立即清空文件输入，确保下次可以选择同一文件
  if (fileInput.value) {
    fileInput.value.value = ''
  }

  const token = checkAuth()
  if (!token) return

  // 检查是否有同名文件
  const existingFile = files.value.find(f => f.key === file.name)
  
  if (existingFile) {
    
    // 显示自定义确认对话框
    pendingFile.value = file
    confirmModalConfig.value = {
      title: '文件已存在',
      message: `文件 "${file.name}" 已存在，是否覆盖？`,
      type: 'warning',
      confirmText: '覆盖',
      onConfirm: async () => {
        await startUpload(pendingFile.value!, token)
        pendingFile.value = null
      }
    }
    
    // 强制先设为 false，再设为 true，确保触发更新
    showConfirmModal.value = false
    await new Promise(resolve => setTimeout(resolve, 0))
    showConfirmModal.value = true
    
    return
  }

  // 直接上传
  await startUpload(file, token)
}

// 开始上传
const startUpload = async (file: File, token: string) => {
  uploadLoading.value = true
  error.value = ''
  success.value = ''
  uploadProgress.value = 0

  try {
    // 判断是否需要分片上传（大于 10MB）
    const chunkSize = 90 * 1024 * 1024 // 90MB per chunk (接近 Cloudflare 100MB 限制)
    const needsChunkedUpload = file.size > 10 * 1024 * 1024 // 10MB threshold

    if (needsChunkedUpload) {
      // 分片上传
      await chunkedUpload(file, token, chunkSize)
    } else {
      // 普通上传
      await simpleUpload(file, token)
    }

    success.value = `文件 "${file.name}" 上传成功 (${formatFileSize(file.size)})`
    
    // 刷新文件列表
    await fetchFiles()

    // 3秒后清除成功消息
    setTimeout(() => {
      success.value = ''
    }, 3000)
  } catch (err: any) {
    error.value = err.message || '上传失败，请稍后重试'
    console.error(err)
  } finally {
    uploadLoading.value = false
    isChunkedUpload.value = false
    currentUploadId.value = ''
    uploadingFileName.value = ''
    uploadProgress.value = 0
  }
}

// 取消上传（同名文件确认时点击取消）
const handleCancelUpload = () => {
  showConfirmModal.value = false
  pendingFile.value = null
}

// 普通上传
const simpleUpload = async (file: File, token: string) => {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch('/api/upload', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
    body: formData,
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error || '上传失败')
  }
}

// 分片上传
const chunkedUpload = async (file: File, token: string, chunkSize: number) => {
  isChunkedUpload.value = true
  uploadingFileName.value = file.name
  const totalChunks = Math.ceil(file.size / chunkSize)

  try {
    // 1. 初始化上传
    const initResponse = await fetch('/api/upload/init', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: file.name,
        fileSize: file.size,
        totalChunks,
      }),
    })

    const initData = await initResponse.json()
    if (!initResponse.ok) {
      throw new Error(initData.error || '初始化失败')
    }

    const uploadId = initData.uploadId
    currentUploadId.value = uploadId // 保存 uploadId 用于失败时清理

    // 2. 逐片上传
    for (let i = 0; i < totalChunks; i++) {
      const start = i * chunkSize
      const end = Math.min(start + chunkSize, file.size)
      const chunk = file.slice(start, end)

      const formData = new FormData()
      formData.append('chunk', chunk)
      formData.append('uploadId', uploadId)
      formData.append('chunkIndex', i.toString())

      const response = await fetch('/api/upload/chunk', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        body: formData,
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || `分片 ${i} 上传失败`)
      }

      // 更新进度
      uploadProgress.value = Math.round(((i + 1) / totalChunks) * 100)
    }

    // 3. 完成上传
    const completeResponse = await fetch('/api/upload/complete', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uploadId }),
    })

    const completeData = await completeResponse.json()
    if (!completeResponse.ok) {
      throw new Error(completeData.error || '合并文件失败')
    }
  } catch (error) {
    // 失败时清理所有分片
    if (currentUploadId.value) {
      try {
        await fetch('/api/upload/cleanup', {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uploadId: currentUploadId.value }),
        })
      } catch (cleanupError) {
        console.error('清理分片失败:', cleanupError)
      }
    }
    throw error
  } finally {
    // 清除状态
    isChunkedUpload.value = false
    currentUploadId.value = ''
    uploadingFileName.value = ''
    uploadProgress.value = 0
  }
}

// 下载文件
const handleDownload = async (fileName: string) => {
  const token = checkAuth()
  if (!token) return

  try {
    const response = await fetch(`/api/download/${encodeURIComponent(fileName)}`, {
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    })

    if (!response.ok) {
      const data = await response.json()
      error.value = data.error || '下载失败'
      return
    }

    // 创建 blob 并触发下载
    const blob = await response.blob()
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName.split('_').slice(2).join('_') // 移除时间戳前缀
    document.body.appendChild(a)
    a.click()
    window.URL.revokeObjectURL(url)
    document.body.removeChild(a)
  } catch (err) {
    error.value = '下载失败，请稍后重试'
    console.error(err)
  }
}

// 删除文件
const handleDelete = async (fileName: string) => {
  // 显示删除确认对话框
  confirmModalConfig.value = {
    title: '删除确认',
    message: `确定要删除文件 "${fileName}" 吗？此操作不可恢复。`,
    type: 'danger',
    confirmText: '删除',
    onConfirm: async () => {
      await performDelete(fileName)
    }
  }
  
  // 强制先设为 false，再设为 true，确保触发更新
  showConfirmModal.value = false
  await new Promise(resolve => setTimeout(resolve, 0))
  showConfirmModal.value = true
}

// 执行删除操作
const performDelete = async (fileName: string) => {
  const token = checkAuth()
  if (!token) return

  try {
    const response = await fetch(`/api/delete/${encodeURIComponent(fileName)}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    })

    const data = await response.json()

    if (!response.ok) {
      error.value = data.error || '删除失败'
      return
    }

    success.value = '文件删除成功'
    
    // 刷新文件列表
    await fetchFiles()

    // 3秒后清除成功消息
    setTimeout(() => {
      success.value = ''
    }, 3000)
  } catch (err) {
    error.value = '删除失败，请稍后重试'
    console.error(err)
  }
}

// 格式化日期
const formatDate = (dateString: string) => {
  const date = new Date(dateString)
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

onMounted(() => {
  fetchFiles()
  
  // 注册页面关闭保护
  window.addEventListener('beforeunload', handleBeforeUnload)
})

// 组件卸载时移除监听器
onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
  <main class="files-container">
    <div class="files-content">
      <div class="header-section">
        <h1 class="page-title">📁 我的文件</h1>
        <div class="storage-info">
          <div class="storage-row">
            <span class="storage-label">已使用存储空间：</span>
            <span class="storage-value">{{ totalSizeFormatted }}</span>
          </div>
          <div v-if="quota" class="storage-row">
            <span class="storage-label">剩余可用空间：</span>
            <span class="storage-value remaining">{{ quota.remainingFormatted }}</span>
          </div>
          <div v-if="quota" class="progress-bar-container">
            <div class="progress-bar-bg">
              <div 
                class="progress-bar-fill" 
                :style="{ width: quota.percentage + '%' }"
                :class="{ 'warning': quota.percentage > 80, 'danger': quota.percentage > 95 }"
              ></div>
            </div>
            <span class="progress-text">{{ quota.percentage }}%</span>
          </div>
        </div>
      </div>

      <div class="upload-section">
        <div class="upload-area">
          <input
            ref="fileInput"
            type="file"
            @change="handleUpload"
            :disabled="uploadLoading"
            class="file-input"
            id="file-upload"
          />
          <label for="file-upload" class="upload-btn" :class="{ loading: uploadLoading }">
            <span v-if="uploadLoading && !isChunkedUpload" class="loading-spinner"></span>
            <span v-else-if="isChunkedUpload">⏳ 上传中 {{ uploadProgress }}%</span>
            <span v-else>📤 选择文件上传</span>
          </label>
          
          <!-- 进度条 -->
          <div v-if="isChunkedUpload" class="progress-bar">
            <div class="progress-fill" :style="{ width: uploadProgress + '%' }"></div>
          </div>
          
          <p class="upload-hint">
            支持所有文件格式<br/>
            <span v-if="isChunkedUpload">大文件将自动分片上传（每片 90MB）</span>
            <span v-else>单个文件最大 100MB，大于 10MB 将自动分片上传</span>
          </p>
        </div>
      </div>

      <div v-if="error" class="alert alert-error">
        {{ error }}
      </div>

      <div v-if="success" class="alert alert-success">
        {{ success }}
      </div>

      <div class="files-list-section">
        <h2 class="section-title">文件列表</h2>
        
        <div v-if="loading" class="loading-state">
          <div class="loading-spinner large"></div>
          <p>加载中...</p>
        </div>

        <div v-else-if="files.length === 0" class="empty-state">
          <div class="empty-icon">📂</div>
          <p>暂无文件，请上传您的第一个文件</p>
        </div>

        <div v-else class="files-grid">
          <div v-for="file in files" :key="file.key" class="file-card">
            <div class="file-icon">📄</div>
            <div class="file-info">
              <h3 class="file-name" :title="file.key">{{ file.key }}</h3>
              <div class="file-meta">
                <span class="file-size">{{ formatFileSize(file.size) }}</span>
                <span class="file-date">{{ formatDate(file.uploaded) }}</span>
              </div>
            </div>
            <div class="file-actions">
              <button @click="handleDownload(file.key)" class="action-btn download-btn" title="下载">
                📥
              </button>
              <button @click="handleDelete(file.key)" class="action-btn delete-btn" title="删除">
                🗑️
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 确认对话框 -->
    <ConfirmModal
      :visible="showConfirmModal"
      :title="confirmModalConfig.title"
      :message="confirmModalConfig.message"
      :type="confirmModalConfig.type"
      :confirm-text="confirmModalConfig.confirmText"
      cancel-text="取消"
      @confirm="confirmModalConfig.onConfirm()"
      @cancel="handleCancelUpload"
    />

    <!-- 上传进度 Modal -->
    <UploadProgressModal
      :visible="isChunkedUpload"
      :file-name="uploadingFileName"
      :progress="uploadProgress"
    />
  </main>
</template>

<style scoped>
.files-container {
  min-height: calc(100vh - 60px);
  padding: 2rem;
  background: linear-gradient(135deg, #0c0e1b 0%, #1a1d3a 50%, #0c0e1b 100%);
  position: relative;
}

.files-container::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-image: 
    radial-gradient(circle at 20% 50%, rgba(120, 119, 198, 0.3) 0%, transparent 50%),
    radial-gradient(circle at 80% 80%, rgba(63, 94, 251, 0.3) 0%, transparent 50%);
  animation: pulse 8s ease-in-out infinite;
  pointer-events: none;
}

@keyframes pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

.files-content {
  max-width: 1200px;
  margin: 0 auto;
  position: relative;
  z-index: 1;
}

.header-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  margin-bottom: 2rem;
}

.page-title {
  font-size: 2.5rem;
  font-weight: 800;
  margin-bottom: 1rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  text-shadow: 0 0 40px rgba(102, 126, 234, 0.5);
}

.storage-info {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 600px;
  gap: 0.8rem;
  background: rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(102, 126, 234, 0.3);
  border-radius: 12px;
  padding: 1rem 1.5rem;
}

.storage-label {
  color: rgba(255, 255, 255, 0.7);
  font-size: 1rem;
}

.storage-value {
  color: #667eea;
  font-weight: 700;
  font-size: 1.2rem;
  text-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
}

.storage-value.remaining {
  color: #48dbfb;
}

.progress-bar-container {
  margin-top: 0.5rem;
  display: flex;
  align-items: center;
  gap: 1rem;
}

.progress-bar-bg {
  flex: 1;
  height: 8px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 4px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
  transition: width 0.3s ease;
  box-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
}

.progress-bar-fill.warning {
  background: linear-gradient(90deg, #feca57 0%, #ff9f43 100%);
  box-shadow: 0 0 10px rgba(254, 202, 87, 0.5);
}

.progress-bar-fill.danger {
  background: linear-gradient(90deg, #ff6b6b 0%, #ee5a6f 100%);
  box-shadow: 0 0 10px rgba(255, 107, 107, 0.5);
}

.progress-text {
  color: rgba(255, 255, 255, 0.8);
  font-weight: 600;
  min-width: 50px;
  text-align: right;
}

.upload-section {
  margin-bottom: 2rem;
}

.upload-area {
  background: rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(10px);
  border: 2px dashed rgba(102, 126, 234, 0.5);
  border-radius: 16px;
  padding: 2rem;
  text-align: center;
  transition: all 0.3s ease;
}

.upload-area:hover {
  border-color: #667eea;
  background: rgba(102, 126, 234, 0.1);
}

.file-input {
  display: none;
}

.upload-btn {
  display: inline-block;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border: none;
  border-radius: 12px;
  padding: 1rem 2rem;
  color: white;
  font-size: 1.1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  box-shadow: 0 10px 30px rgba(102, 126, 234, 0.4);
  margin-bottom: 1rem;
}

.upload-btn:hover:not(.loading) {
  transform: translateY(-2px);
  box-shadow: 0 15px 40px rgba(102, 126, 234, 0.6);
}

.upload-btn.loading {
  opacity: 0.7;
  cursor: not-allowed;
}

.upload-hint {
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.9rem;
  margin-top: 0.5rem;
  line-height: 1.6;
}

.progress-bar {
  width: 100%;
  height: 8px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 4px;
  overflow: hidden;
  margin: 1rem 0;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
  transition: width 0.3s ease;
  box-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
}

.alert {
  padding: 1rem;
  border-radius: 10px;
  margin-bottom: 1.5rem;
  text-align: center;
  font-weight: 500;
}

.alert-error {
  background: rgba(255, 71, 87, 0.2);
  border: 1px solid rgba(255, 71, 87, 0.5);
  color: #ff4757;
}

.alert-success {
  background: rgba(46, 213, 115, 0.2);
  border: 1px solid rgba(46, 213, 115, 0.5);
  color: #2ed573;
}

.files-list-section {
  margin-top: 2rem;
}

.section-title {
  font-size: 1.8rem;
  font-weight: 700;
  color: white;
  margin-bottom: 1.5rem;
  text-shadow: 0 0 20px rgba(102, 126, 234, 0.5);
}

.loading-state, .empty-state {
  text-align: center;
  padding: 3rem;
  color: rgba(255, 255, 255, 0.7);
}

.empty-icon {
  font-size: 4rem;
  margin-bottom: 1rem;
  opacity: 0.5;
}

.files-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 1.5rem;
}

.file-card {
  background: rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(102, 126, 234, 0.3);
  border-radius: 12px;
  padding: 1.5rem;
  transition: all 0.3s ease;
  display: flex;
  gap: 1rem;
  align-items: flex-start;
}

.file-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 10px 30px rgba(102, 126, 234, 0.3);
  border-color: #667eea;
}

.file-icon {
  font-size: 2.5rem;
  flex-shrink: 0;
}

.file-info {
  flex: 1;
  min-width: 0;
}

.file-name {
  font-size: 1rem;
  font-weight: 600;
  color: white;
  margin-bottom: 0.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-meta {
  display: flex;
  gap: 1rem;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.6);
}

.file-size {
  color: #667eea;
  font-weight: 600;
}

.file-actions {
  display: flex;
  gap: 0.5rem;
  flex-shrink: 0;
}

.action-btn {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.3s ease;
  font-size: 1.2rem;
}

.action-btn:hover {
  transform: scale(1.1);
}

.download-btn:hover {
  background: rgba(102, 126, 234, 0.3);
  border-color: #667eea;
}

.delete-btn:hover {
  background: rgba(255, 71, 87, 0.3);
  border-color: #ff4757;
}

.loading-spinner {
  display: inline-block;
  width: 20px;
  height: 20px;
  border: 3px solid rgba(255, 255, 255, 0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.loading-spinner.large {
  width: 40px;
  height: 40px;
  margin: 0 auto 1rem;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 768px) {
  .files-container {
    padding: 1rem;
  }

  .page-title {
    font-size: 2rem;
  }

  .header-section {
    align-items: center;
  }

  .storage-info {
    padding: 0.8rem 1rem;
  }

  .storage-row {
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .storage-label {
    font-size: 0.9rem;
  }

  .storage-value {
    font-size: 1rem;
  }

  .progress-bar-container {
    width: 100%;
  }

  .files-grid {
    grid-template-columns: 1fr;
  }
}
</style>
