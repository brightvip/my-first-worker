<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const isLoggedIn = ref(false)
const userFiles = ref<Array<{ key: string; size: number; uploaded: string }>>([])

// 检查登录状态
const checkLoginStatus = () => {
  const token = localStorage.getItem('token')
  isLoggedIn.value = !!token
}

checkLoginStatus()

// 监听 storage 变化
window.addEventListener('storage', checkLoginStatus)

// 获取用户文件列表（如果已登录）
const fetchUserFiles = async () => {
  if (!isLoggedIn.value) return
  
  const token = localStorage.getItem('token')
  if (!token) return

  try {
    const response = await fetch('/api/files', {
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    })

    if (response.ok) {
      const data = await response.json()
      userFiles.value = data.files.slice(0, 5) // 只显示前5个文件
    }
  } catch (err) {
    console.error('获取文件列表失败:', err)
  }
}

onMounted(() => {
  fetchUserFiles()
})

const goToFiles = () => {
  router.push('/files')
}

const goToAI = () => {
  router.push('/ai')
}

const features = ref([
  {
    icon: '📤',
    title: '文件上传',
    description: '支持多种格式文件上传，快速便捷地存储您的文件到云端',
    clickable: true
  },
  {
    icon: '📥',
    title: '文件下载',
    description: '随时随地下载您的文件，高速稳定的访问体验',
    clickable: true
  }
])
</script>

<template>
  <main class="welcome-container">
    <div class="welcome-content">
      <div class="entries-vertical">
        <div class="entry-card ai-entry" role="button" @click="goToAI">
          <div class="entry-left">
            <div class="entry-badge">AI</div>
            <h2 class="entry-title">AI 助手</h2>
            <p class="entry-desc">智能问答、文件辅助与自动摘要 — 点击进入对话</p>
          </div>
          <div class="entry-right">
            <div class="entry-accent"></div>
          </div>
        </div>

        <div class="entry-card file-entry" role="button" @click="goToFiles">
          <div class="entry-left">
            <div class="entry-badge">文件</div>
            <h2 class="entry-title">文件中转站</h2>
            <p class="entry-desc">安全、快速、可靠的云端文件存储与传输</p>
          </div>
          <div class="entry-right">
            <div class="entry-accent"></div>
          </div>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.welcome-container {
  min-height: calc(100vh - 200px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  background: linear-gradient(135deg, #0c0e1b 0%, #1a1d3a 50%, #0c0e1b 100%);
  position: relative;
  overflow: hidden;
}

.welcome-container::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-image: 
    radial-gradient(circle at 20% 50%, rgba(120, 119, 198, 0.3) 0%, transparent 50%),
    radial-gradient(circle at 80% 80%, rgba(63, 94, 251, 0.3) 0%, transparent 50%),
    radial-gradient(circle at 40% 20%, rgba(252, 70, 107, 0.2) 0%, transparent 50%);
  animation: pulse 8s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

.welcome-content {
  max-width: 1200px;
  width: 100%;
  position: relative;
  z-index: 1;
}

.hero-section {
  text-align: center;
  margin-bottom: 4rem;
}

.welcome-title {
  font-size: 3.5rem;
  font-weight: 800;
  margin-bottom: 1rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  text-shadow: 0 0 40px rgba(102, 126, 234, 0.5);
  letter-spacing: 2px;
  animation: glow 3s ease-in-out infinite alternate;
}

@keyframes glow {
  from {
    filter: drop-shadow(0 0 20px rgba(102, 126, 234, 0.6));
  }
  to {
    filter: drop-shadow(0 0 30px rgba(118, 75, 162, 0.8));
  }
}

.welcome-subtitle {
  font-size: 1.3rem;
  color: rgba(255, 255, 255, 0.8);
  text-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
  letter-spacing: 1px;
}

/* Unified vertical entries */
.entries-vertical { display:flex; flex-direction:column; gap:1.25rem; max-width:880px; margin:0 auto 2.5rem }
.entry-card { display:flex; justify-content:space-between; align-items:center; padding:1.2rem 1.25rem; border-radius:12px; cursor:pointer; transition:transform .18s ease, box-shadow .18s ease }
.entry-left { display:flex; flex-direction:column }
.entry-badge { font-weight:800; background: rgba(255,255,255,0.04); padding:0.25rem 0.5rem; border-radius:8px; color: #cfe6ff; width:fit-content; margin-bottom:0.45rem }
.entry-title { margin:0; font-size:1.25rem; color:#eaf3ff }
.entry-desc { margin:0.25rem 0 0; color: rgba(220,230,255,0.78); font-size:0.95rem }
.entry-right { width:84px; height:48px; display:flex; align-items:center; justify-content:center }
.entry-accent { width:56px; height:32px; border-radius:8px; box-shadow: 0 8px 24px rgba(124,92,255,0.12); background: linear-gradient(90deg, rgba(124,92,255,0.18), rgba(78,161,255,0.12)) }
.ai-entry { background: linear-gradient(180deg, rgba(24,28,48,0.6), rgba(14,16,28,0.6)); border:1px solid rgba(78,161,255,0.06) }
.file-entry { background: linear-gradient(180deg, rgba(16,20,30,0.55), rgba(8,10,18,0.55)); border:1px solid rgba(124,92,255,0.06) }
.entry-card:hover { transform: translateY(-6px); box-shadow: 0 18px 40px rgba(13,18,40,0.6) }

@media (max-width: 720px) {
  .entries-vertical { padding:0 1rem }
  .entry-right { display:none }
}
/* Clean tech hero */
.clean-hero { text-align: center; margin-bottom: 3.5rem }
.clean-hero .welcome-title { font-size: 3.25rem; letter-spacing:1.5px }
.hero-action { margin-top: 1.25rem }
.primary-cta { background: linear-gradient(90deg,#4ea1ff,#7b5cff); border: none; color: white; padding: 0.7rem 1.1rem; border-radius: 10px; font-weight:700; cursor:pointer; box-shadow: 0 8px 20px rgba(78,161,255,0.12) }
.primary-cta:hover { transform: translateY(-3px) }

/* Subtle floating AI button (small, non-intrusive) */
/* floating AI button removed */

.features-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 2.5rem;
  margin-bottom: 3rem;
  max-width: 800px;
  margin-left: auto;
  margin-right: auto;
}

.feature-card {
  background: rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(102, 126, 234, 0.3);
  border-radius: 16px;
  padding: 2.5rem;
  text-align: center;
  transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  position: relative;
  overflow: hidden;
}

.feature-card:hover {
  transform: translateY(-10px) scale(1.02);
  box-shadow: 
    0 20px 40px rgba(102, 126, 234, 0.4),
    0 0 60px rgba(102, 126, 234, 0.2),
    inset 0 0 60px rgba(102, 126, 234, 0.1);
  border-color: #667eea;
}

.feature-icon {
  font-size: 3.5rem;
  margin-bottom: 1.5rem;
  filter: drop-shadow(0 0 20px rgba(102, 126, 234, 0.6));
  animation: float 3s ease-in-out infinite;
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

.feature-title {
  font-size: 1.8rem;
  font-weight: 700;
  color: #fff;
  margin-bottom: 1rem;
  text-shadow: 0 0 20px rgba(102, 126, 234, 0.8);
  letter-spacing: 1px;
}

.feature-description {
  font-size: 1.05rem;
  color: rgba(255, 255, 255, 0.7);
  line-height: 1.8;
  text-shadow: 0 0 10px rgba(102, 126, 234, 0.3);
}

.cta-section {
  text-align: center;
  margin-top: 3rem;
}

.file-preview-list {
  margin-top: 1.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid rgba(102, 126, 234, 0.2);
  text-align: left;
}

.preview-file-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 0;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.7);
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.preview-file-item:last-child {
  border-bottom: none;
}

.preview-file-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 1rem;
}

.preview-file-size {
  color: #667eea;
  font-weight: 600;
  flex-shrink: 0;
}

.preview-more {
  text-align: center;
  color: #667eea;
  font-size: 0.9rem;
  margin-top: 0.5rem;
  font-weight: 600;
}

@media (max-width: 768px) {
  .welcome-title {
    font-size: 2.2rem;
  }

  .welcome-subtitle {
    font-size: 1rem;
  }

  .features-grid {
    grid-template-columns: 1fr;
    gap: 2rem;
  }

  .feature-card {
    padding: 2rem;
  }
}
</style>
